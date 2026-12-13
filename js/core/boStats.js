// Back office : équité de la répartition, activité saisie (volumes, compteurs) et liste du jour.
// Mêmes règles que les onglets Équité et Activité de l'ancien outil.

import { addDays, dow, mondayOf } from './dates.js';
import { dutyIds, enRotation } from './rotation.js';

const semaineCourante = j => (dow(j) > 4 ? addDays(mondayOf(j), 7) : mondayOf(j));
const borne = (from, start) => (from < start ? start : from);

// { cle: [from, to, libellé] } ; le début du back office est ramené à son lundi.
export function PERIODES_EQUITE(aujourdhui, debut) {
  const cur = semaineCourante(aujourdhui), end = addDays(cur, 4), start = mondayOf(debut || aujourdhui);
  return {
    '4w': [borne(addDays(cur, -21), start), end, '4 dernières semaines'],
    month: [borne(aujourdhui.slice(0, 8) + '01', start), end, 'Mois en cours'],
    all: [start, end, 'Depuis le début'],
  };
}

export function PERIODES_ACTIVITE(aujourdhui, debut) {
  const start = mondayOf(debut || aujourdhui), m = mondayOf(aujourdhui);
  return {
    '4w': [borne(addDays(m, -21), start), aujourdhui, '4 semaines'],
    '12w': [borne(addDays(m, -77), start), aujourdhui, '12 semaines'],
    month: [borne(aujourdhui.slice(0, 8) + '01', start), aujourdhui, 'Mois en cours'],
    all: [start, aujourdhui, 'Depuis le début'],
  };
}

// Un créneau de relais compte 0,5 ; une absence d'une demi-journée compte 0,5 d'absence et 0,5 de présence.
export function equite(plan, equipe) {
  const st = Object.fromEntries(equipe.map(c => [c.id, { id: c.id, bo: 0, pres: 0, abs: 0 }]));
  for (const day of Object.values(plan)) {
    if (day.ferie) continue;
    for (const id of day.matin) if (st[id]) st[id].bo += 0.5;
    for (const id of day.apresmidi) if (st[id]) st[id].bo += 0.5;
    for (const c of equipe) {
      if (!enRotation(c, day.iso)) continue;
      const ab = day.absents.find(x => x.id === c.id);
      if (ab) { st[c.id].abs += ab.p === 'journee' ? 1 : 0.5; st[c.id].pres += ab.p === 'journee' ? 0 : 0.5; } else st[c.id].pres += 1;
    }
  }
  const rows = equipe.map(c => st[c.id]).filter(s => s.pres || s.abs);
  const totalBo = rows.reduce((s, r) => s + r.bo, 0), totalPres = rows.reduce((s, r) => s + r.pres, 0);
  return rows.map(r => ({ ...r, attendu: totalPres ? totalBo * r.pres / totalPres : 0 }));
}

const saisi = v => v != null && v !== '';

export function activite(plan, journal, taches, { from, to }) {
  const jr = d => journal[d] ?? {};
  const days = Object.keys(plan).sort().filter(d => d >= from && d <= to && !plan[d].ferie);
  const withVol = days.filter(d => Object.keys(jr(d).vol ?? {}).length || Object.keys(jr(d).cpt ?? {}).length);
  const complet = days.filter(d => { const g = progression(jr(d), taches); return g.total && g.n === g.total; }).length;
  const totaux = Object.fromEntries(taches.map(t => [t.id, { total: 0, n: 0 }]));
  for (const d of withVol) for (const t of taches) { const v = jr(d).vol?.[t.id]; if (saisi(v)) { totaux[t.id].total += +v; totaux[t.id].n++; } }
  const cpt = {};
  for (const k of ['md', 'mf', 'ap']) {
    const vals = days.map(d => jr(d).cpt?.[k]).filter(saisi).map(Number);
    cpt[k] = vals.length ? { moyenne: vals.reduce((s, v) => s + v, 0) / vals.length, n: vals.length } : null;
  }
  const semaines = [];
  for (let m = mondayOf(from); m <= to; m = addDays(m, 7)) {
    const parTache = {};
    for (const t of taches) {
      let s = 0, n = 0;
      for (let i = 0; i < 5; i++) { const d = addDays(m, i), v = jr(d).vol?.[t.id]; if (d >= from && d <= to && saisi(v)) { s += +v; n++; } }
      parTache[t.id] = { s, n };
    }
    semaines.push({ lundi: m, parTache });
  }
  const by = {};
  for (const d of withVol) {
    const ids = dutyIds(plan[d]), v = jr(d).vol ?? {};
    for (const id of ids) {
      by[id] ??= { n: 0, t: {} };
      by[id].n++;
      for (const t of taches) if (saisi(v[t.id])) by[id].t[t.id] = (by[id].t[t.id] || 0) + (+v[t.id]) / ids.length;
    }
  }
  const parCollab = Object.fromEntries(Object.entries(by).map(([id, b]) => [id, { n: b.n, t: Object.fromEntries(Object.entries(b.t).map(([k, s]) => [k, s / b.n])) }]));
  return { jours: days.length, joursSaisis: withVol.length, completPct: days.length ? Math.round(complet / days.length * 100) : 0, cpt, totaux, semaines, parCollab };
}

export function progression(journalDuJour = {}, taches) {
  return { n: taches.filter(t => journalDuJour.done?.[t.id]).length, total: taches.length };
}

export function basculerTache(journalDuJour, tacheId, coche, heure) {
  const done = { ...(journalDuJour.done ?? {}) };
  if (coche) done[tacheId] = { at: heure }; else delete done[tacheId];
  return { ...journalDuJour, done };
}
