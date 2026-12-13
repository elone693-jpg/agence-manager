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

// ---------- Point 5 : consignes par mois ----------
import { trierRegles, reconduire } from '../js/core/consignes.js';

test('portée : sans date = mois planifié ; « toujours » = permanente ; datée = ses dates', () => {
  const { regles } = validerRegles({ regles: [
    { type: 'interdire', activite: 'de', joursSemaine: [4] },
    { type: 'interdire', activite: 'de', joursSemaine: [0], portee: 'toujours' },
    { type: 'interdire', du: '2026-12-21', au: '2026-12-24' },
  ] }, { collabs, mois: '2026-12' });
  assert.equal(regles[0].mois, '2026-12');
  assert.equal(regles[1].mois, undefined);
  assert.equal(regles[2].mois, undefined);
});

test('description : mois et permanence visibles', () => {
  const nom = id => id;
  assert.equal(decrireRegle({ type: 'interdire', activite: 'de', joursSemaine: [4], mois: '2026-12' }, nom), 'Pas de double écoute le vendredi');
  assert.equal(portee({ type: 'interdire', joursSemaine: [4], mois: '2026-12' }), 'décembre 2026');
  assert.equal(portee({ type: 'interdire', joursSemaine: [4] }), 'toujours');
  assert.equal(portee({ type: 'interdire', du: '2026-12-21', au: '2026-12-24' }), 'jusqu’au 24 déc.');
});
import { portee } from '../js/core/consignes.js';

test('tri au changement de mois : datées passées retirées, consignes du mois passé à reconduire', () => {
  const regles = [
    { type: 'interdire', du: '2026-12-21', au: '2026-12-24' },          // passée le 4 janv.
    { type: 'interdire', du: '2026-12-28', au: '2027-01-08' },          // encore en cours
    { type: 'interdire', activite: 'de', joursSemaine: [4], mois: '2026-12' }, // mois passé
    { type: 'preferer', collab: 'c1', joursSemaine: [3], mois: '2027-01' },     // mois en cours
    { type: 'horaire', activite: 'em', avant: '17:00' },                        // permanente
  ];
  const t = trierRegles(regles, '2027-01-04');
  assert.deepEqual(t.actives.map(r => r.du ?? r.mois ?? 'perm'), ['2026-12-28', '2027-01', 'perm']);
  assert.equal(t.retirees.length, 1);
  assert.deepEqual(t.aReconduire.map(r => r.mois), ['2026-12']);
  assert.equal(trierRegles(regles, '2026-12-15').retirees.length, 0, 'rien ne bouge en cours de mois');
});

test('reconduire : pour un mois donné, ou pour toujours', () => {
  const r = { type: 'interdire', activite: 'de', joursSemaine: [4], mois: '2026-12' };
  assert.equal(reconduire(r, '2027-01').mois, '2027-01');
  assert.equal(reconduire(r, null).mois, undefined);
});
