// Jours à risque et rotation des bureaux du back office.
// Traduction fidèle de l'ancien outil (effMap et deskPlan de son index.html), vérifiée contre lui
// (tests/rotation-conformite.test.mjs).

import { dutyIds, enRotation, enDoublure } from './rotation.js';
import { diffDays, mondayOf } from './dates.js';

/**
 * Effectif présent chaque jour ouvré (1 par journée, 0,5 par demi-journée) et niveau de risque :
 * 'crit' si le back office n'est pas couvert, 'warn' si l'effectif est sous le seuil.
 * @param plan    résultat de calculerRotation
 * @param equipe  même équipe que celle passée au moteur
 */
export function effectifs(plan, equipe, { seuil } = {}) {
  const s = Math.max(1, +seuil || 2);
  return Object.values(plan).filter(P => !P.ferie).map(P => {
    const inR = equipe.filter(c => enRotation(c, P.iso) && !enDoublure(c, P.iso));
    let eff = 0;
    for (const c of inR) { const ab = P.absents.find(x => x.id === c.id); eff += ab ? (ab.p === 'journee' ? 0 : 0.5) : 1; }
    const level = (P.short.matin || P.short.apresmidi) ? 'crit' : eff < s ? 'warn' : null;
    return { d: P.iso, eff, level, absents: P.absents, seuil: s };
  });
}
export const joursARisque = (plan, equipe, opts) => effectifs(plan, equipe, opts).filter(r => r.level);

// Plan du rez-de-chaussée (coordonnées du schéma SVG de l'ancien outil). n : numéro dans le sens horaire.
export const BUREAUX = {
  O2: { nom: 'Ouvert 02', n: 1, x: 150, y: 40, w: 250, h: 150 },
  O1: { nom: 'Ouvert 01', n: 2, x: 590, y: 40, w: 260, h: 150 },
  F1: { nom: 'Fermé 01', n: 3, x: 590, y: 190, w: 260, h: 170 },
  O4: { nom: 'Ouvert 04', n: 4, x: 400, y: 560, w: 150, h: 150 },
  F3: { nom: 'Fermé 03', n: 5, x: 400, y: 340, w: 190, h: 220 },
  F2: { nom: 'Fermé 02', n: 6, x: 400, y: 190, w: 190, h: 150 },
  O3: { nom: 'Ouvert 03', bo: true, x: 150, y: 190, w: 250, h: 170 },
  F4: { nom: 'Fermé 04', hors: true, x: 550, y: 560, w: 100, h: 150 },
  F5: { nom: 'Fermé 05', hors: true, x: 650, y: 560, w: 100, h: 150 },
  O5: { nom: 'Ouvert 05', hors: true, x: 750, y: 560, w: 100, h: 150 },
};
export const ROT = ['O2', 'O1', 'F1', 'O4', 'F3', 'F2'], PRIO = ['F1', 'F2', 'F3'], EXT = ['O4', 'O2', 'O1'];

/**
 * Bureau de chacun, chaque jour ouvré à partir de from.
 * @param plan   calculerRotation depuis le lundi de min(debut, from) : le rang du jour compte depuis ce lundi
 * @param equipe même équipe que celle passée au moteur
 * @returns { date: { desks: { bureau: collabId }, pool, bo, sans, presents, absents } }
 */
export function planBureaux(plan, equipe, { debut, rythme = 'semaine', from }) {
  const start = mondayOf(debut && debut < from ? debut : from);
  const team = equipe.filter(c => c.actif), rank = Object.fromEntries(team.map((c, i) => [c.id, i]));
  const out = {};
  let jourIdx = -1;
  for (const d of Object.keys(plan).sort()) {
    const P = plan[d];
    if (P.ferie) continue;
    jourIdx++;
    if (d < from) continue;
    const k = rythme === 'jour' ? jourIdx : Math.round(diffDays(start, mondayOf(d)) / 7);
    const presents = team.filter(c => P.present.includes(c.id));
    const bo = P.matin[0] || dutyIds(P)[0] || null;
    const autres = presents.filter(c => c.id !== bo);
    // fermés d'abord, puis autant de bureaux d'extension que nécessaire ; l'ordre de rotation reste le sens horaire
    const ouverts = [...PRIO, ...EXT.slice(0, Math.max(0, autres.length - PRIO.length))];
    const pool = ROT.filter(x => ouverts.includes(x));
    const n = pool.length, desks = {}, sans = [];
    if (bo) desks.O3 = bo;
    // Place « maison » de chacun sur un cycle de la taille de l'équipe, qui avance d'un cran par période ;
    // ceux dont la place tombe hors des bureaux ouverts prennent les bureaux libres, dans le sens horaire.
    const T = Math.max(team.length, n), home = c => ((rank[c.id] + k) % T + T) % T;
    const pris = new Set(), flottants = [];
    for (const c of autres.slice().sort((a, b) => home(a) - home(b))) {
      const h = home(c);
      if (h < n && !pris.has(h)) { pris.add(h); desks[pool[h]] = c.id; } else flottants.push(c);
    }
    for (const c of flottants) {
      let i = 0;
      while (i < n && pris.has(i)) i++;
      if (i >= n) { sans.push(c.id); continue; }
      pris.add(i); desks[pool[i]] = c.id;
    }
    out[d] = { desks, pool, bo, sans, presents: presents.length, absents: P.absents };
  }
  return out;
}
