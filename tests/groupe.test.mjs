// Tâches groupées : absences « Formation » calculées depuis la tâche, suivi par personne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portionDePlage, absencesDeTaches, faitPour, statutGroupe, suiviInitial, basculeGroupe, absencesSaisie } from '../js/core/groupe.js';
import { buildIcs } from '../js/core/ics.js';
import { echeancier } from '../js/core/obligations.js';
import { analyserSaisieMasse } from '../js/core/saisieAbsences.js';
import { heuresFormation } from '../js/core/equipe.js';

const formation = { id: 't1', titre: 'Formation Excel', date: '2027-01-12', debut: '09:00', fin: '12:00', collabs: ['marc', 'lea'], retireBO: true, statut: 'afaire' };

test('portionDePlage : seuil de 13 h', () => {
  assert.equal(portionDePlage('', ''), 'journee');
  assert.equal(portionDePlage('09:00', '12:00'), 'matin');
  assert.equal(portionDePlage('09:00', '13:00'), 'matin');
  assert.equal(portionDePlage('13:00', '17:00'), 'apresmidi');
  assert.equal(portionDePlage('10:00', '15:00'), 'journee');
});

test('absencesDeTaches : une absence Formation par participant, liée à la tâche', () => {
  const abs = absencesDeTaches([formation]);
  assert.equal(abs.length, 2);
  assert.deepEqual(abs[0], { id: 'tache:t1:marc:2027-01-12', collab: 'marc', du: '2027-01-12', au: '2027-01-12', portionDebut: 'matin', portionFin: 'matin',
    type: 'formation', statut: 'validee', source: 'tache', tache: 't1', note: 'Formation Excel', heures: 3 });
  assert.equal(abs[1].collab, 'lea');
});

test('absencesDeTaches : rien sans retireBO, répétée, sans date, annulée ou sans participant', () => {
  for (const t of [{ retireBO: false }, { rec: { freq: 'hebdo' } }, { date: '' }, { statut: 'annule' }, { collabs: [] }]) {
    assert.deepEqual(absencesDeTaches([{ ...formation, ...t }]), [], JSON.stringify(t));
  }
});

test('absencesDeTaches : suit la date et les participants courants, sans horaire = journée sans heures', () => {
  const [a] = absencesDeTaches([{ ...formation, date: '2027-01-13', debut: '', fin: '', collabs: ['lea'] }]);
  assert.equal(a.du, '2027-01-13');
  assert.equal(a.collab, 'lea');
  assert.equal(a.portionDebut, 'journee');
  // Journée sans horaire (ex. glissée sur la ligne « Journée ») : 7 h de formation, pas 0 (mineur n°7).
  assert.equal(a.heures, 7);
});

test('heures de formation DDA : la formation groupée compte pour chacun', () => {
  const abs = absencesDeTaches([formation]);
  assert.equal(heuresFormation(abs, 'marc', 2027), 3);
  assert.equal(heuresFormation(abs, 'lea', 2027), 3);
});

test('faitPour : faitPar prime sur le statut', () => {
  assert.equal(faitPour({ ...formation, statut: 'fait', faitPar: ['marc'] }, 'lea'), false);
  assert.equal(faitPour({ ...formation, faitPar: ['marc'] }, 'marc'), true);
  assert.equal(faitPour({ ...formation, statut: 'fait' }, 'lea'), true);
  assert.equal(faitPour({ ...formation, faitPar: [] }, 'lea'), false);
});

test('statutGroupe : tous cochés, statut forcé, partiel, participants retirés', () => {
  const collabs = ['marc', 'lea'];
  assert.deepEqual(statutGroupe({ statut: 'afaire', ancien: 'afaire', faitPar: ['marc', 'lea'], collabs }), { statut: 'fait', faitPar: ['marc', 'lea'] });
  assert.deepEqual(statutGroupe({ statut: 'fait', ancien: 'afaire', faitPar: [], collabs }), { statut: 'fait', faitPar: ['marc', 'lea'] });
  assert.deepEqual(statutGroupe({ statut: 'fait', ancien: 'fait', faitPar: ['marc'], collabs }), { statut: 'encours', faitPar: ['marc'] });
  assert.deepEqual(statutGroupe({ statut: 'afaire', ancien: 'afaire', faitPar: ['marc'], collabs }), { statut: 'afaire', faitPar: ['marc'] });
  assert.deepEqual(statutGroupe({ statut: 'afaire', ancien: 'afaire', faitPar: ['marc', 'paul'], collabs }), { statut: 'afaire', faitPar: ['marc'] });
});

