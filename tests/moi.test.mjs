// Qui est le manager : règle partagée par l'application et le script de rappel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moiDe } from '../js/core/equipe.js';

const equipe = [{ id: 'a', poste: 'Conseiller' }, { id: 'd', poste: 'Directrice d’agence' }];

test('moiDe : réglage, repli sur le poste, ambiguïté', () => {
  assert.equal(moiDe({ moi: 'a' }, equipe), 'a');
  assert.equal(moiDe({ moi: 'parti' }, equipe), 'd');
  assert.equal(moiDe({}, [...equipe, { id: 'm', poste: 'Manager' }]), null);
  assert.equal(moiDe({}, [{ id: 'a', poste: 'Conseiller' }]), null);
});
