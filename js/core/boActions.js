// Back office : modifications du Planning (échange ou décalage d'un jour, calendrier, ordre de passage)
// et leurs conséquences sur les semaines suivantes. Fonctions pures : elles renvoient de nouvelles tables.

import { addDays, dow, mondayOf } from './dates.js';
import { calculerRotation, dutyIds, fixeLe, fixesAu } from './rotation.js';

// ids === null : le jour revient à la rotation automatique ; une semaine sans cellule disparaît.
export function poserAffectation(affectations, date, ids, mode = 'echange') {
  const m = mondayOf(date), cells = { ...(affectations[m]?.cells ?? {}) };
  if (ids === null) delete cells[date]; else cells[date] = { ids, mode };
  const out = { ...affectations };
  if (Object.keys(cells).length) out[m] = { cells }; else delete out[m];
  return out;
}

// « Tous les <jour de semaine de date> à partir de date, c'est collab » ('' = la rotation décide).
// Remplace ce qui était prévu pour ce jour de semaine à partir de la date ; ce qui précède est gardé.
export function poserJourFixe(joursFixes, date, collab) {
  const jour = dow(date), reste = (joursFixes ?? []).filter(f => f.jour !== jour || f.depuis < date);
  return fixeLe(reste, date) === collab ? reste : [...reste, { jour, collab, depuis: date }];
}
export const joursFixesActuels = fixesAu;

// Premières dates d'un jour de semaine (dates[jour] ≥ depuis) : pour régler la semaine entière d'un coup.
export const premierJour = (jour, depuis) => addDays(depuis, (jour - dow(depuis) + 7) % 7);

// etat : 'ferme' | 'ouvert' | null (retour au calendrier normal).
export function poserCalendrier(calendrier, date, etat, motif = '') {
  const out = { ...calendrier };
  if (etat === null) delete out[date]; else out[date] = { etat, motif };
  return out;
}

// Jours dont la personne de back office change entre deux versions de l'entrée (12 au plus, comme l'ancien outil).
// avant / apres : { affectations?, ordres?, ferie?, reglages? } remplaçant les champs de l'entrée.
export function consequences(entree, { date, jours = 28, avant = {}, apres = {} }) {
  const to = addDays(date, jours - 1);
  const p0 = calculerRotation({ ...entree, ...avant, from: date, to });
  const p1 = calculerRotation({ ...entree, ...apres, from: date, to });
  const out = [];
  for (const d of Object.keys(p1).sort()) {
    if (d < date || !p0[d]) continue;
    const a = p0[d].ferie ? [] : dutyIds(p0[d]), b = p1[d].ferie ? [] : dutyIds(p1[d]);
    if (a.join() !== b.join()) out.push({ date: d, avant: a, apres: b });
  }
  return out.slice(0, 12);
}

export const ordreBrouillon = (ordres, ids, depuis) => ({ ...ordres, [depuis]: { depuis, ordre: ids } });

export function prochainsTours(plan) {
  const out = {};
  for (const d of Object.keys(plan).sort()) {
    if (plan[d].ferie) continue;
    for (const id of dutyIds(plan[d])) out[id] ??= d;
  }
  return out;
}

export const estPasse = (date, aujourdhui) => date < aujourdhui;
