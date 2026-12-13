import { test } from 'node:test';
import assert from 'node:assert/strict';
import { etatInitial, equipeDe, absenceDeEtat } from './etat-bo.mjs';
import { calculerRotation, ferieBO, dutyIds } from '../js/core/rotation.js';
import { poserAffectation, poserCalendrier, consequences, ordreBrouillon, prochainsTours, estPasse } from '../js/core/boActions.js';

// Entrée du moteur sur l'équipe de l'ancien outil (c1 à c4 actifs), comme entreeRotation la fournit.
const entreeDe = (state = etatInitial()) => ({
  equipe: equipeDe(state), absenceDe: absenceDeEtat(state),
  ferie: d => ferieBO(d, { exceptions: state.calendrier }),
  affectations: state.affectations, ordres: state.ordres, reglages: state.reglages,
});
const L = '2026-12-14';
const plan = (e, from = L, to = '2027-01-08') => calculerRotation({ from, to, ...e });
const qui = (p, d) => dutyIds(p[d]).join();

test('échange : la personne choisie passe, le titulaire reprend son prochain tour', () => {
  const e = entreeDe(), p = plan(e);
  const A = qui(p, L);
  const jourC = '2026-12-16', C = qui(p, jourC);
  const ch = consequences(e, { date: L, apres: { affectations: poserAffectation({}, L, [C], 'echange') } });
  assert.deepEqual(ch, [{ date: L, avant: [A], apres: [C] }, { date: jourC, avant: [C], apres: [A] }]);
});

test('décalage : toute la suite glisse d’un cran', () => {
  const e = entreeDe(), p = plan(e);
  const C = qui(p, '2026-12-16');
  const ch = consequences(e, { date: L, apres: { affectations: poserAffectation({}, L, [C], 'decale') } });
  assert.ok(ch.length >= 4, `${ch.length} jours changés`);
  assert.equal(ch[0].apres.join(), C);
  // Le titulaire du lundi passe le lendemain.
  assert.equal(ch[1].apres.join(), qui(p, L));
});

test('revenir à l’automatique rend la file d’origine', () => {
  const C = qui(plan(entreeDe()), '2026-12-16');
  const aff = poserAffectation(poserAffectation({}, L, [C]), L, null);
  assert.deepEqual(aff, {});
  assert.deepEqual(plan({ ...entreeDe(), affectations: aff }), plan(entreeDe()));
});

test('poserAffectation garde les autres jours de la semaine', () => {
  const a = poserAffectation(poserAffectation({}, L, ['c2']), '2026-12-15', ['c3'], 'decale');
  assert.deepEqual(a, { [L]: { cells: { [L]: { ids: ['c2'], mode: 'echange' }, '2026-12-15': { ids: ['c3'], mode: 'decale' } } } });
  assert.deepEqual(poserAffectation(a, L, null), { [L]: { cells: { '2026-12-15': { ids: ['c3'], mode: 'decale' } } } });
});

test('fermer un jour à venir fait glisser la suite, rouvrir rend l’origine', () => {
  const e = entreeDe(), p = plan(e);
  const cal = poserCalendrier({}, '2026-12-16', 'ferme', 'Décision de la direction');
  assert.deepEqual(cal, { '2026-12-16': { etat: 'ferme', motif: 'Décision de la direction' } });
  const ch = consequences(e, { date: L, apres: { ferie: d => ferieBO(d, { exceptions: cal }) } });
  assert.deepEqual(ch[0], { date: '2026-12-16', avant: [qui(p, '2026-12-16')], apres: [] });
  assert.equal(ch[1].date, '2026-12-17');
  assert.deepEqual(ch[1].apres, [qui(p, '2026-12-16')]);
  assert.deepEqual(poserCalendrier(cal, '2026-12-16', null), {});
});

test('ouvrir un férié de métropole', () => {
  const p0 = plan(entreeDe());
  assert.ok(p0['2026-12-25'].ferie);
  const cal = poserCalendrier({}, '2026-12-25', 'ouvert');
  const p = plan({ ...entreeDe(), ferie: d => ferieBO(d, { exceptions: cal }) });
  assert.equal(p['2026-12-25'].ferie, '');
  assert.equal(dutyIds(p['2026-12-25']).length, 1);
});

test('ordre de passage à partir d’une date', () => {
  const e = entreeDe(), p0 = plan(e);
  const ordres = ordreBrouillon({}, ['c4', 'c3', 'c2', 'c1'], '2026-12-21');
  assert.deepEqual(ordres, { '2026-12-21': { depuis: '2026-12-21', ordre: ['c4', 'c3', 'c2', 'c1'] } });
  const p = plan({ ...e, ordres });
  assert.equal(qui(p, '2026-12-21'), 'c4');
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']) assert.equal(qui(p, d), qui(p0, d));
});

test('prochainsTours : premier tour de chacun', () => {
  const p = plan(entreeDe(), L, '2027-01-01');
  const t = prochainsTours(p);
  assert.deepEqual(Object.keys(t).sort(), ['c1', 'c2', 'c3', 'c4']);
  for (const [id, d] of Object.entries(t)) {
    assert.ok(dutyIds(p[d]).includes(id));
    assert.ok(Object.keys(p).filter(x => x < d && !p[x].ferie).every(x => !dutyIds(p[x]).includes(id)));
  }
});

test('estPasse', () => {
  assert.equal(estPasse('2026-12-12', '2026-12-13'), true);
  assert.equal(estPasse('2026-12-13', '2026-12-13'), false);
});
