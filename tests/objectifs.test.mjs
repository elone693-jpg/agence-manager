import { test } from 'node:test';
import assert from 'node:assert/strict';
import { etatObjectifs, avancementMois, atteint, franchis } from '../js/core/objectifs.js';

const cats = [
  { id: 'coaching', nom: 'Double écoute', couleur: '#009CAC', objectifMois: 2 },
  { id: 'reunion', nom: 'Réunions', couleur: '#4DAF7C', objectifMois: 0 },
];
const inst = (cat, statut) => ({ tache: { cat }, statut });

test('etatObjectifs : seulement les catégories avec objectif, réalisé = terminées', () => {
  const r = etatObjectifs(cats, [inst('coaching', 'fait'), inst('coaching', 'afaire'), inst('reunion', 'fait')]);
  assert.deepEqual(r, [{ id: 'coaching', nom: 'Double écoute', couleur: '#009CAC', obj: 2, fait: 1 }]);
});

test('avancementMois : part des jours ouvrés écoulés, null hors du mois', () => {
  const jours = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
  const ouvre = d => d !== '2026-12-02';
  assert.equal(avancementMois(jours, '2026-12-03', ouvre), 2 / 3);
  assert.equal(avancementMois(jours, '2026-12-04', ouvre), 1);
  assert.equal(avancementMois(jours, '2027-01-01', ouvre), null);
});

test('franchis : seulement une hausse du réalisé qui atteint l’objectif', () => {
  const m = o => new Map(Object.entries(o));
  assert.ok(atteint(2, 2) && !atteint(1, 2) && !atteint(3, 0));
  assert.deepEqual(franchis(null, m({ a: { fait: 2, obj: 2 } })), [], 'pas de fête au premier état');
  assert.deepEqual(franchis(m({ a: { fait: 1, obj: 2 } }), m({ a: { fait: 2, obj: 2 } })), ['a']);
  assert.deepEqual(franchis(m({ a: { fait: 2, obj: 3 } }), m({ a: { fait: 2, obj: 2 } })), [], 'objectif abaissé dans les réglages');
  assert.deepEqual(franchis(m({ a: { fait: 2, obj: 2 } }), m({ a: { fait: 3, obj: 2 } })), [], 'déjà atteint');
});
