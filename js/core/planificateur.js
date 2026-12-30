// Planification à l'avance des moments managériaux (double écoute, entretien mensuel) sur un mois,
// selon la présence des collaborateurs : de préférence en début de mois, jamais pendant une absence,
// en évitant si possible les jours où le collaborateur est de back office, et sans chevaucher l'agenda du manager.

import { addDays, toMin, toHHMM, fmtCourt, fmtMois, dow } from './dates.js';

export const ACTIVITES = {
  de: { id: 'de', titre: 'Double écoute', cat: 'coaching', oblig: 'coaching', duree: 60 },
  em: { id: 'em', titre: 'Entretien mensuel', cat: 'entretien', oblig: 'mensuel', duree: 45 },
};

const MIDI = 13 * 60;

export function joursOuvresDuMois(mois, estOuvre) {
  const out = [];
  for (let d = `${mois}-01`; d.startsWith(mois); d = addDays(d, 1)) if (estOuvre(d)) out.push(d);
  return out;
}

const chevauche = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;
// Une consigne vise-t-elle ce jour ? (jours de la semaine 0 = lundi, et/ou période du … au …)
const jourVise = (r, d) => (!r.joursSemaine?.length || r.joursSemaine.includes(dow(d))) && (!r.du || d >= r.du) && (!r.au || d <= r.au);
// Une portion d'absence ou de service touche-t-elle le créneau [s, e) ?
const touche = (portion, s, e) => portion === 'journee' || (portion === 'matin' && s < MIDI) || (portion === 'apresmidi' && e > MIDI);

// Résumé « 7–9 déc. » d'une liste de dates.
const plage = dates => (dates.length === 1 ? fmtCourt(dates[0]) : `${fmtCourt(dates[0])} → ${fmtCourt(dates.at(-1))}`);

/**
 * o = {
 *   mois: 'AAAA-MM', collabs: [{ id, prenom }], activites: ['de', 'em'],
 *   fenetre: 10 (jours ouvrés de « début de mois »), eviterBO: true, maxParJour: 3,
 *   heureDebut, heureFin, pauseDebut, pauseFin, durees: { de, em },
 *   depuis: 'AAAA-MM-JJ' (aucune proposition avant),
 *   estOuvre(date), absence(collab, date) → portion | null, service(collab, date) → portion | null,
 *   occupe(date) → [[debutMin, finMin]] (agenda du manager), moments(date) → nombre de moments déjà prévus,
 *   existant(collab, activite) → { id, date, debut } | null,
 *   joursPris(collab) → dates où ce collaborateur a déjà un moment (évitées si possible),
 *   absenceManager(date) → portion | null : congés du manager, qui mène les moments,
 *   heures: { em: '14:30' } : heure de début imposée pour une activité (seul créneau essayé),
 *   pres: 'AAAA-MM-JJ' : replanification, on prend le jour libre le plus proche de cette date (avant ou après),
 *   heurePreferee: 'HH:MM' : heure essayée en premier (celle du moment déplacé),
 *   regles: consignes du manager (voir core/consignes.js) : interdire / preferer / horaire / exclure,
 *     chacune pour un collaborateur et/ou une activité (absents = tous) ; toujours respectées, jamais contournées.
 * }
 * → [{ collab, activite, statut: 'propose' | 'deja' | 'impossible', date, debut, fin, dansFenetre, notes }]
 */
