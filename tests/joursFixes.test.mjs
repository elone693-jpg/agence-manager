// Jours fixes du back office : « tous les mercredis, c'est c1 », à partir d'une date.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dutyIds, fixeLe } from '../js/core/rotation.js';
import { poserJourFixe, joursFixesActuels } from '../js/core/boActions.js';
import { aReplanifier } from '../js/core/planificateur.js';
import { addDays, dow, isOuvre } from '../js/core/dates.js';
import { etatInitial, calculerEtat } from './etat-bo.mjs';

let state;
beforeEach(() => { state = etatInitial(); });
const D = '2026-10-07'; // un mercredi
const fixer = (...l) => { state.reglages.joursFixes = l.reduce((acc, [date, id]) => poserJourFixe(acc, date, id), state.reglages.joursFixes ?? []); };
const plan = (from = '2026-10-05', to = '2026-12-31') => calculerEtat(state, from, to);
const qui = (p, d) => dutyIds(p[d]).join('+');
const ouverts = p => Object.keys(p).filter(d => !p[d].ferie);

test('sans jour fixe, le plan ne change pas', () => {
  const avant = plan(); state.reglages.joursFixes = [];
  assert.deepEqual(plan(), avant);
});
test('tous les mercredis à partir de la date, et rien avant', () => {
  const avant = plan('2026-09-21');
  fixer([D, 'c1']);
  const p = plan('2026-09-21');
  for (const d of ouverts(p)) {
    if (d < D) assert.equal(qui(p, d), qui(avant, d), d);
    else if (dow(d) === 2) { assert.equal(qui(p, d), 'c1', d); assert.equal(p[d].fixe, 'c1'); }
  }
});
test('la personne au jour fixe n’a pas d’autre tour quand les autres sont là', () => {
  fixer([D, 'c1']);
  const p = plan(D);
  for (const d of ouverts(p)) if (dow(d) !== 2) assert.notEqual(qui(p, d), 'c1', d);
});
test('les autres jours se partagent à égalité entre les autres', () => {
  fixer([D, 'c1']);
  const p = plan(D), n = {};
  for (const d of ouverts(p)) for (const id of dutyIds(p[d])) n[id] = (n[id] ?? 0) + 1;
  assert.ok(Math.max(n.c2, n.c3, n.c4) - Math.min(n.c2, n.c3, n.c4) <= 2, JSON.stringify(n));
});
test('absente toute la journée ou une demi-journée : la rotation remplace, puis le jour fixe reprend', () => {
  fixer([D, 'c1']);
  state.absences = { a: { collab: 'c1', du: '2026-10-14', au: '2026-10-14', portion: 'journee' }, b: { collab: 'c1', du: '2026-10-21', au: '2026-10-21', portion: 'matin' } };
  const p = plan();
  for (const d of ['2026-10-14', '2026-10-21']) { assert.notEqual(qui(p, d), 'c1', d); assert.equal(dutyIds(p[d]).length, 1); assert.equal(p[d].fixe, 'c1'); }
  assert.equal(qui(p, '2026-10-28'), 'c1');
});
test('choix manuel et férié passent avant le jour fixe', () => {
  fixer([D, 'c1']);
  state.affectations = { '2026-10-12': { cells: { '2026-10-14': { ids: ['c3'], mode: 'echange' } } } };
  const p = plan();
  assert.equal(qui(p, '2026-10-14'), 'c3');
  assert.ok(p['2026-11-11'].ferie);
  assert.deepEqual(dutyIds(p['2026-11-11']), []);
  assert.equal(qui(p, '2026-11-18'), 'c1');
});
test('échange un jour fixe : le titulaire reprend le prochain tour du remplaçant', () => {
  fixer([D, 'c1']);
  state.affectations = { '2026-10-12': { cells: { '2026-10-14': { ids: ['c3'], mode: 'echange' } } } };
  const p = plan(), repris = ouverts(p).filter(d => d > '2026-10-14' && dow(d) !== 2 && qui(p, d) === 'c1');
  // Le 15, c3 sort de son tour : la règle « pas deux jours de suite » repousse son prochain tour au 16, pris par c1.
  assert.deepEqual(repris, ['2026-10-16'], 'rendu une fois, et une seule');
  assert.equal(p['2026-10-16'].subFor.c1, 'c3');
  assert.equal(qui(p, '2026-10-21'), 'c1', 'le jour fixe reprend la semaine suivante');
});
test('semaine entière fixée ; personne partie : retour à la rotation', () => {
  fixer(['2026-10-05', 'c1'], ['2026-10-06', 'c2'], [D, 'c3'], ['2026-10-08', 'c4'], ['2026-10-09', 'c2']);
  state.equipe.c4.fin = '2026-10-16';
  const p = plan();
  assert.deepEqual(['05', '06', '07', '08', '09'].map(j => qui(p, `2026-10-${j}`)), ['c1', 'c2', 'c3', 'c4', 'c2']);
  assert.equal(qui(p, '2026-10-12'), 'c1', 'deux lundis de suite : le choix explicite l’emporte');
  assert.ok(qui(p, '2026-10-22') && qui(p, '2026-10-22') !== 'c4');
});
test('jamais une personne absente, jamais un jour vide s’il reste quelqu’un', () => {
  fixer([D, 'c1'], ['2026-10-09', 'c2']);
  state.absences = { a: { collab: 'c3', du: '2026-10-12', au: '2026-10-30', portion: 'journee' }, b: { collab: 'c4', du: '2026-10-19', au: '2026-10-23', portion: 'journee' } };
  const p = plan();
  for (const d of ouverts(p)) { assert.equal(dutyIds(p[d]).length, 1, d); if (d >= '2026-10-12' && d <= '2026-10-30') assert.notEqual(qui(p, d), 'c3', d); }
});
test('deux personnes par jour : une fixe, la rotation complète', () => {
  state.reglages.parJour = 2; fixer([D, 'c1']);
  const p = plan();
  for (const d of ouverts(p)) if (dow(d) === 2) { assert.ok(dutyIds(p[d]).includes('c1'), d); assert.equal(dutyIds(p[d]).length, 2); }
});

