// Conversion des données de l'ancien outil « Rotation back office » vers AgenceManager.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertirBO } from '../js/core/conversionBO.js';
import { entreeRotation, calculerRotation, dutyIds, portionService } from '../js/core/rotation.js';

const payload = data => ({ app: 'rotation-back-office', data: { equipe: {}, taches: {}, absences: {}, affectations: {}, ordres: {}, reglages: {}, journal: {}, ...data } });
const membre = (nom, ordre, extra = {}) => ({ nom, actif: true, debut: '', fin: '', ordre, couleur: ordre, ...extra });

test('équipe : correspondance utilisée, membre inconnu créé', () => {
  const r = convertirBO(payload({ equipe: { b1: membre('Léa', 1), b2: membre('Bastien', 2) } }), {
    correspondance: { b1: 'am-lea' }, collabsAM: [{ id: 'am-lea', prenom: 'Léa', nom: 'Martin', actif: true, couleur: '#123456' }],
  });
  const lea = r.collabs.find(c => c.id === 'am-lea');
  assert.equal(lea.nom, 'Martin', 'la fiche AgenceManager est gardée');
  assert.equal(lea.bo.ordre, 1);
  assert.equal(lea.bo.rotation, true);
  const bastien = r.collabs.find(c => c.id === 'bo-b2');
  assert.equal(bastien.prenom, 'Bastien');
  assert.equal(bastien.origine, 'bo-migration');
  assert.deepEqual(r.rapport.sansCorrespondance, ['b2']);
  assert.deepEqual(r.rapport.crees, ['bo-b2']);
});

test('ordre départagé par le nom, comme l’ancien outil', () => {
  const r = convertirBO(payload({ equipe: { z: membre('Zoé', 2), a: membre('Ali', 2), p: membre('Paul', 1) } }), {});
  const ordre = id => r.collabs.find(c => c.id === id).bo.ordre;
  assert.deepEqual([ordre('bo-p'), ordre('bo-a'), ordre('bo-z')], [1, 2, 3]);
});

test('membre sans ordre : en fin de file, comme l’ancien outil (ordre 99)', () => {
  const r = convertirBO(payload({ equipe: { x: { nom: 'Xavier', actif: true }, p: membre('Paul', 1) } }), {});
  assert.equal(r.collabs.find(c => c.id === 'bo-x').bo.ordre, 2);
});

test('absences : type, portion, répétition, sans fin', () => {
  const r = convertirBO(payload({
    equipe: { b1: membre('Léa', 1) },
    absences: {
      a1: { collab: 'b1', du: '2026-10-05', au: '2026-10-05', type: 'conge', portion: 'matin', note: 'dentiste' },
      a2: { collab: 'b1', du: '2026-11-02', au: '', type: 'maladie', portion: 'journee' },
      a3: { collab: 'b1', du: '2026-10-07', au: '', type: 'tempspartiel', portion: 'apresmidi', rec: { freq: 'hebdo', jours: [2], tous: 1 } },
      a4: { collab: 'b1', du: '2026-12-07', au: '2026-12-11', type: 'formation', portion: 'matin' },
    },
  }), {});
  const a = id => r.absences.find(x => x.id === `bo-${id}`);
  assert.deepEqual({ ...a('a1') }, { id: 'bo-a1', collab: 'bo-b1', du: '2026-10-05', au: '2026-10-05', type: 'conges', portionDebut: 'matin', portionFin: 'matin', statut: 'validee', note: 'dentiste', origine: 'bo-migration' });
  assert.equal(a('a2').sansFin, true);
  assert.equal(a('a2').au, '');
  assert.deepEqual(a('a3').rec, { freq: 'hebdo', jours: [2], tous: 1 });
  assert.equal(a('a3').portionDebut, 'apresmidi');
  // matin du 7 au 11 = chaque matin dans l'ancien outil
  assert.deepEqual(a('a4').rec, { freq: 'hebdo', jours: [0, 1, 2, 3, 4], tous: 1 });
  assert.equal(a('a4').portionDebut, 'matin');
});

