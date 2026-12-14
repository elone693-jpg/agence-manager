// Équipe, absences et présence.
// Collaborateur : { prenom, nom, poste, entree, sortie?, actif, couleur, dda }
// Absence : { collab, du, au, type, portionDebut, portionFin, statut: 'validee'|'demandee', heures?, note }
//   portionDebut/portionFin : 'journee' | 'matin' | 'apresmidi'
//   Jamais de motif médical : le type « maladie » suffit.

import { TYPES_ABSENCE } from './defaults.js';
import { addDays, diffDays } from './dates.js';
import { recurrenceValide } from './backoffice.js';

export const nomComplet = c => `${c.prenom} ${c.nom}`.trim();
export const initiales = c => `${c.prenom?.[0] ?? ''}${c.nom?.[0] ?? ''}`.toUpperCase();
export const typeAbsence = id => TYPES_ABSENCE.find(t => t.id === id) ?? TYPES_ABSENCE.find(t => t.id === 'autre');

// Le manager : réglé dans Réglages → Profil, sinon la seule fiche dont le poste est directeur/manager.
export function moiDe(reglages, equipe) {
  const id = reglages?.moi;
  if (id && equipe.some(c => c.id === id)) return id;
  const dir = equipe.filter(c => /directeur|directrice|manager|responsable/i.test(c.poste ?? ''));
  return dir.length === 1 ? dir[0].id : null;
}
export const actifLe = (c, date) => c.actif !== false && (!c.entree || c.entree <= date) && (!c.sortie || c.sortie >= date);

// Absences effectives un jour donné, avec la portion concernée ce jour-là.
// Dernier jour d'une absence. au vide : un seul jour, sauf absence répétée ou marquée sans fin
// (long arrêt sans date de retour), qui court indéfiniment.
export const finAbsence = a => a.au || (a.rec || a.sansFin ? '9999-12-31' : a.du);

export function absencesLe(absences, date, { inclureDemandees = true } = {}) {
  const out = [];
  for (const a of absences) {
    if (!a.du || a.du > date || finAbsence(a) < date) continue;
    if (a.statut === 'refusee' || (!inclureDemandees && a.statut === 'demandee')) continue;
    if (a.rec) {
      if (!recurrenceValide(a.rec, a.du, date)) continue;
      out.push({ ...a, portion: a.portionDebut || 'journee', absent: typeAbsence(a.type).absent });
      continue;
    }
    let portion = 'journee';
    if (a.du === date && a.portionDebut && a.portionDebut !== 'journee') portion = a.portionDebut;
    if ((a.au || a.du) === date && a.portionFin && a.portionFin !== 'journee') portion = a.du === date && portion !== 'journee' ? portion : a.portionFin;
    out.push({ ...a, portion, absent: typeAbsence(a.type).absent });
  }
  return out;
}

// Premier jour de [from, to] où l'absence s'applique (utile pour une absence répétée), ou null.
export function prochaineOccurrence(a, from, to) {
  const debut = a.du > from ? a.du : from, fin = finAbsence(a) < to ? finAbsence(a) : to;
  for (let d = debut; d <= fin; d = addDays(d, 1)) if (absencesLe([a], d).length) return d;
  return null;
}

// Présents un jour : 1 par journée, 0,5 par demi-journée d'absence. Le télétravail compte comme présent.
export function presence(equipe, absences, date) {
  const actifs = equipe.filter(c => actifLe(c, date));
  const abs = absencesLe(absences, date, { inclureDemandees: false }).filter(a => a.absent);
  let presents = 0;
  for (const c of actifs) {
    const mine = abs.filter(a => a.collab === c.id);
    if (mine.some(a => a.portion === 'journee')) continue;
    const demi = new Set(mine.map(a => a.portion));
    presents += demi.size >= 2 ? 0 : demi.size === 1 ? 0.5 : 1;
  }
  return { presents, effectif: actifs.length };
}

// Heures de formation DDA réalisées sur l'année civile (absences « formation » validées).
export function heuresFormation(absences, collabId, annee) {
  return absences
    .filter(a => a.collab === collabId && a.type === 'formation' && a.statut !== 'refusee' && a.statut !== 'demandee')
    .filter(a => (a.du || '').startsWith(String(annee)))
    .reduce((s, a) => s + (Number(a.heures) || 0), 0);
}

// Durée en jours calendaires de l'absence continue d'un collaborateur qui couvre cette date (0 s'il est présent).
// Les prolongations s'enchaînent : deux absences séparées seulement par des jours non ouvrés (week-end, férié)
// forment un seul bloc, comme un arrêt maladie renouvelé le lundi.
// types : ne compter que ces types d'absence (ex. ['maladie', 'maternite']) ; par défaut toutes les absences.
export function dureeAbsenceContinue(absences, collab, date, estOuvre, types = null) {
  const blocs = absences
    .filter(a => a.collab === collab && a.du && !a.rec && a.statut !== 'refusee' && typeAbsence(a.type).absent && (!types || types.includes(a.type)))
    .map(a => [a.du, finAbsence(a)]).sort((x, y) => x[0].localeCompare(y[0]));
  const fusion = [];
  for (const [du, au] of blocs) {
    const der = fusion.at(-1);
    let colle = false;
    if (der) {
      colle = du <= addDays(der[1], 1);
      for (let d = addDays(der[1], 1); !colle && d < du && !estOuvre(d); d = addDays(d, 1)) if (addDays(d, 1) === du) colle = true;
    }
    if (colle) { if (au > der[1]) der[1] = au; } else fusion.push([du, au]);
  }
  const b = fusion.find(([du, au]) => du <= date && date <= au);
  return b ? diffDays(b[0], b[1]) + 1 : 0;
}
