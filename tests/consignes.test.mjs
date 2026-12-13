import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validerRegles, decrireRegle, construirePrompt } from '../js/core/consignes.js';

const collabs = [{ id: 'c1', prenom: 'Léa', nom: 'Bernard' }, { id: 'c2', prenom: 'Marc', nom: 'Durand' }];

test('validation : règles correctes gardées, le reste rejeté avec la raison', () => {
  const { regles, rejets } = validerRegles({ regles: [
    { type: 'interdire', activite: 'de', joursSemaine: [4] },
    { type: 'preferer', collab: 'c1', joursSemaine: [3, 4] },
    { type: 'horaire', activite: 'em', apres: '14:00', avant: '17:00' },
    { type: 'exclure', collab: 'c2' },
    { type: 'interdire', du: '2026-12-21', au: '2026-12-24' },
    { type: 'interdire', collab: 'inconnu', joursSemaine: [0] },
    { type: 'interdire' },
    { type: 'horaire', apres: '25:00' },
    { type: 'teleporter' },
    { type: 'interdire', joursSemaine: [6] },
  ], nonCompris: ['parler à la direction'] }, { collabs });
  assert.equal(regles.length, 5);
  assert.equal(rejets.length, 6);
  assert.match(rejets.join('|'), /parler à la direction/);
});

test('validation : réponse qui n’est pas un objet', () => {
  assert.deepEqual(validerRegles('n’importe quoi', { collabs }).regles, []);
});

test('description lisible des règles', () => {
  const nom = id => collabs.find(c => c.id === id)?.prenom ?? id;
  assert.equal(decrireRegle({ type: 'interdire', activite: 'de', joursSemaine: [4] }, nom), 'Pas de double écoute le vendredi');
  assert.equal(decrireRegle({ type: 'preferer', collab: 'c1', joursSemaine: [3, 4] }, nom), 'Léa : de préférence le jeudi ou le vendredi');
  assert.equal(decrireRegle({ type: 'interdire', du: '2026-12-21', au: '2026-12-24' }, nom), 'Aucun moment du 21 déc. au 24 déc.');
  assert.equal(decrireRegle({ type: 'horaire', activite: 'em', apres: '14:00', avant: '17:00' }, nom), 'Entretiens mensuels entre 14 h et 17 h');
  assert.equal(decrireRegle({ type: 'exclure', collab: 'c2' }, nom), 'Marc : pas de moment à planifier');
});

test('prompt : contient la date, les collaborateurs et la consigne', () => {
  const p = construirePrompt('pas de DE le vendredi', { today: '2026-12-13', mois: '2026-12', collabs });
  assert.match(p, /2026-12-13/);
  assert.match(p, /"c1".*Léa Bernard/);
  assert.match(p, /pas de DE le vendredi/);
});
