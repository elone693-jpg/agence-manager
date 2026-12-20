// Occurrences de tâches répétées (point hebdo, réunion mensuelle…) qui tombent sur une absence.
// On propose de déplacer seulement l'occurrence concernée, à la date libre la plus proche,
// sans jamais dépasser l'occurrence précédente ou la suivante de la série.

import { occurrences } from './agenda.js';
import { addDays, diffDays, toMin } from './dates.js';

const MIDI = 13 * 60;
const touche = (portion, s, e) => portion === 'journee' || (portion === 'matin' && s < MIDI) || (portion === 'apresmidi' && e > MIDI);
const chevauche = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;

// Plage horaire d'une tâche ; sans horaire, elle occupe la journée (seule une absence d'une journée la gêne).
function plage(t) {
  const s = toMin(t.debut);
  if (s == null) return null;
  return [s, toMin(t.fin) ?? s + 60];
}
// Une absence gêne-t-elle ce créneau ? Sans horaire, seule l'absence de toute la journée compte.
const gene = (portion, p) => !!portion && (p ? touche(portion, p[0], p[1]) : portion === 'journee');

/**
 * @param taches  toutes les tâches
 * @param o       { depuis, jusqua, absence(collab, date), absenceManager(date), estOuvre(date), occupe(date) → [[début, fin] en minutes] }
 * @returns       [{ tache, date, raison, parManager, proposition: { date } | null, bornes: [min, max] }]
 */
export function occurrencesAReplanifier(taches, o) {
  const out = [];
  for (const t of taches) {
    if (!t.rec?.freq || !t.date || t.statut === 'annule') continue;
    const p = plage(t);
    const collabs = t.collabs ?? [];
    for (const d of occurrences(t, o.depuis, o.jusqua)) {
      if ((t.occ?.[d]?.statut ?? 'afaire') !== 'afaire') continue;
      const absM = o.absenceManager?.(d) ?? null;
      const managerAbsent = gene(absM, p);
      // Un collectif tient même si une partie de l'équipe est absente : seul « tout le monde absent » compte.
      const absents = collabs.filter(c => gene(o.absence(c, d), p));
      const tousAbsents = collabs.length > 0 && absents.length === collabs.length;
      if (!managerAbsent && !tousAbsents) continue;

      // Bornes : entre l'occurrence précédente et la suivante de la série (dates prévues, annulées comprises).
      const serie = occurrences({ ...t, occ: {} }, addDays(d, -62), addDays(d, 62));
      const i = serie.indexOf(d);
      const min = [serie[i - 1] ? addDays(serie[i - 1], 1) : addDays(d, -31), o.depuis].sort().at(-1);
      const max = serie[i + 1] ? addDays(serie[i + 1], -1) : addDays(d, 31);

      const libre = c => {
        if (!o.estOuvre(c)) return false;
        if (gene(o.absenceManager?.(c) ?? null, p)) return false;
        if (collabs.some(x => gene(o.absence(x, c), p))) return false;
        if (p && (o.occupe?.(c) ?? []).some(([a, b]) => chevauche(p[0], p[1], a, b))) return false;
        return true;
      };
      // Au plus près ; à distance égale, la date la plus tôt.
      let choisie = null;
      for (let k = 1; !choisie && k <= Math.max(diffDays(min, d), diffDays(d, max)); k++) {
        for (const c of [addDays(d, -k), addDays(d, k)]) if (c >= min && c <= max && libre(c)) { choisie = c; break; }
      }
      const quand = portion => (portion === 'journee' ? 'toute la journée' : portion === 'matin' ? 'le matin' : 'l’après-midi');
      out.push({
        tache: t, date: d, parManager: managerAbsent,
        raison: managerAbsent ? `vous êtes absent(e) ${quand(absM)}` : collabs.length === 1 ? `absent(e) ${quand(o.absence(collabs[0], d))}` : 'toute l’équipe concernée est absente',
        proposition: choisie ? { date: choisie } : null,
        bornes: [min, max],
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Données à enregistrer pour déplacer une occurrence : la série la marque annulée (avec la date d'arrivée),
// et une tâche simple la remplace, reliée à la série.
export function deplacerOccurrence(t, date, nouvelle) {
  const occ = { ...(t.occ ?? {}), [date]: { ...(t.occ?.[date] ?? {}), annule: true, deplaceAu: nouvelle } };
  const { id: _i, rec: _r, occ: _o, _t, _tf, _tfT, ...base } = t;
  return { occ, tache: { ...base, date: nouvelle, statut: 'afaire', serie: t.id, occDe: date } };
}
