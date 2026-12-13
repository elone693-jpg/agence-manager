import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equite, activite, progression, basculerTache, PERIODES_EQUITE, PERIODES_ACTIVITE } from '../js/core/boStats.js';

// Plan écrit à la main : 2 semaines, A, B, C ; le 10 relais A matin / B après-midi (C absent, A absent l'après-midi, B le matin).
const J = (iso, matin, apresmidi = matin, absents = []) => ({ iso, ferie: '', matin, apresmidi, absents });
const ab = (id, p) => ({ id, p, a: { type: 'conges' } });
const PLAN = Object.fromEntries([
  J('2026-12-07', ['A']), J('2026-12-08', ['B']), J('2026-12-09', ['C']),
  J('2026-12-10', ['A'], ['B'], [ab('C', 'journee'), ab('A', 'apresmidi'), ab('B', 'matin')]),
  J('2026-12-11', ['A']), J('2026-12-14', ['B']), J('2026-12-15', ['A'], ['A'], [ab('C', 'journee')]),
  J('2026-12-16', ['B']), J('2026-12-17', ['C']), J('2026-12-18', ['A'], ['A'], [ab('B', 'apresmidi')]),
].map(j => [j.iso, j]));
const EQUIPE = [
  { id: 'A', actif: true, debut: '', fin: '' }, { id: 'B', actif: true, debut: '', fin: '' },
  { id: 'C', actif: true, debut: '', fin: '' }, { id: 'D', actif: true, debut: '', fin: '2026-12-01' },
];
const parId = rows => Object.fromEntries(rows.map(r => [r.id, r]));

test('équité : relais compté 0,5', () => {
  const r = parId(equite(PLAN, EQUIPE));
  assert.equal(r.A.bo, 4.5); assert.equal(r.B.bo, 3.5); assert.equal(r.C.bo, 2);
});

test('équité : présence, absences et part attendue proportionnelle à la présence', () => {
  const r = parId(equite(PLAN, EQUIPE));
  assert.deepEqual([r.A.pres, r.B.pres, r.C.pres], [9.5, 9, 8]);
  assert.deepEqual([r.A.abs, r.B.abs, r.C.abs], [0.5, 1, 2]);
  assert.equal(Math.round(r.A.attendu * 100) / 100, 3.58);
  assert.equal(Math.round(r.B.attendu * 100) / 100, 3.4);
  assert.equal(Math.round(r.C.attendu * 100) / 100, 3.02);
});

test('équité : personne hors rotation sur la période retirée', () => {
  assert.equal(parId(equite(PLAN, EQUIPE)).D, undefined);
});

const TACHES = [{ id: 't1', creneau: 'matin' }, { id: 't2', creneau: 'apresmidi' }];
const JOURNAL = {
  '2026-12-07': { done: { t1: { at: '09:00' }, t2: { at: '15:00' } }, vol: { t1: 10 } },
  '2026-12-08': { vol: { t1: 20, t2: 4 } },
  '2026-12-10': { vol: { t1: 30 } },
  '2026-12-11': { cpt: { md: 100 } },
};

test('activité : jours saisis, programme complet, totaux et compteurs', () => {
  const a = activite(PLAN, JOURNAL, TACHES, { from: '2026-12-07', to: '2026-12-18' });
  assert.equal(a.jours, 10);
  assert.equal(a.joursSaisis, 4);
  assert.equal(a.completPct, 10);
  assert.deepEqual(a.totaux, { t1: { total: 60, n: 3 }, t2: { total: 4, n: 1 } });
  assert.deepEqual(a.cpt.md, { moyenne: 100, n: 1 });
  assert.equal(a.cpt.mf, null);
  assert.deepEqual(a.semaines.map(s => [s.lundi, s.parTache.t1]), [['2026-12-07', { s: 60, n: 3 }], ['2026-12-14', { s: 0, n: 0 }]]);
});

test('activité : moyenne sur les seuls jours saisis, relais réparti entre les deux personnes', () => {
  const { parCollab } = activite(PLAN, JOURNAL, TACHES, { from: '2026-12-07', to: '2026-12-18' });
  assert.equal(parCollab.A.n, 3);
  assert.equal(parCollab.A.t.t1, 25 / 3);
  assert.equal(parCollab.B.n, 2);
  assert.equal(parCollab.B.t.t1, 17.5);
  assert.equal(parCollab.B.t.t2, 2);
  assert.equal(parCollab.C, undefined);
});

test('progression du jour', () => {
  assert.deepEqual(progression(JOURNAL['2026-12-07'], TACHES), { n: 2, total: 2 });
  assert.deepEqual(progression({}, TACHES), { n: 0, total: 2 });
});

test('basculerTache garde vol, cpt et note', () => {
  const j = { done: { t1: { at: '09:00' } }, vol: { t1: 5 }, cpt: { md: 3 }, note: 'x' };
  const k = basculerTache(j, 't2', true, '10:05');
  assert.deepEqual(k, { done: { t1: { at: '09:00' }, t2: { at: '10:05' } }, vol: { t1: 5 }, cpt: { md: 3 }, note: 'x' });
  assert.deepEqual(basculerTache(k, 't1', false).done, { t2: { at: '10:05' } });
  assert.deepEqual(j.done, { t1: { at: '09:00' } }); // pas de modification en place
});

test('périodes : jamais avant le début du back office', () => {
  const e = PERIODES_EQUITE('2026-12-16', '2026-12-01');
  assert.deepEqual(e['4w'].slice(0, 2), ['2026-11-30', '2026-12-18']); // début ramené à son lundi, comme l'ancien outil
  assert.deepEqual(e.month.slice(0, 2), ['2026-12-01', '2026-12-18']);
  assert.deepEqual(e.all.slice(0, 2), ['2026-11-30', '2026-12-18']);
  // Le samedi, la semaine en cours est la suivante (comme l'ancien outil).
  assert.equal(PERIODES_EQUITE('2026-12-19', '2026-01-05')['4w'][1], '2026-12-25');
  const a = PERIODES_ACTIVITE('2026-12-16', '2026-09-21');
  assert.deepEqual(a['12w'].slice(0, 2), ['2026-09-28', '2026-12-16']);
  assert.deepEqual(a.all.slice(0, 2), ['2026-09-21', '2026-12-16']);
});