export function proposerMois(o) {
  const opt = { fenetre: 10, eviterBO: true, maxParJour: 3, heureDebut: '08:30', heureFin: '18:00', pauseDebut: '12:00', pauseFin: '13:30',
    activites: ['de', 'em'], service: () => null, absenceManager: () => null, occupe: () => [], moments: () => 0, existant: () => null, depuis: `${o.mois}-01`, ...o };
  const jours = joursOuvresDuMois(opt.mois, opt.estOuvre);
  const fenetre = new Set(jours.slice(0, opt.fenetre));
  const possibles = jours.filter(d => d >= opt.depuis);
  // Replanification : les jours sont essayés du plus proche au plus lointain de la date d'origine (à égalité, le plus tôt).
  const ecart = d => Math.abs(Date.parse(d) - Date.parse(opt.pres));
  const ordreJours = opt.pres ? [...possibles].sort((a, b) => ecart(a) - ecart(b) || a.localeCompare(b)) : possibles;
  const ajoutes = new Map(); // date → [[s, e]] proposés dans ce calcul
  const parJour = new Map();
  const duree = id => opt.durees?.[id] ?? ACTIVITES[id].duree;

  // Les collaborateurs les plus contraints (moins de jours libres en début de mois) passent en premier.
  const libres = c => possibles.filter(d => fenetre.has(d) && opt.absence(c.id, d) !== 'journee' && !(opt.eviterBO && opt.service(c.id, d) === 'journee')).length;
  const ordre = [...opt.collabs].sort((a, b) => libres(a) - libres(b) || String(a.prenom).localeCompare(String(b.prenom), 'fr'));

  // Une consigne « du mois » ne vaut que pour ce mois-là.
  const regles = (opt.regles ?? []).filter(r => !r.mois || r.mois === opt.mois);
  const exclus = new Set(regles.filter(r => r.type === 'exclure').map(r => r.collab));
  const res = [];
  for (const c of ordre) {
    if (exclus.has(c.id)) continue;
    const joursDuCollab = new Set(opt.joursPris?.(c.id) ?? []);
    for (const actId of opt.activites) {
      const ex = opt.existant(c.id, actId);
      if (ex) { res.push({ collab: c.id, activite: actId, statut: 'deja', date: ex.date, debut: ex.debut ?? '', fin: ex.fin ?? '', tacheId: ex.id, dansFenetre: fenetre.has(ex.date), notes: [] }); joursDuCollab.add(ex.date); continue; }
      const choix = chercher(c, actId, joursDuCollab, true) ?? chercher(c, actId, joursDuCollab, false);
      if (!choix) {
        res.push({ collab: c.id, activite: actId, statut: 'impossible', date: '', debut: '', fin: '', dansFenetre: false, notes: ['Aucun créneau libre ce mois-ci'] });
        continue;
      }
      joursDuCollab.add(choix.date);
      if (!ajoutes.has(choix.date)) ajoutes.set(choix.date, []);
      ajoutes.get(choix.date).push([toMin(choix.debut), toMin(choix.fin)]);
      parJour.set(choix.date, (parJour.get(choix.date) ?? 0) + 1);
      res.push({ collab: c.id, activite: actId, statut: 'propose', ...choix });
    }
  }
  return res;

  // Cherche le premier créneau, par ordre de préférence : début de mois sans back office, reste du mois
  // sans back office, puis (en dernier recours) les jours de back office.
  function chercher(c, actId, joursDuCollab, autreJourQueLautreActivite) {
    const d0 = duree(actId);
    // enFenetre === null : le début de mois n'est pas une préférence (replanification au plus près).
    const paliers = opt.pres
      ? (opt.eviterBO ? [[null, false], [null, true]] : [[null, null]])
      : opt.eviterBO
        ? [[true, false], [false, false], [true, true], [false, true]]
        : [[true, null], [false, null]];
    // Consignes qui visent ce collaborateur et cette activité.
    const R = regles.filter(r => (!r.collab || r.collab === c.id) && (!r.activite || r.activite === actId));
    const interdit = d => R.some(r => r.type === 'interdire' && jourVise(r, d));
    const prefere = d => R.some(r => r.type === 'preferer' && jourVise(r, d));
    const horaires = R.filter(r => r.type === 'horaire');
    const jours = opt.pres || !R.some(r => r.type === 'preferer') ? ordreJours
      : [...ordreJours].sort((a, b) => Number(prefere(b)) - Number(prefere(a)));
    const imposee = opt.heures?.[actId];
    const creneaux = [];
    if (imposee) creneaux.push(toMin(imposee));
    else {
      if (opt.heurePreferee) creneaux.push(toMin(opt.heurePreferee));
      for (let s = toMin(opt.heureDebut); s + d0 <= toMin(opt.heureFin); s += 30) if (!creneaux.includes(s)) creneaux.push(s);
    }
    const creneauxOk = creneaux.filter(s => horaires.every(r => (!r.apres || s >= toMin(r.apres)) && (!r.avant || s + d0 <= toMin(r.avant))));
    const absents = [], enBO = [], managerAbsent = [];
    for (const [enFenetre, avecBO] of paliers) {
      for (const d of jours) {
        if (enFenetre !== null && fenetre.has(d) !== enFenetre) continue;
        if (interdit(d)) continue;
        if (autreJourQueLautreActivite && joursDuCollab.has(d)) continue;
        const absM = opt.absenceManager(d);
        if (absM === 'journee') { if (enFenetre) managerAbsent.push(d); continue; }
        const abs = opt.absence(c.id, d);
        const bo = opt.service(c.id, d);
        if (abs === 'journee') { if (enFenetre) absents.push(d); continue; }
        if (avecBO === false && bo) { if (enFenetre && !absents.includes(d)) enBO.push(d); continue; }
        if (avecBO === true && !bo) continue;
        if ((opt.moments(d) + (parJour.get(d) ?? 0)) >= opt.maxParJour) continue;
        const pris = [...opt.occupe(d), ...(ajoutes.get(d) ?? [])];
        for (const s of creneauxOk) {
          const e = s + d0;
          if (chevauche(s, e, toMin(opt.pauseDebut), toMin(opt.pauseFin))) continue;
          if (abs && touche(abs, s, e)) continue;
          if (absM && touche(absM, s, e)) continue;
          if (opt.eviterBO && avecBO !== true && bo && touche(bo, s, e)) continue;
          if (pris.some(([a, b]) => chevauche(s, e, a, b))) continue;
          if (opt.pres) {
            const notes = [`Date libre la plus proche du ${fmtCourt(opt.pres)}`];
            if (bo) notes.push('Jour de back office : aucun autre créneau');
            if (!fenetre.has(d)) notes.push('Hors début de mois');
            return { date: d, debut: toHHMM(s), fin: toHHMM(e), dansFenetre: fenetre.has(d), notes };
          }
          const notes = [];
          const avant = absents.filter(x => x < d);
          if (avant.length) notes.push(`Absent(e) ${plage([...new Set(avant)].sort())} : date décalée`);
          const vousAvant = managerAbsent.filter(x => x < d);
          if (vousAvant.length) notes.push(`Vous êtes absent(e) ${plage([...new Set(vousAvant)].sort())}`);
          if (bo) notes.push('Jour de back office : aucun autre créneau');
          else if (enBO.some(x => x < d)) notes.push('Jours de back office évités');
          if (!enFenetre) notes.push('Hors début de mois');
          return { date: d, debut: toHHMM(s), fin: toHHMM(e), dansFenetre: enFenetre, notes };
        }
      }
    }
    return null;
  }
}

