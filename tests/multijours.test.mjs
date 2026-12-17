// Tâches sur plusieurs jours ouvrés consécutifs, aux mêmes horaires chaque jour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joursTache, decalerOuvres, instances, conflits, enRetard } from '../js/core/agenda.js';
import { absencesDeTaches } from '../js/core/groupe.js';
import { planDeplacement, planEchange } from '../js/core/glisser.js';
import { buildIcs } from '../js/core/ics.js';

// 12/01/2027 : mardi ; 15/01 : vendredi ; 18/01 : lundi.
const deuxJours = { id: 't', titre: 'Formation', date: '2027-01-12', au: '2027-01-13', debut: '09:00', fin: '17:00', collabs: ['marc', 'lea'], statut: 'afaire' };

test('joursTache : jours ouvrés de date à au, week-end sauté, 5 au plus', () => {
  assert.deepEqual(joursTache(deuxJours), ['2027-01-12', '2027-01-13']);
  assert.deepEqual(joursTache({ date: '2027-01-15', au: '2027-01-18' }), ['2027-01-15', '2027-01-18']);
  assert.equal(joursTache({ date: '2027-01-11', au: '2027-01-29' }).length, 5);
  assert.deepEqual(joursTache({ date: '2027-01-12' }), ['2027-01-12']);
  assert.deepEqual(joursTache({ date: '2027-01-12', au: '2027-01-10' }), ['2027-01-12']);
  assert.deepEqual(joursTache({ date: '2027-01-12', au: '2027-01-13', rec: { freq: 'hebdo' } }), ['2027-01-12']);
  assert.deepEqual(joursTache({ date: '' }), []);
});

test('decalerOuvres : saute le week-end dans les deux sens', () => {
  assert.equal(decalerOuvres('2027-01-18', -1), '2027-01-15');
  assert.equal(decalerOuvres('2027-01-15', 1), '2027-01-18');
  assert.equal(decalerOuvres('2027-01-12', 0), '2027-01-12');
});

test('instances : un bloc par jour, clés distinctes, numéro du jour', () => {
  const is = instances([deuxJours], '2027-01-11', '2027-01-17');
  assert.deepEqual(is.map(i => [i.key, i.date, i.debut, i.jour, i.jours]), [['t', '2027-01-12', '09:00', 1, 2], ['t#2027-01-13', '2027-01-13', '09:00', 2, 2]]);
  assert.equal(instances([deuxJours], '2027-01-13', '2027-01-13').length, 1);
});

test('conflits : jamais avec ses propres autres jours', () => {
  const is = instances([deuxJours], '2027-01-11', '2027-01-17');
  assert.deepEqual(conflits({ ...deuxJours, key: is[1].key, date: '2027-01-13' }, is, []), []);
});

test('enRetard : le premier jour n’est pas en retard tant que le dernier n’est pas passé', () => {
  assert.equal(enRetard([deuxJours], '2027-01-13').length, 0);
  assert.equal(enRetard([deuxJours], '2027-01-14').length, 2);
});

test('formation sur deux jours : une absence par participant et par jour', () => {
  const abs = absencesDeTaches([{ ...deuxJours, retireBO: true }]);
  assert.deepEqual(abs.map(a => [a.id, a.du, a.portionDebut, a.heures]), [
    ['tache:t:marc:2027-01-12', '2027-01-12', 'journee', 8], ['tache:t:lea:2027-01-12', '2027-01-12', 'journee', 8],
    ['tache:t:marc:2027-01-13', '2027-01-13', 'journee', 8], ['tache:t:lea:2027-01-13', '2027-01-13', 'journee', 8]]);
});

test('glisser le bloc du 2e jour : la tâche commence un jour ouvré avant la cible', () => {
  const t = { ...deuxJours, date: '2027-01-15', au: '2027-01-18' };
  const carte = new Map([['t', { ...t }]]);
  assert.deepEqual(planDeplacement(carte, { id: 't', date: '2027-01-18' }, { date: '2027-01-19', debut: '09:00' }).patchs.t,
    { date: '2027-01-18', au: '2027-01-19', debut: '09:00', fin: '17:00' });
  const c2 = new Map([['t', { ...t }]]);
  assert.deepEqual(planDeplacement(c2, { id: 't', date: '2027-01-18' }, { date: '2027-01-25', debut: '09:00' }).patchs.t,
    { date: '2027-01-22', au: '2027-01-25', debut: '09:00', fin: '17:00' });
  // Bloc posé à sa propre place : rien.
  assert.equal(planDeplacement(new Map([['t', { ...t }]]), { id: 't', date: '2027-01-18' }, { date: '2027-01-18', debut: '09:00' }), null);
});

test('échange : la tâche sur deux jours prend la place de l’autre par le jour saisi', () => {
  const autre = { id: 'b', titre: 'Point', date: '2027-01-14', debut: '14:00', fin: '15:00', statut: 'afaire' };
  const carte = new Map([['t', { ...deuxJours }], ['b', { ...autre }]]);
  const p = planEchange(carte, { id: 't', date: '2027-01-13', debut: '09:00' }, { id: 'b', date: '2027-01-14', debut: '14:00' });
  assert.deepEqual(p.patchs.t, { date: '2027-01-13', au: '2027-01-14', debut: '14:00', fin: '22:00' });
  assert.deepEqual(p.patchs.b, { date: '2027-01-13', debut: '09:00', fin: '10:00' });
});

test('export .ics : un événement par jour, UID distincts', () => {
  const ics = buildIcs({ insts: instances([deuxJours], '2027-01-11', '2027-01-17'), equipe: [], categorie: () => ({ nom: 'Formation' }), fuseau: 'Europe/Paris' });
  const uids = ics.match(/^UID:.*$/gm);
  assert.equal(uids.length, 2);
  assert.notEqual(uids[0], uids[1]);
});