test('identifiants traduits : échange, ordre de passage, doublure', () => {
  const r = convertirBO(payload({
    equipe: { b1: membre('Léa', 1), b2: membre('Bastien', 2, { doublure: { tuteur: 'b1', jusqu: '2026-10-09' } }) },
    affectations: { '2026-10-05': { cells: { '2026-10-05': { ids: ['b2'], mode: 'echange' }, '2026-10-06': ['b1'] } } },
    ordres: { '2026-10-07': { depuis: '2026-10-07', ordre: ['b2', 'b1'] } },
  }), { correspondance: { b1: 'am-lea' }, collabsAM: [{ id: 'am-lea', prenom: 'Léa', nom: 'M', actif: true }] });
  assert.deepEqual(r.boAffectations['2026-10-05'].cells['2026-10-05'], { ids: ['bo-b2'], mode: 'echange' });
  assert.deepEqual(r.boAffectations['2026-10-05'].cells['2026-10-06'], ['am-lea']);
  assert.deepEqual(r.boOrdres['2026-10-07'], { depuis: '2026-10-07', ordre: ['bo-b2', 'am-lea'] });
  assert.equal(r.collabs.find(c => c.id === 'bo-b2').bo.doublure.tuteur, 'am-lea');
});

test('journal repris sans le compte qui a coché, réglages et tâches repris', () => {
  const r = convertirBO(payload({
    journal: { '2026-10-05': { done: { t_mails: { at: '09:12', by: 'u123' } }, vol: { t_appels: 14 }, cpt: { md: 30, mf: 4 }, note: 'calme' } },
    reglages: { general: { debut: '2026-09-21', feries: true, parJour: 1, seuil: 3, bureauxRythme: 'jour' } },
    taches: { t_mails: { nom: 'Traitement des mails', creneau: 'matin', ordre: 1 } },
  }), {});
  assert.deepEqual(r.boJournal['2026-10-05'], { done: { t_mails: { at: '09:12' } }, vol: { t_appels: 14 }, cpt: { md: 30, mf: 4 }, note: 'calme' });
  assert.equal(r.reglagesBO.seuil, 3);
  assert.equal(r.reglagesBO.bureauxRythme, 'jour');
  assert.equal(r.reglagesBO.debut, '2026-09-21');
  assert.equal(r.boTaches.t_mails.nom, 'Traitement des mails');
});

test('entreeRotation : le manager est exclu, l’absence refusée et le télétravail ne comptent pas', () => {
  const collabs = [
    { id: 'moi', prenom: 'Manager', actif: true, bo: { rotation: true, ordre: 0 } },
    { id: 'a', prenom: 'Ana', actif: true, bo: { rotation: true, ordre: 1 } },
    { id: 'b', prenom: 'Ben', actif: true, bo: { rotation: true, ordre: 2 } },
    { id: 'c', prenom: 'Cléo', actif: true }, // hors back office
  ];
  const absences = [
    { collab: 'a', du: '2026-10-05', au: '2026-10-05', type: 'conges', statut: 'refusee' },
    { collab: 'b', du: '2026-10-06', au: '2026-10-06', type: 'teletravail', statut: 'validee' },
  ];
  const e = entreeRotation({ collabs, absences, boAffectations: {}, boOrdres: {}, boCalendrier: {}, reglagesBO: { debut: '2026-10-05' }, moi: 'moi' });
  assert.deepEqual(e.equipe.map(x => x.id), ['a', 'b']);
  assert.equal(e.absenceDe('a', '2026-10-05', 'matin'), null);
  assert.equal(e.absenceDe('b', '2026-10-06', 'apresmidi'), null);
  const p = calculerRotation({ from: '2026-10-05', to: '2026-10-06', ...e });
  assert.deepEqual([dutyIds(p['2026-10-05']), dutyIds(p['2026-10-06'])], [['a'], ['b']]);
});