/**
 * Moments déjà planifiés qui tombent pendant une absence : propose la date libre la plus proche
 * dans le même mois (avant ou après, jamais avant « depuis »), à la même heure si possible ;
 * à défaut, les premiers jours du mois suivant (o.moisSuivant === false pour l'interdire).
 * De même (motif: 'bo', option o.eviterBO) pour un moment tombé un jour de back office du collaborateur, seulement si une date
 * sans back office existe dans le mois et que cette date n'a pas été gardée exprès (tache.gardeBO === tache.date).
 * La proposition porte moisRattache : le mois auquel le moment compte.
 * Long arrêt (o.dureeAbsence(collab, date) ≥ o.seuilLongArret jours) et plus de date dans le mois :
 * pas de report, abandon: true (le moment de ce mois est perdu, celui du mois suivant reste à planifier).
 * taches : [{ id, collab, activite, date, debut, fin }] ; o : mêmes dépendances que proposerMois.
 * → [{ tache, raison, proposition: { date, debut, fin, notes } | null }]
 */
export function aReplanifier(taches, o) {
  const out = [];
  for (const t of taches) {
    const s = toMin(t.debut || '09:00'), e = toMin(t.fin || t.debut || '10:00');
    const absC = o.absence(t.collab, t.date), absM = o.absenceManager?.(t.date) ?? null;
    const collabAbsent = absC && touche(absC, s, e), managerAbsentLa = absM && touche(absM, s, e);
    const mois = t.date.slice(0, 7);
    const enService = p => !!p && touche(p, s, e);
    const surBO = !collabAbsent && !managerAbsentLa && !!o.eviterBO && t.gardeBO !== t.date && enService(o.service?.(t.collab, t.date));
    if (!collabAbsent && !managerAbsentLa && !surBO) continue;
    const abs = collabAbsent ? absC : absM;
    // Mois auquel le moment appartient : il reste « l'entretien de décembre » même s'il a déjà glissé en janvier.
    const moisRattache = t.moisRattache ?? mois;
    const commun = { ...o, collabs: [{ id: t.collab }], activites: [t.activite], existant: () => null,
      // le moment à déplacer ne bloque plus son propre créneau
      occupe: d => o.occupe(d).filter(([a, b]) => !(d === t.date && a === toMin(t.debut) && b === toMin(t.fin))),
      moments: d => Math.max(0, o.moments(d) - (d === t.date ? 1 : 0)) };
    let [p] = proposerMois({ ...commun, mois, pres: t.date, heurePreferee: t.debut });
    if (surBO) {
      // Le collaborateur est là : on ne propose que s'il existe, dans le même mois, une date sans back office.
      if (p?.statut !== 'propose' || o.service(t.collab, p.date)) continue;
      out.push({ tache: t, motif: 'bo', raison: 'est de back office ce jour-là', parManager: false, abandon: false, raisonAbandon: '',
        proposition: { date: p.date, debut: p.debut, fin: p.fin, notes: p.notes, moisRattache, moisSuivant: false } });
      continue;
    }
    let notesSuivant = [];
    // Long arrêt du collaborateur (maladie, maternité…) et plus rien dans le mois : le moment du mois est abandonné, pas reporté.
    const duree = collabAbsent ? (o.dureeAbsence?.(t.collab, t.date) ?? 0) : 0;
    const abandon = p?.statut !== 'propose' && !!o.seuilLongArret && duree >= o.seuilLongArret;
    if (abandon) p = null;
    else if (p?.statut !== 'propose' && o.moisSuivant !== false) {
      // Plus rien de libre ce mois-ci : premiers jours ouvrés du mois suivant (même préférences que la planification).
      const suivant = addDays(`${mois}-28`, 7).slice(0, 7);
      const depuis = o.depuis && o.depuis > `${suivant}-01` ? o.depuis : `${suivant}-01`;
      [p] = proposerMois({ ...commun, mois: suivant, depuis, heurePreferee: t.debut });
      notesSuivant = [`Reporté au mois suivant : plus de date libre en ${fmtMois(mois)}`];
    }
    const quand = abs === 'journee' ? 'toute la journée' : abs === 'matin' ? 'le matin' : 'l’après-midi';
    out.push({ tache: t, motif: 'absence', raison: collabAbsent ? `absent(e) ${quand}` : `: vous êtes absent(e) ${quand}`, parManager: !collabAbsent,
      abandon, raisonAbandon: abandon ? `Arrêt de ${duree} jours : plus de date possible en ${fmtMois(mois)}` : '',
      proposition: p?.statut === 'propose'
        ? { date: p.date, debut: p.debut, fin: p.fin, notes: [...notesSuivant, ...p.notes], moisRattache, moisSuivant: p.date.slice(0, 7) !== mois }
        : null });
  }
  return out;
}
