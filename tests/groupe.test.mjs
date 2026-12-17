// Tâches groupées : absences « Formation » calculées depuis la tâche, suivi par personne.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portionDePlage, absencesDeTaches, faitPour, statutGroupe } from '../js/core/groupe.js';
import { echeancier } from '../js/core/obligations.js';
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
  assert.deepEqual(abs[0], { id: 'tache:t1:marc', collab: 'marc', du: '2027-01-12', au: '2027-01-12', portionDebut: 'matin', portionFin: 'matin',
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
  assert.equal(a.heures, undefined);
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
