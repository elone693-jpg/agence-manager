// Planning : glisser-déposer. Calcul pur des écritures d'un déplacement ou d'un échange de plages ;
// l'interface (js/app.js) les applique en une fois et sait les annuler.

import { toMin, toHHMM, dow } from './dates.js';
import { deplacerOccurrence } from './recurrentes.js';
import { joursTache, decalerOuvres, champsDate } from './agenda.js';

const PAS = 15, DERNIER_DEBUT = 23 * 60 + 45, MINUIT = 23 * 60 + 59, DUREE_DEFAUT = 60;

// Heure de début pour un haut de bloc à y pixels du haut de la colonne (heure hMin), au quart d'heure le plus proche.
export function heureDepuisY(y, hMin, heurePx = 52) {
  const min = hMin * 60 + Math.round((y / heurePx) * 60 / PAS) * PAS;
  return toHHMM(Math.max(hMin * 60, Math.min(DERNIER_DEBUT, min)));
}

const duree = t => (t.debut && t.fin ? Math.max(toMin(t.fin) - toMin(t.debut), PAS) : DUREE_DEFAUT);
const finDe = (debut, d) => (debut ? toHHMM(Math.min(toMin(debut) + d, MINUIT)) : '');

/**
 * Écritures pour poser une plage à (date, debut) ; debut '' = journée (sans heure).
 * @param taches  Map id → tâche, mise à jour pour qu'un second appel (échange) voie le premier
 * @param src     { id, occ } : occ = date de l'occurrence d'une tâche répétée
 * @returns { patchs: { id: champs }, nouvelles: tâche[] } ou null si rien ne change
 */
export function planDeplacement(taches, { id, occ = '', date: jourSaisi = '' }, { date, debut }) {
  const t = taches.get(id);
  if (!t) return null;
  const fin = finDe(debut, duree(t));
  if (t.rec?.freq && occ) {
    if (date === occ && debut === (t.debut || '')) return null;
    const { occ: o, tache } = deplacerOccurrence(t, occ, date);
    taches.set(id, { ...t, occ: o });
    return { patchs: { [id]: { occ: o } }, nouvelles: [{ ...tache, debut, fin }] };
  }
  // Tâche sur plusieurs jours : le jour saisi (n-ième) se pose sur la cible, la tâche garde son nombre de jours.
  const jours = joursTache(t);
  if (jours.length > 1) {
    // Cible un week-end : ramenée au lundi, puis le jour saisi (n-ième) s'y pose.
    const cible = dow(date) < 5 ? date : decalerOuvres(date, 1);
    date = decalerOuvres(cible, -Math.max(jours.indexOf(jourSaisi), 0));
  }
  if (t.date === date && (t.debut || '') === debut) return null;
  const champs = { ...champsDate(t, date), debut, fin };
  // Entretien d'obligation changé de mois : il compte toujours pour son mois d'origine (comme dans Planifier).
  if (t.oblig) {
    const rattache = t.moisRattache ?? (t.date && date.slice(0, 7) !== t.date.slice(0, 7) ? t.date.slice(0, 7) : undefined);
    champs.moisRattache = rattache && rattache !== date.slice(0, 7) ? rattache : undefined;
  }
  taches.set(id, { ...t, ...champs });
  return { patchs: { [id]: champs }, nouvelles: [] };
}

// a prend la place de b et b celle de a ; chacun garde sa durée. Les patchs d'une même tâche sont fusionnés.
export function planEchange(taches, a, b) {
  if (a.id === b.id && (a.occ || '') === (b.occ || '')) return null;
  const pa = planDeplacement(taches, a, { date: b.date, debut: b.debut });
  const pb = planDeplacement(taches, b, { date: a.date, debut: a.debut });
  if (!pa && !pb) return null;
  const patchs = {};
  for (const p of [pa, pb]) for (const [id, champs] of Object.entries(p?.patchs ?? {})) patchs[id] = { ...patchs[id], ...champs };
  return { patchs, nouvelles: [...(pa?.nouvelles ?? []), ...(pb?.nouvelles ?? [])] };
}
