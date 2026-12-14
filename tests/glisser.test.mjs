// Planning : glisser-déposer d'une plage (déplacement) ou d'une plage sur une autre (échange).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heureDepuisY, planDeplacement, planEchange } from '../js/core/glisser.js';

const carte = (...ts) => new Map(ts.map(t => [t.id, structuredClone(t)]));
const simple = { id: 'a', titre: 'Point', date: '2026-12-15', debut: '09:00', fin: '10:30', statut: 'afaire' };
const autre = { id: 'b', titre: 'Visite', date: '2026-12-17', debut: '14:00', fin: '14:30', statut: 'afaire' };
const serie = { id: 's', titre: 'Brief', date: '2026-12-07', debut: '08:30', fin: '09:00', rec: { freq: 'hebdo', jours: [0, 2], tous: 1 } };

test('heureDepuisY : quart d’heure le plus proche, bornes', () => {
  assert.equal(heureDepuisY(0, 8), '08:00');
  assert.equal(heureDepuisY(60, 8), '09:15');
  assert.equal(heureDepuisY(-10, 8), '08:00');
  assert.equal(heureDepuisY(99999, 8), '23:45');
});

test('planDeplacement : tâche simple, durée gardée ; journée ; même place', () => {
  const p = planDeplacement(carte(simple), { id: 'a' }, { date: '2026-12-16', debut: '14:00' });
  assert.deepEqual(p.patchs.a, { date: '2026-12-16', debut: '14:00', fin: '15:30' });
  assert.deepEqual(p.nouvelles, []);
  assert.deepEqual(planDeplacement(carte(simple), { id: 'a' }, { date: '2026-12-16', debut: '' }).patchs.a, { date: '2026-12-16', debut: '', fin: '' });
  const jour = { ...simple, debut: '', fin: '' };
  assert.deepEqual(planDeplacement(carte(jour), { id: 'a' }, { date: '2026-12-15', debut: '14:00' }).patchs.a, { date: '2026-12-15', debut: '14:00', fin: '15:00' });
  assert.equal(planDeplacement(carte(simple), { id: 'a' }, { date: '2026-12-15', debut: '09:00' }), null);
});

test('planDeplacement : fin bornée à 23:59', () => {
  const p = planDeplacement(carte(simple), { id: 'a' }, { date: '2026-12-15', debut: '23:30' });
  assert.equal(p.patchs.a.fin, '23:59');
});

test('planDeplacement : occurrence répétée seule ; entretien changé de mois', () => {
  const p = planDeplacement(carte(serie), { id: 's', occ: '2026-12-16' }, { date: '2026-12-16', debut: '14:00' });
  assert.equal(p.patchs.s.occ['2026-12-16'].annule, true);
  assert.equal(p.nouvelles.length, 1);
  assert.deepEqual([p.nouvelles[0].date, p.nouvelles[0].debut, p.nouvelles[0].fin, p.nouvelles[0].serie], ['2026-12-16', '14:00', '14:30', 's']);
  assert.equal(p.nouvelles[0].rec, undefined);
  const em = { ...simple, oblig: 'em', date: '2026-12-30' };
  assert.equal(planDeplacement(carte(em), { id: 'a' }, { date: '2027-01-04', debut: '09:00' }).patchs.a.moisRattache, '2026-12');
  assert.equal(planDeplacement(carte(simple), { id: 'a' }, { date: '2027-01-04', debut: '09:00' }).patchs.a.moisRattache, undefined);
});

test('planEchange : deux tâches simples, chacune garde sa durée', () => {
  const p = planEchange(carte(simple, autre), { id: 'a', date: '2026-12-15', debut: '09:00' }, { id: 'b', date: '2026-12-17', debut: '14:00' });
  assert.deepEqual(p.patchs.a, { date: '2026-12-17', debut: '14:00', fin: '15:30' });
  assert.deepEqual(p.patchs.b, { date: '2026-12-15', debut: '09:00', fin: '09:30' });
});

test('planEchange : deux occurrences de la même série, un seul patch occ', () => {
  const p = planEchange(carte(serie, simple),
    { id: 's', occ: '2026-12-14', date: '2026-12-14', debut: '08:30' }, { id: 's', occ: '2026-12-16', date: '2026-12-16', debut: '08:30' });
  // Même heure, jours différents : les deux occurrences sont remplacées par des tâches simples échangées.
  assert.deepEqual(Object.keys(p.patchs.s.occ).sort(), ['2026-12-14', '2026-12-16']);
  assert.deepEqual(p.nouvelles.map(t => [t.occDe, t.date]).sort(), [['2026-12-14', '2026-12-16'], ['2026-12-16', '2026-12-14']]);
  assert.equal(planEchange(carte(simple), { id: 'a', date: '2026-12-15', debut: '09:00' }, { id: 'a', date: '2026-12-15', debut: '09:00' }), null);
});
