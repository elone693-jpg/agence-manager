// Branche le planificateur sur les données de l'app : absences (dont back office), jours de back office,
// agenda du manager (tâches et rendez-vous de l'iPhone), moments déjà prévus.

import { store, today, insts, absences, estOuvre, equipeActive, reglagesPlanif, taches, moi } from './ctx.js';
import { boDispo, serviceJour } from './bo.js';
import { proposerMois, aReplanifier, ACTIVITES } from '../core/planificateur.js';
import { absencesLe, dureeAbsenceContinue } from '../core/equipe.js';
import { occurrencesAReplanifier } from '../core/recurrentes.js';
import { addDays, toMin } from '../core/dates.js';

const OBLIG_ACT = Object.fromEntries(Object.values(ACTIVITES).map(a => [a.oblig, a.id]));

// Portion d'absence d'un collaborateur un jour donné (les absences demandées comptent : on ne planifie pas dessus).
function portionAbsence(abs, collab, date) {
  const l = absencesLe(abs, date).filter(a => a.collab === collab && a.absent);
  if (!l.length) return null;
  const p = new Set(l.map(a => a.portion));
  return p.has('journee') || (p.has('matin') && p.has('apresmidi')) ? 'journee' : [...p][0];
}

export function dependances() {
  const r = store.reglages(), p = reglagesPlanif();
  const abs = absences();
  const obligs = Object.fromEntries(store.list('obligations').map(o => [o.id, o]));
  return {
    estOuvre,
    absence: (c, d) => portionAbsence(abs, c, d),
    // Vos congés : vous menez ces moments, ils ne peuvent pas avoir lieu sans vous.
    absenceManager: d => (moi() ? portionAbsence(abs, moi(), d) : null),
    service: boDispo() ? (c, d) => serviceJour(c, d) : () => null,
    occupe: d => insts(d, d, { avecAgenda: true }).filter(i => i.debut && i.statut !== 'annule')
      .map(i => [toMin(i.debut), toMin(i.fin) ?? toMin(i.debut) + 60]),
    moments: d => insts(d, d).filter(i => i.statut !== 'annule' && OBLIG_ACT[i.tache.oblig]).length,
    durees: { de: obligs.coaching?.duree ?? ACTIVITES.de.duree, em: obligs.mensuel?.duree ?? ACTIVITES.em.duree },
    fenetre: p.fenetre, eviterBO: p.eviterBO && boDispo(), maxParJour: p.maxParJour,
    // Entretiens mensuels à heure fixe (14 h 30 par défaut) ; vide = heure libre.
    heures: p.heureEM ? { em: p.heureEM } : {},
    // Au-delà de ce nombre de jours d'absence continue, un moment qui ne tient plus dans son mois est abandonné.
    seuilLongArret: p.seuilLongArret,
    // Consignes du manager traduites par Claude (vérifiées) : appliquées partout, aussi sur l'iPhone.
    regles: p.regles ?? [],
    // Seuls les arrêts comptent : de longs congés payés n'entraînent jamais l'abandon d'un moment.
    dureeAbsence: (c, d) => dureeAbsenceContinue(abs, c, d, estOuvre, ['maladie', 'maternite']),
    heureDebut: r.heureDebut ?? '08:30', heureFin: r.heureFin ?? '18:00',
  };
}

// Moment déjà prévu ce mois-là pour ce collaborateur (tâche liée à l'obligation, non annulée).
export const existantDans = mois => (collab, actId) => {
  const oblig = ACTIVITES[actId].oblig;
  // Un moment reporté au mois suivant compte toujours pour son mois d'origine (moisRattache).
  const t = taches().find(x => x.oblig === oblig && x.statut !== 'annule' && (x.collabs ?? []).includes(collab) && (x.moisRattache ?? (x.date ?? '').slice(0, 7)) === mois);
  return t ? { id: t.id, date: t.date, debut: t.debut, fin: t.fin } : null;
};

export const collabsAPlanifier = () => {
  const exclus = new Set(reglagesPlanif().exclus);
  return equipeActive().filter(c => !exclus.has(c.id) && c.id !== moi());
};

export const moisParDefaut = () => {
  const d = today(), p = reglagesPlanif();
  // Au-delà de la fenêtre de début de mois, on prépare le mois suivant.
  return Number(d.slice(8)) > Math.max(10, p.fenetre + 4) ? addDays(`${d.slice(0, 7)}-28`, 7).slice(0, 7) : d.slice(0, 7);
};

export function propositions(mois) {
  const p = reglagesPlanif();
  if (mois < today().slice(0, 7)) return [];
  const depuis = mois === today().slice(0, 7) ? addDays(today(), 1) : `${mois}-01`;
  return proposerMois({ ...dependances(), mois, collabs: collabsAPlanifier(), activites: p.activites, existant: existantDans(mois), depuis, joursPris });
}

// Jours où ce collaborateur a déjà un moment (double écoute ou entretien) : on évite d'y en ajouter un autre.
const joursPris = c => taches().filter(t => OBLIG_ACT[t.oblig] && t.statut !== 'annule' && (t.collabs ?? []).includes(c) && t.date).map(t => t.date);

// Moments à venir (90 jours) qui tombent désormais pendant une absence ou un jour de back office, avec une autre date proposée.
export function replanifications() {
  const d = today(), fin = addDays(d, 90);
  const liste = taches()
    .filter(t => OBLIG_ACT[t.oblig] && t.statut === 'afaire' && !t.rec && t.date > d && t.date <= fin && t.debut && t.collabs?.length)
    .map(t => ({ id: t.id, collab: t.collabs[0], activite: OBLIG_ACT[t.oblig], date: t.date, debut: t.debut, fin: t.fin || t.debut, titre: t.titre, moisRattache: t.moisRattache, gardeBO: t.gardeBO }));
  if (!liste.length) return [];
  return aReplanifier(liste, { ...dependances(), joursPris, depuis: addDays(d, 1) });
}

// Occurrences de tâches répétées (90 jours) qui tombent pendant votre absence, ou celle de tous les
// collaborateurs concernés : une autre date est proposée entre l'occurrence précédente et la suivante.
export function occurrencesADeplacer() {
  const d = today();
  return occurrencesAReplanifier(taches(), { ...dependances(), depuis: addDays(d, 1), jusqua: addDays(d, 90) });
}
