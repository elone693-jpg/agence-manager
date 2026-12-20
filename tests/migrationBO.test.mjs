// Reprise des données de l'ancien outil « Rotation back office » (étape 3 de la fusion).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executerMoteur } from './fixtures/moteurAncien.mjs';
import { calculerRotation } from '../js/core/rotation.js';
import { planReprise, couvre, entreeDeReprise, comparer, ecrireReprise, repriseAnnulable, annulerReprise, repriseFaite, ancienOutilModifie } from '../js/core/migrationBO.js';
import { Store } from '../js/core/store.js';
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

// Store à horloge qui avance d'une milliseconde à chaque lecture : des écritures successives sont toujours ordonnées.
function storeAvecFiche() {
  let t = 1_000_000;
  const s = new Store(undefined, () => ++t);
  s.put('equipe', { id: 'x', prenom: 'Léa', nom: 'Martin', actif: true });
  s.put('absences', { id: 'm1', collab: 'x', du: '2026-12-01', au: '2026-12-01', type: 'conges', statut: 'validee' });
  s.patch('reglages', 'general', { backoffice: { actif: true, depot: 'moi/donnees', seuil: 2 } });
  return s;
}
const planDe = s => planReprise(scenario(1), { correspondance: { lea: 'x' }, collabsAM: s.list('equipe'), absencesAM: s.list('absences'), moi: null });
const OPTS = { quand: '2026-12-14T09:00', coupure: '2026-12-14', source: { depot: 'moi/donnees', sha: 'abc' } };
const sansT = l => l.map(({ _t, _tf, _tfT, ...r }) => r).sort((a, b) => a.id.localeCompare(b.id));

test('ecrireReprise : tout est écrit en une fois et marqué', () => {
  const s = storeAvecFiche(); let n = 0; s.onChange(() => n++);
  const plan = planDe(s);
  ecrireReprise(s, plan, OPTS);
  assert.equal(n, 1);
  assert.equal(s.get('equipe', 'x').bo.ordre, 1);
  assert.equal(s.get('equipe', 'x').origine, undefined);
  assert.equal(s.get('equipe', 'bo-bas').origine, 'bo-migration');
  const b = s.reglages().backoffice;
  assert.deepEqual(b.migration.fiches, ['x']);
  assert.equal(b.migreLe, '2026-12-14T09:00');
  assert.equal(b.coupure, '2026-12-14');
  assert.equal(b.debut, '2026-09-21');
  assert.equal(b.depot, 'moi/donnees');
  const reprises = s.list('absences').filter(a => a.id.startsWith('bo-'));
  assert.equal(reprises.length, 7);
  assert.ok(reprises.every(a => a.origine === 'bo-migration'));
  assert.ok(s.get('boAffectations', '2026-11-09').cells['2026-11-10']);
  assert.ok(s.get('boOrdres', '2027-01-04'));
});

test('ecrireReprise : une seconde reprise est refusée', () => {
  const s = storeAvecFiche(); const plan = planDe(s);
  ecrireReprise(s, plan, OPTS);
  const n = s.list('absences').length;
  assert.throws(() => ecrireReprise(s, plan, OPTS), /déjà faite/);
  assert.equal(s.list('absences').length, n);
});

test('annulerReprise : retour à l’état d’avant', () => {
  const s = storeAvecFiche();
  const avant = { equipe: sansT(s.list('equipe')), absences: sansT(s.list('absences')), bo: s.reglages().backoffice };
  ecrireReprise(s, planDe(s), OPTS);
  annulerReprise(s);
  assert.deepEqual(sansT(s.list('equipe')), avant.equipe);
  assert.deepEqual(sansT(s.list('absences')), avant.absences);
  assert.deepEqual(s.reglages().backoffice, avant.bo);
  for (const c of ['boTaches', 'boAffectations', 'boOrdres', 'boJournal']) assert.equal(s.list(c).length, 0, c);
});

test('repriseAnnulable : refusé après une modification', () => {
  const s = storeAvecFiche();
  assert.equal(repriseAnnulable(s).ok, false); // rien à annuler
  ecrireReprise(s, planDe(s), OPTS);
  assert.equal(repriseAnnulable(s).ok, true);
  s.patch('absences', 'bo-a1', { note: 'x' });
  const r = repriseAnnulable(s);
  assert.equal(r.ok, false);
  assert.match(r.raison, /modifiées/);
});

test('repriseAnnulable : une case cochée dans le journal bloque aussi', () => {
  const s = storeAvecFiche();
  ecrireReprise(s, planDe(s), OPTS);
  s.put('boJournal', { id: '2026-12-15', done: { t_mails: { at: '09:00' } } });
  assert.equal(repriseAnnulable(s).ok, false);
});

test('données d’exemple : une vraie reprise reste possible, et l’annulation remet l’exemple', () => {
  const s = storeAvecFiche();
  s.patch('reglages', 'general', { backoffice: { ...s.reglages().backoffice, migreLe: 'exemple' } });
  assert.equal(repriseFaite(s.reglages().backoffice), false);
  ecrireReprise(s, planDe(s), OPTS);
  assert.equal(repriseFaite(s.reglages().backoffice), true);
  annulerReprise(s);
  assert.equal(s.reglages().backoffice.migreLe, 'exemple');
  assert.equal(repriseFaite(s.reglages().backoffice), false);
});

test('ancienOutilModifie : vrai seulement après une reprise et si la copie lue a changé', () => {
  assert.equal(ancienOutilModifie({}, 'b'), false);
  const b = { migration: { t: 1 }, source: { sha: 'a' } };
  assert.equal(ancienOutilModifie(b, 'a'), false);
  assert.equal(ancienOutilModifie(b, 'b'), true);
  assert.equal(ancienOutilModifie(b, undefined), false);
});

test('repriseAnnulable : refusé si la section Back office d’une fiche existante a changé', () => {
  const s = storeAvecFiche();
  ecrireReprise(s, planDe(s), OPTS);
  s.patch('equipe', 'x', { bo: { ...s.get('equipe', 'x').bo, eviter: [0] } });
  assert.equal(repriseAnnulable(s).ok, false);
});

test('repriseAnnulable : refusé si un réglage repris a changé', () => {
  const s = storeAvecFiche();
  ecrireReprise(s, planDe(s), OPTS);
  s.patch('reglages', 'general', { backoffice: { ...s.reglages().backoffice, parJour: 2 } });
  assert.equal(repriseAnnulable(s).ok, false);
});