test('200 équipes au hasard : passé intact, jour fixe tenu si présent, personne d’absent, aucun jour vide évitable', () => {
  let graine = 7; const alea = n => { graine = (graine * 1103515245 + 12345) % 2147483648; return Math.floor(graine / 65536) % n; };
  for (let k = 0; k < 200; k++) {
    state = etatInitial(); state.equipe.c5.actif = alea(2) === 1;
    for (let i = 0; i < 6; i++) { const du = addDays('2026-10-01', alea(80)); state.absences[`a${i}`] = { collab: `c${1 + alea(5)}`, du, au: addDays(du, alea(10)), portion: ['journee', 'journee', 'matin', 'apresmidi'][alea(4)] }; }
    const avant = plan();
    const regles = Array.from({ length: 1 + alea(4) }, () => { let d = addDays('2026-10-05', alea(60)); while (dow(d) > 4) d = addDays(d, 1); return [d, `c${1 + alea(4)}`]; }).sort((x, y) => x[0].localeCompare(y[0]));
    fixer(...regles);
    const p = plan(), present = (id, d) => state.equipe[id].actif && !Object.values(state.absences).some(a => a.collab === id && d >= a.du && d <= a.au);
    for (const d of ouverts(p)) {
      if (d < regles[0][0]) assert.deepEqual(dutyIds(p[d]), dutyIds(avant[d]), `${k} ${d}`);
      const f = fixeLe(state.reglages.joursFixes, d);
      if (f && present(f, d)) assert.equal(qui(p, d), f, `${k} ${d}`);
      if (['c1', 'c2', 'c3', 'c4', 'c5'].some(id => present(id, d))) { assert.equal(dutyIds(p[d]).length, 1, `${k} ${d}`); assert.ok(present(dutyIds(p[d])[0], d), `${k} ${d}`); }
    }
  }
});

test('poserJourFixe : remplace la suite, garde le passé, rend à la rotation, ne modifie pas l’entrée', () => {
  const l1 = poserJourFixe([], D, 'c1'), copie = structuredClone(l1);
  const l2 = poserJourFixe(l1, '2026-11-04', 'c2');
  assert.deepEqual(l1, copie);
  assert.equal(fixeLe(l2, '2026-10-28'), 'c1'); assert.equal(fixeLe(l2, '2026-11-04'), 'c2'); assert.equal(fixeLe(l2, '2026-11-05'), '');
  const l3 = poserJourFixe(l2, '2026-10-21', '');
  assert.equal(fixeLe(l3, '2026-10-14'), 'c1'); assert.equal(fixeLe(l3, '2026-11-04'), '', 'la suite est remplacée');
  assert.deepEqual(poserJourFixe([], D, ''), [], 'rien à rendre : rien d’écrit');
  assert.equal(poserJourFixe(l1, '2026-10-21', 'c1').length, 1, 'déjà fixé : pas de doublon');
  assert.equal(poserJourFixe(poserJourFixe([], '2026-11-04', 'c1'), D, 'c1')[0].depuis, D, 'avancer la date de début');
  assert.deepEqual(joursFixesActuels(l2, '2026-11-10'), { 0: '', 1: '', 2: 'c2', 3: '', 4: '' });
});

// Rendez-vous tombés un jour de back office.
const o = extra => ({ mois: '2026-12', estOuvre: isOuvre, depuis: '2026-12-01', absence: () => null, occupe: () => [], moments: () => 0, existant: () => null, eviterBO: true, ...extra });
const t = { id: 't1', collab: 'c1', activite: 'de', date: '2026-12-09', debut: '09:00', fin: '10:00' };
test('double écoute un jour de back office : autre date proposée, sans back office, dans le mois', () => {
  const service = (c, d) => (c === 'c1' && dow(d) === 2 ? 'journee' : null);
  const [r, ...reste] = aReplanifier([t], o({ service }));
  assert.equal(reste.length, 0); assert.equal(r.motif, 'bo'); assert.match(r.raison, /back office/);
  assert.equal(r.proposition.date.slice(0, 7), '2026-12'); assert.notEqual(dow(r.proposition.date), 2);
});
test('pas de proposition : date gardée, option coupée, créneau hors service, ou aucune meilleure date', () => {
  const service = (c, d) => (dow(d) === 2 ? 'journee' : null);
  assert.equal(aReplanifier([{ ...t, gardeBO: t.date }], o({ service })).length, 0);
  assert.equal(aReplanifier([{ ...t, gardeBO: '2026-12-02' }], o({ service })).length, 1, 'gardée pour une autre date');
  assert.equal(aReplanifier([t], o({ service, eviterBO: false })).length, 0);
  assert.equal(aReplanifier([t], o({ service: () => 'apresmidi' })).length, 0);
  assert.equal(aReplanifier([t], o({ service: () => 'journee' })).length, 0);
});
test('l’absence reste prioritaire sur le back office', () => {
  const [r] = aReplanifier([{ ...t, gardeBO: t.date }], o({ service: () => 'journee', absence: (c, d) => (d === t.date ? 'journee' : null) }));
  assert.equal(r.motif, 'absence');
});