test('obligations : une tâche groupée ne compte faite que pour les cochés', () => {
  const ob = [{ id: 'coaching', titre: 'Coaching', actif: true, parCollab: true, periodeMois: 1, alerteJours: 7 }];
  const equipe = [{ id: 'marc', prenom: 'Marc' }, { id: 'lea', prenom: 'Léa' }];
  const taches = [{ ...formation, oblig: 'coaching', date: '2027-01-12', statut: 'encours', faitPar: ['marc'], faitLe: '2027-01-12' }];
  const rows = echeancier({ obligations: ob, taches, equipe, today: '2027-01-14' });
  const by = id => rows.find(r => r.collab.id === id);
  assert.equal(by('marc').derniere, '2027-01-12');
  assert.equal(by('lea').derniere, null);
});

test('suiviInitial : une tâche déjà terminée sans suivi compte faite pour tous (revue n°1)', () => {
  assert.deepEqual(suiviInitial({ statut: 'fait', collabs: ['marc', 'lea'] }), ['marc', 'lea']);
  assert.deepEqual(suiviInitial({ statut: 'afaire', collabs: ['marc', 'lea'] }), []);
  assert.deepEqual(suiviInitial({ statut: 'fait', collabs: ['marc', 'lea'], faitPar: ['marc'] }), ['marc']);
  // Enregistrée sans toucher aux cases : reste terminée.
  assert.deepEqual(statutGroupe({ statut: 'fait', ancien: 'fait', faitPar: suiviInitial({ statut: 'fait', collabs: ['marc', 'lea'] }), collabs: ['marc', 'lea'] }),
    { statut: 'fait', faitPar: ['marc', 'lea'] });
});

test('statutGroupe : rouvrir ou annuler une tâche terminée (revue n°4)', () => {
  const collabs = ['marc', 'lea'];
  assert.deepEqual(statutGroupe({ statut: 'afaire', ancien: 'fait', faitPar: collabs, collabs }), { statut: 'afaire', faitPar: [] });
  assert.deepEqual(statutGroupe({ statut: 'annule', ancien: 'fait', faitPar: collabs, collabs }), { statut: 'annule', faitPar: [] });
  assert.deepEqual(statutGroupe({ statut: 'annule', ancien: 'afaire', faitPar: ['marc'], collabs }), { statut: 'annule', faitPar: ['marc'] });
});

test('basculeGroupe : la case rapide met aussi le suivi par personne à jour (revue n°2)', () => {
  const t = { statut: 'encours', collabs: ['marc', 'lea'], faitPar: ['marc'] };
  const p = basculeGroupe(t, '2027-01-12');
  assert.deepEqual(p, { statut: 'fait', faitLe: '2027-01-12', faitPar: ['marc', 'lea'] });
  assert.equal(faitPour({ ...t, ...p }, 'lea'), true);
  const q = basculeGroupe({ ...t, ...p }, '2027-01-13');
  assert.deepEqual(q, { statut: 'afaire', faitLe: undefined, faitPar: [] });
  assert.equal(faitPour({ ...t, ...q }, 'marc'), false);
  // Tâche sans suivi : comme avant, pas de faitPar ajouté.
  assert.deepEqual(basculeGroupe({ statut: 'afaire', collabs: ['marc'] }, '2027-01-12'), { statut: 'fait', faitLe: '2027-01-12' });
});

test('export .ics : pas d’absence en double pour une formation groupée (revue n°3)', () => {
  const ics = buildIcs({ insts: [], absences: absencesDeTaches([formation]), equipe: [{ id: 'marc', prenom: 'Marc', nom: 'D' }, { id: 'lea', prenom: 'Léa', nom: 'P' }], categorie: () => ({}), fuseau: 'Europe/Paris' });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 0);
});

test('obligations : une tâche à venir déjà cochée pour Marc ne le laisse pas « Planifié » (mineur n°5)', () => {
  const ob = [{ id: 'coaching', titre: 'Coaching', actif: true, parCollab: true, periodeMois: 1, alerteJours: 7 }];
  const equipe = [{ id: 'marc', prenom: 'Marc' }, { id: 'lea', prenom: 'Léa' }];
  const taches = [{ ...formation, oblig: 'coaching', date: '2027-01-12', statut: 'encours', faitPar: ['marc'], faitLe: '2027-01-12' }];
  const rows = echeancier({ obligations: ob, taches, equipe, today: '2027-01-12' });
  assert.equal(rows.find(r => r.collab.id === 'marc').etat, 'ajour');
  assert.equal(rows.find(r => r.collab.id === 'lea').etat, 'planifie');
});

test('saisie en masse : une formation groupée déjà posée est signalée en doublon (mineur n°6)', () => {
  const equipe = [{ id: 'marc', prenom: 'Marc', nom: 'D', actif: true }];
  const lignes = analyserSaisieMasse('Marc 12/01/2027 formation matin', { equipe, absences: absencesSaisie([], [formation]), aujourdhui: '2027-01-02' });
  assert.equal(lignes[0].dup, true, JSON.stringify(lignes[0]));
});
