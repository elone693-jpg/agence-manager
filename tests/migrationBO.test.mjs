// Reprise des données de l'ancien outil « Rotation back office » (étape 3 de la fusion).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executerMoteur } from '../js/bo/moteur.js';
import { calculerRotation } from '../js/core/rotation.js';
import { planReprise, couvre, entreeDeReprise, comparer } from '../js/core/migrationBO.js';
import { scenario } from './fixtures/scenarioBO.mjs';

const ANCIEN = readFileSync('tests/fixtures/rotation-back-office.html', 'utf8');
const vers = id => `bo-${id}`;

test('planReprise : doublon si AgenceManager couvre tout, chevauchement sinon', () => {
  const absencesAM = [
    { id: 'm1', collab: 'bo-car', du: '2026-10-12', au: '2026-10-16', type: 'conges', statut: 'validee' },
    { id: 'm2', collab: 'bo-bas', du: '2026-12-07', au: '2026-12-08', type: 'formation', statut: 'validee' },
    { id: 'm3', collab: 'bo-car', du: '2027-02-01', au: '', sansFin: true, type: 'maladie', statut: 'demandee' },
  ];
  const p = planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM, moi: null, aujourdhui: '2026-12-14' });
  assert.equal(p.absences.find(a => a.id === 'bo-a1').doublon, 'm1');
  assert.deepEqual(p.rapport.doublons, [{ bo: 'bo-a1', am: 'm1' }]);
  // Chevauchement : même personne, un jour commun, sans couverture complète (une demande en cours est listée aussi).
  assert.deepEqual(p.rapport.chevauchements, [{ bo: 'bo-a6', am: 'm3' }, { bo: 'bo-a7', am: 'm2' }]);
  assert.equal(p.absences.find(a => a.id === 'bo-a6').doublon, undefined);
});

test('planReprise : deux membres vers la même fiche = conflit ; fiche du manager signalée', () => {
  const collabsAM = [{ id: 'x', prenom: 'X' }, { id: 'moi', prenom: 'Moi' }];
  const p = planReprise(scenario(1), { correspondance: { lea: 'x', bas: 'x', car: 'moi', dav: '' }, collabsAM, absencesAM: [], moi: 'moi', aujourdhui: '2026-12-14' });
  assert.deepEqual(p.rapport.conflits, [{ amId: 'x', boIds: ['lea', 'bas'] }]);
  assert.deepEqual(p.rapport.moi, ['car']);
  assert.ok(p.rapport.crees.includes('bo-dav'));
  assert.deepEqual(p.rapport.associes.map(a => a.boId).sort(), ['bas', 'car', 'lea']);
});

test('conformité : passé identique malgré une absence AgenceManager passée ; écart futur expliqué', () => {
  const from = '2026-09-21', to = '2027-06-30', aujourdhui = '2026-12-14';
  const absencesAM = [
    { id: 'p1', collab: 'bo-lea', du: '2026-09-21', au: '2026-09-21', type: 'formation', statut: 'validee' },
    { id: 'f1', collab: 'bo-car', du: '2027-01-11', au: '2027-01-15', type: 'conges', statut: 'validee' },
  ];
  const pl = planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM, moi: null, aujourdhui });
  const ancien = executerMoteur(ANCIEN, scenario(1), { today: aujourdhui, from, to });
  const nouveau = calculerRotation({ from, to, ...entreeDeReprise(pl, { collabsAM: [], absencesAM, moi: null, coupure: aujourdhui }) });
  const r = comparer(ancien, nouveau, { vers, aujourdhui });
  assert.equal(r.diffs.filter(d => d.passe).length, 0);
  assert.ok(r.diffs.length > 0);
  assert.equal(r.diffs[0].cause, 'Absence saisie dans AgenceManager');
  assert.ok(r.diffs[0].date >= '2027-01-11');
  assert.equal(r.identiques + r.diffs.length, Object.keys(ancien).length);
});

test('conformité : la même absence passée, sans coupure, change le passé (la règle sert)', () => {
  const from = '2026-09-21', to = '2026-10-30';
  const absencesAM = [{ id: 'p1', collab: 'bo-lea', du: '2026-09-21', au: '2026-09-21', type: 'formation', statut: 'validee' }];
  const pl = planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM, moi: null, aujourdhui: '2026-12-14' });
  const ancien = executerMoteur(ANCIEN, scenario(1), { today: '2026-12-14', from, to });
  const nouveau = calculerRotation({ from, to, ...entreeDeReprise(pl, { collabsAM: [], absencesAM, moi: null, coupure: '' }) });
  const r = comparer(ancien, nouveau, { vers, aujourdhui: '2026-12-14' });
  assert.equal(r.diffs[0].date, '2026-09-21');
  assert.equal(r.diffs[0].passe, true);
});

test('conformité : sans absence AgenceManager, aucun écart', () => {
  const from = '2026-09-21', to = '2027-06-30', aujourdhui = '2026-12-14';
  const pl = planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM: [], moi: null, aujourdhui });
  const ancien = executerMoteur(ANCIEN, scenario(1), { today: aujourdhui, from, to });
  const nouveau = calculerRotation({ from, to, ...entreeDeReprise(pl, { collabsAM: [], absencesAM: [], moi: null, coupure: aujourdhui }) });
  const r = comparer(ancien, nouveau, { vers, aujourdhui });
  assert.deepEqual(r.diffs, []);
  assert.equal(r.identiques, Object.keys(ancien).length);
});

test('couvre : sans fin couvert par sans fin, pas par une absence bornée', () => {
  const bo = { collab: 'a', du: '2027-02-01', au: '', sansFin: true, type: 'conges', portionDebut: 'journee', portionFin: 'journee', statut: 'validee' };
  const amSansFin = { collab: 'a', du: '2027-01-01', au: '', sansFin: true, type: 'conges', statut: 'validee' };
  const amBornee = { collab: 'a', du: '2027-01-01', au: '2027-03-01', type: 'conges', statut: 'validee' };
  assert.equal(couvre(amSansFin, bo), true);
  assert.equal(couvre(amBornee, bo), false);
  assert.equal(couvre({ ...amSansFin, type: 'teletravail' }, bo), false);
  assert.equal(couvre({ ...amSansFin, collab: 'b' }, bo), false);
});

test('couvre : une demi-journée couvre seulement le même créneau', () => {
  const bo = { collab: 'a', du: '2026-12-16', au: '2026-12-16', type: 'rtt', portionDebut: 'matin', portionFin: 'matin', statut: 'validee' };
  assert.equal(couvre({ collab: 'a', du: '2026-12-16', au: '2026-12-16', type: 'rtt', portionDebut: 'matin', portionFin: 'matin', statut: 'validee' }, bo), true);
  assert.equal(couvre({ collab: 'a', du: '2026-12-16', au: '2026-12-16', type: 'rtt', portionDebut: 'apresmidi', portionFin: 'apresmidi', statut: 'validee' }, bo), false);
  assert.equal(couvre({ collab: 'a', du: '2026-12-15', au: '2026-12-17', type: 'conges', statut: 'validee' }, bo), true);
});
