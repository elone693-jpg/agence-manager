// Jours à risque et rotation des bureaux : tests repris de l'ancien outil (mêmes données, mêmes attentes).
// Le PDF mensuel et l'écran des bureaux sont testés à l'étape 2, avec les écrans.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dutyIds } from '../js/core/rotation.js';
import { effectifs, joursARisque, planBureaux, BUREAUX, ROT } from '../js/core/bureaux.js';
import { mondayOf } from '../js/core/dates.js';
import { etatInitial, calculerEtat, equipeDe } from './etat-bo.mjs';

let state;
beforeEach(() => { state = etatInitial(); });
const compute = (from, to) => calculerEtat(state, from, to);
const riskDays = (from, to) => joursARisque(compute(from, to), equipeDe(state), { seuil: state.reglages.seuil });
const deskPlan = (from, to, rythme = 'semaine') => {
  const debut = state.reglages.debut;
  return planBureaux(compute(mondayOf(debut < from ? debut : from), to), equipeDe(state), { debut, rythme, from });
};

test('jours à risque : sous le seuil ou sans back office', () => {
  state.absences = {
    a: { collab: 'c1', du: '2026-10-12', au: '2026-10-12', portion: 'journee' },
    b: { collab: 'c2', du: '2026-10-12', au: '2026-10-12', portion: 'journee' },
    c: { collab: 'c3', du: '2026-10-12', au: '2026-10-12', portion: 'journee' },
  };
  let r = riskDays('2026-10-12', '2026-10-13');
  assert.equal(r.length, 1); assert.equal(r[0].eff, 1); assert.equal(r[0].level, 'warn');
  state.absences.d = { collab: 'c4', du: '2026-10-12', au: '2026-10-12', portion: 'journee' };
  r = riskDays('2026-10-12', '2026-10-12');
  assert.equal(r[0].level, 'crit');
});
test('effectifs : une demi-journée compte pour 0,5, seuil par défaut 2', () => {
  state.absences = { a: { collab: 'c1', du: '2026-10-12', au: '2026-10-12', portion: 'matin' } };
  const [j] = effectifs(compute('2026-10-12', '2026-10-12'), equipeDe(state), {});
  assert.equal(j.eff, 3.5);
  assert.equal(j.seuil, 2);
  assert.equal(j.level, null);
});
test('bureaux : BO à l’Ouvert 03, un bureau par personne, prioritaires jusqu’à 4 présents', () => {
  const dp = deskPlan('2026-10-05', '2026-10-30');
  for (const [d, x] of Object.entries(dp)) {
    assert.equal(x.desks.O3, dutyIds(compute(d, d)[d])[0], `${d} : BO à l'Ouvert 03`);
    const occ = Object.values(x.desks);
    assert.equal(new Set(occ).size, occ.length, `${d} : personne en double`);
    assert.ok(!x.desks.F4 && !x.desks.F5 && !x.desks.O5, 'bureaux hors rotation jamais attribués');
    const autres = Object.keys(x.desks).filter(k => k !== 'O3');
    if (autres.length <= 3) assert.ok(autres.every(k => ['F1', 'F2', 'F3'].includes(k)), `${d} : bureaux fermés 01-02-03 en priorité`);
    assert.equal(occ.length, x.presents, `${d} : chaque présent a un bureau`);
  }
});
test('bureaux : avec 6 présents, la rotation s’étend à l’Ouvert 04 puis à l’Ouvert 02', () => {
  state.equipe.c5 = { ...state.equipe.c5, actif: true };
  state.equipe.c6 = { nom: 'Collaborateur 6', couleur: 6, actif: true, ordre: 6 };
  for (const x of Object.values(deskPlan('2026-10-05', '2026-10-09'))) {
    assert.equal(x.presents, 6); assert.deepEqual(x.pool, ['O2', 'F1', 'O4', 'F3', 'F2']); assert.equal(Object.keys(x.desks).length, 6);
  }
});
test('bureaux : rythme hebdomadaire, 3 personnes gardent leur bureau, un cran dans le sens horaire chaque semaine', () => {
  const dp = deskPlan('2026-10-05', '2026-12-18', 'semaine');
  const jours = Object.keys(dp).sort(), semaines = [];
  for (const d of jours) { const l = semaines[semaines.length - 1]; const k = mondayOf(d); if (l && l.k === k) l.push(d); else { const n = [d]; n.k = k; semaines.push(n); } }
  const bureauDe = (d, id) => Object.entries(dp[d].desks).find(([k, v]) => v === id && k !== 'O3')?.[0];
  const fixes = sem => Object.fromEntries(['c1', 'c2', 'c3', 'c4'].map(id => { const b = new Set(sem.map(d => bureauDe(d, id)).filter(Boolean)); return [id, b.size === 1 ? [...b][0] : null]; }));
  const f = semaines.map(fixes);
  f.forEach((x, w) => assert.ok(Object.values(x).filter(Boolean).length >= 3, `semaine du ${semaines[w].k} : au moins 3 personnes gardent leur bureau`));
  const pool = dp['2026-12-01'].pool;
  let avance = 0;
  for (let w = 0; w + 1 < f.length; w++) for (const id of ['c1', 'c2', 'c3', 'c4']) if (f[w][id] && f[w + 1][id] && semaines[w].length === 5 && semaines[w + 1].length === 5) { assert.equal(pool[(pool.indexOf(f[w][id]) + 1) % pool.length], f[w + 1][id], `${semaines[w].k} : ${id} avance d'un cran`); avance++; }
  assert.ok(avance >= 2);
  const mobiles = new Set(f.flatMap(x => Object.entries(x).filter(([, b]) => !b).map(([id]) => id)));
  assert.ok(mobiles.size >= 3, `toujours les mêmes à changer de bureau : ${[...mobiles].join(', ')}`);
});
test('bureaux : rythme quotidien, le bureau change au fil des jours', () => {
  const dp = deskPlan('2026-10-05', '2026-10-09', 'jour');
  const occ = Object.values(dp).map(x => Object.entries(x.desks).find(([k, v]) => v === 'c1' && k !== 'O3')?.[0]).filter(Boolean);
  assert.ok(new Set(occ).size >= 2, 'le bureau change au fil de la semaine');
  let suite = 1; for (let i = 1; i < occ.length; i++) { suite = occ[i] === occ[i - 1] ? suite + 1 : 1; assert.ok(suite <= 2, 'jamais 3 jours de suite au même bureau'); }
});
test('bureaux : une absence libère le bureau, férié sans plan', () => {
  state.absences = { a: { collab: 'c2', du: '2026-11-16', au: '2026-11-20', portion: 'journee' } };
  for (const x of Object.values(deskPlan('2026-11-16', '2026-11-20'))) assert.ok(!Object.values(x.desks).includes('c2'));
  assert.ok(!('2026-11-11' in deskPlan('2026-11-09', '2026-11-13')), 'Armistice : pas de plan');
});
test('bureaux : fermés 01-02-03 d’abord, puis Ouvert 04, puis Ouverts 02 et 01', () => {
  let prochain = 5;
  const ajoute = n => { for (let k = 0; k < n; k++, prochain++) state.equipe['c' + prochain] = { nom: 'Collaborateur ' + prochain, couleur: prochain, actif: true, ordre: prochain }; };
  const autres = () => Object.keys(Object.values(deskPlan('2026-10-05', '2026-10-05'))[0].desks).filter(k => k !== 'O3').sort();
  assert.deepEqual(autres(), ['F1', 'F2', 'F3']);
  ajoute(1); assert.deepEqual(autres(), ['F1', 'F2', 'F3', 'O4']);
  ajoute(2); assert.deepEqual(autres(), ['F1', 'F2', 'F3', 'O1', 'O2', 'O4']);
  state.equipe = { c1: state.equipe.c1, c2: state.equipe.c2, c3: state.equipe.c3 };
  assert.ok(autres().every(k => ['F1', 'F2', 'F3'].includes(k)));
});
test('plan des bureaux : 10 bureaux, sens horaire de la rotation', () => {
  assert.equal(Object.keys(BUREAUX).length, 10);
  assert.deepEqual(ROT, ['O2', 'O1', 'F1', 'O4', 'F3', 'F2']);
  assert.equal(BUREAUX.O3.bo, true);
});