test('entreeRotation : sortie de rotation et jour fermé par la direction', () => {
  const collabs = [{ id: 'a', prenom: 'Ana', actif: true, bo: { rotation: false, ordre: 1 } }, { id: 'b', prenom: 'Ben', actif: false, bo: { rotation: true, ordre: 2 } }];
  const e = entreeRotation({ collabs, absences: [], boCalendrier: { '2026-10-07': { etat: 'ferme' } }, reglagesBO: {}, moi: null });
  assert.deepEqual(e.equipe.map(x => x.actif), [false, false]);
  assert.equal(e.ferie('2026-10-07'), 'Fermé');
  assert.equal(e.ferie('2026-11-11'), 'Armistice');
});

test('entreeRotation : seul un congé validé retire du tour, pas un congé demandé', () => {
  const collabs = [
    { id: 'a', prenom: 'Ana', actif: true, bo: { rotation: true, ordre: 1 } },
    { id: 'b', prenom: 'Ben', actif: true, bo: { rotation: true, ordre: 2 } },
  ];
  const absences = [
    { collab: 'a', du: '2026-10-05', au: '2026-10-05', type: 'conges', statut: 'demandee' },
    { collab: 'b', du: '2026-10-06', au: '2026-10-06', type: 'conges', statut: 'validee' },
  ];
  const e = entreeRotation({ collabs, absences, reglagesBO: { debut: '2026-10-05' }, moi: null });
  assert.equal(e.absenceDe('a', '2026-10-05', 'matin'), null);
  assert.notEqual(e.absenceDe('b', '2026-10-06', 'matin'), null);
  const p = calculerRotation({ from: '2026-10-05', to: '2026-10-06', ...e });
  assert.deepEqual(dutyIds(p['2026-10-05']), ['a']);
});

test('entreeRotation : avant la coupure, seules les absences du back office comptent ; après, les doublons ne comptent plus', () => {
  const collabs = [{ id: 'a', prenom: 'Ana', actif: true, bo: { rotation: true, ordre: 1 } }];
  const absences = [
    { id: 'am1', collab: 'a', du: '2026-10-05', au: '2026-10-05', type: 'formation', statut: 'validee' },
    { id: 'am2', collab: 'a', du: '2026-12-21', au: '2026-12-21', type: 'conges', statut: 'validee' },
    { id: 'bo-x', collab: 'a', du: '2026-10-06', au: '2026-10-06', type: 'conges', statut: 'validee', origine: 'bo-migration' },
    { id: 'bo-y', collab: 'a', du: '2026-12-22', au: '2026-12-22', type: 'conges', statut: 'validee', origine: 'bo-migration', doublon: 'am3' },
  ];
  const e = entreeRotation({ collabs, absences, reglagesBO: {}, coupure: '2026-12-14' });
  assert.equal(e.absenceDe('a', '2026-10-05', 'matin'), null);
  assert.notEqual(e.absenceDe('a', '2026-10-06', 'matin'), null);
  assert.notEqual(e.absenceDe('a', '2026-12-21', 'matin'), null);
  assert.equal(e.absenceDe('a', '2026-12-22', 'matin'), null);
});

test('portionService : journée, matin, après-midi, absent, férié', () => {
  assert.equal(portionService({ ferie: '', matin: ['a'], apresmidi: ['a'] }, 'a'), 'journee');
  assert.equal(portionService({ ferie: '', matin: ['a'], apresmidi: ['b'] }, 'a'), 'matin');
  assert.equal(portionService({ ferie: '', matin: ['b'], apresmidi: ['a'] }, 'a'), 'apresmidi');
  assert.equal(portionService({ ferie: '', matin: ['b'], apresmidi: ['b'] }, 'a'), null);
  assert.equal(portionService({ ferie: 'Noël', matin: ['a'], apresmidi: ['a'] }, 'a'), null);
  assert.equal(portionService(undefined, 'a'), null);
});
