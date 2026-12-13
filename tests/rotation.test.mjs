// Moteur de rotation du back office : tests repris de l'ancien outil (rotation-back-office/tests/rotation.test.mjs),
// mêmes dates et mêmes attentes, plus le calendrier propre au back office (exceptions de la direction).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { calculerRotation, dutyIds, ferieBO } from '../js/core/rotation.js';
import { recurrenceValide } from '../js/core/backoffice.js';
import { addDays, dow } from '../js/core/dates.js';

// État au format de l'ancien outil, comme ses tests (équipe par défaut : c1 à c4 actifs, c5 inactif).
let state;
beforeEach(() => {
  const c = (i, actif = true) => ({ nom: `Collaborateur ${i}`, actif, debut: '', fin: '', ordre: i });
  state = {
    equipe: { c1: c(1), c2: c(2), c3: c(3), c4: c(4), c5: c(5, false) },
    absences: {}, affectations: {}, ordres: {}, calendrier: {},
    reglages: { debut: '2026-09-21', feries: true, parJour: 1 },
  };
});
// Même règle que l'ancien absenceOf.
function absenceDe(id, d, creneau) {
  for (const a of Object.values(state.absences)) {
    if (a.collab !== id || d < a.du || (a.au && d > a.au)) continue;
    if (a.rec && !recurrenceValide(a.rec, a.du, d)) continue;
    if (a.portion === 'journee' || !a.portion || a.portion === creneau) return a;
  }
  return null;
}
const compute = (from, to) => calculerRotation({
  from, to,
  equipe: Object.entries(state.equipe).map(([id, v]) => ({ id, ...v })).sort((a, b) => a.ordre - b.ordre),
  absenceDe,
  ferie: d => ferieBO(d, { feries: state.reglages.feries !== false, exceptions: state.calendrier }),
  affectations: state.affectations, ordres: state.ordres, reglages: state.reglages,
});
const week = (from = '2026-10-05', to = '2026-10-09') => Object.values(compute(from, to)).map(d => (d.ferie ? '--' : dutyIds(d).join('+')));
const lundis = (from, to) => Object.values(compute(from, to)).filter(d => dow(d.iso) === 0 && !d.ferie).map(d => ({ d: d.iso, qui: dutyIds(d) }));
function vendrediPuisLundi(from, to) {
  const p = compute(from, to), out = [];
  for (const d of Object.keys(p)) if (dow(d) === 4 && p[addDays(d, 3)] && !p[d].ferie && !p[addDays(d, 3)].ferie) out.push({ d, vendredi: dutyIds(p[d]), lundi: dutyIds(p[addDays(d, 3)]) });
  return out;
}

test('rotation régulière, une personne par jour', () => {
  assert.deepEqual(week(), ['c3', 'c4', 'c1', 'c2', 'c3']);
});
test('une absence saute la personne, qui reprend à son retour', () => {
  state.absences = { a: { collab: 'c4', du: '2026-10-05', au: '2026-10-09', type: 'conge', portion: 'journee' } };
  assert.deepEqual(week(), ['c3', 'c1', 'c2', 'c3', 'c1']);
  assert.equal(dutyIds(compute('2026-10-12', '2026-10-12')['2026-10-12'])[0], 'c4');
});
test('échange : seuls les deux jours concernés changent', () => {
  state.affectations = { '2026-10-05': { cells: { '2026-10-05': { ids: ['c1'], mode: 'echange' } } } };
  assert.deepEqual(week(), ['c1', 'c4', 'c3', 'c2', 'c3']);
});
test('décalage : la suite glisse d’un rang', () => {
  state.affectations = { '2026-10-05': { cells: { '2026-10-05': { ids: ['c1'], mode: 'decale' } } } };
  assert.deepEqual(week(), ['c1', 'c3', 'c4', 'c2', 'c1']);
});
test('affectation ancienne sous forme de tableau : décalage', () => {
  state.affectations = { '2026-10-05': { cells: { '2026-10-05': ['c1'] } } };
  assert.deepEqual(week(), ['c1', 'c3', 'c4', 'c2', 'c1']);
});
test('nouvel ordre de passage appliqué à une date', () => {
  state.ordres = { '2026-10-07': { depuis: '2026-10-07', ordre: ['c2', 'c1', 'c3', 'c4'] } };
  assert.deepEqual(week(), ['c3', 'c4', 'c2', 'c1', 'c3']);
});
test('jour férié : pas de back office, rotation reprise le lendemain', () => {
  assert.deepEqual(week('2026-11-09', '2026-11-13')[2], '--');
});
test('absence récurrente hebdomadaire (tous les mercredis)', () => {
  state.absences = { tp: { collab: 'c1', du: '2026-10-05', au: '', type: 'tempspartiel', portion: 'journee', rec: { freq: 'hebdo', jours: [2], tous: 1 } } };
  const p = compute('2026-10-05', '2026-10-30');
  for (const d of ['2026-10-07', '2026-10-14', '2026-10-21', '2026-10-28']) {
    assert.ok(p[d].absents.some(x => x.id === 'c1'), d);
    assert.ok(!dutyIds(p[d]).includes('c1'), d);
  }
  assert.ok(!p['2026-10-08'].absents.length);
});
test('absence récurrente une semaine sur deux avec date de fin', () => {
  state.absences = { b: { collab: 'c3', du: '2026-10-05', au: '2026-10-25', type: 'autre', portion: 'apresmidi', rec: { freq: 'hebdo', jours: [0], tous: 2 } } };
  const p = compute('2026-10-05', '2026-11-02');
  assert.ok(p['2026-10-05'].absents.length && !p['2026-10-12'].absents.length && p['2026-10-19'].absents.length);
  assert.ok(!p['2026-11-02'].absents.length, 'arrêtée après la date de fin');
});
test('absence mensuelle : 1er lundi et dernier vendredi', () => {
  state.absences = {
    m: { collab: 'c4', du: '2026-10-01', au: '', type: 'formation', portion: 'journee', rec: { freq: 'mensuel', rang: 1, jour: 0 } },
    l: { collab: 'c2', du: '2026-10-01', au: '', type: 'formation', portion: 'matin', rec: { freq: 'mensuel', rang: 5, jour: 4 } },
  };
  const p = compute('2026-10-01', '2026-11-30');
  const days = id => Object.keys(p).filter(d => p[d].absents.some(x => x.id === id));
  assert.deepEqual(days('c4'), ['2026-10-05', '2026-11-02']);
  assert.deepEqual(days('c2'), ['2026-10-30', '2026-11-27']);
});
test('jour à éviter : la personne passe le lendemain', () => {
  state.equipe.c3 = { ...state.equipe.c3, eviter: [0] };
  assert.deepEqual(week(), ['c4', 'c3', 'c1', 'c2', 'c4']);
});
test('pas deux tours de suite après une absence', () => {
  state.absences = { a: { collab: 'c2', du: '2026-10-01', au: '2026-10-01', type: 'rtt', portion: 'journee' } };
  const seq = Object.values(compute('2026-09-30', '2026-10-06')).map(d => dutyIds(d)[0]);
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], 'jamais deux jours de suite');
});
test('doublure : le nouveau accompagne son tuteur puis entre dans la rotation', () => {
  state.equipe.c5 = { ...state.equipe.c5, actif: true, doublure: { tuteur: 'c1', jusqu: '2026-10-09' } };
  const p = compute('2026-10-05', '2026-10-16');
  assert.ok(!Object.keys(p).filter(d => d <= '2026-10-09').some(d => dutyIds(p[d]).includes('c5')), 'pas seul pendant la doublure');
  assert.deepEqual(p['2026-10-07'].doublure, ['c5'], 'accompagne c1');
  assert.ok(Object.keys(p).filter(d => d > '2026-10-09').some(d => dutyIds(p[d]).includes('c5')), 'en rotation ensuite');
});
test('règle : pas de back office deux lundis de suite (équipe de 5)', () => {
  state.equipe.c5 = { ...state.equipe.c5, actif: true };
  const L = lundis('2026-10-05', '2026-12-18');
  assert.ok(L.length >= 10);
  for (let i = 1; i < L.length; i++) assert.ok(!L[i].qui.some(id => L[i - 1].qui.includes(id)), `${L[i].d} : même personne que le lundi précédent`);
});
test('règle : la personne du vendredi n’est pas de back office le lundi suivant (même sans « pas deux de suite »)', () => {
  state.reglages.pasDeSuite = false;
  for (const equipe5 of [false, true]) {
    if (equipe5) state.equipe.c5 = { ...state.equipe.c5, actif: true };
    for (const x of vendrediPuisLundi('2026-10-05', '2026-12-18')) assert.ok(!x.lundi.some(id => x.vendredi.includes(id)), `${x.d} : même personne que le vendredi`);
  }
});
test('règles du lundi : désactivables dans les réglages', () => {
  state.equipe.c5 = { ...state.equipe.c5, actif: true };
  Object.assign(state.reglages, { lundiLundi: false, vendrediLundi: false, pasDeSuite: false });
  const L = lundis('2026-10-05', '2026-11-30');
  assert.ok(L.some((x, i) => i > 0 && x.qui.some(id => L[i - 1].qui.includes(id))), 'sans la règle, 5 personnes = même lundi chaque semaine');
});
test('règles du lundi : souples, la personne passe quand même si elle est seule disponible', () => {
  for (const c of ['c2', 'c3', 'c4']) state.absences['a' + c] = { collab: c, du: '2026-10-12', au: '2026-10-12', type: 'conge', portion: 'journee' };
  assert.deepEqual(dutyIds(compute('2026-10-05', '2026-10-12')['2026-10-12']), ['c1'], 'c1 seul présent');
});

// ---------- Calendrier du back office ----------
test('ferieBO : fériés de métropole seulement, exceptions de la direction', () => {
  assert.equal(ferieBO('2027-05-27', {}), '', 'abolition de l’esclavage en Guadeloupe : travaillé au back office');
  assert.equal(ferieBO('2026-11-11', {}), 'Armistice');
  assert.equal(ferieBO('2027-05-27', { exceptions: { '2027-05-27': { etat: 'ferme', motif: 'Décision de la direction' } } }), 'Décision de la direction');
  assert.equal(ferieBO('2027-05-27', { exceptions: { '2027-05-27': { etat: 'ferme' } } }), 'Fermé');
  assert.equal(ferieBO('2026-11-11', { exceptions: { '2026-11-11': { etat: 'ouvert' } } }), '');
  assert.equal(ferieBO('2026-11-11', { feries: false }), '');
  assert.equal(ferieBO('2026-11-12', { feries: false, exceptions: { '2026-11-12': { etat: 'ferme' } } }), 'Fermé');
});
test('jour fermé par la direction : personne, la file reprend le lendemain', () => {
  state.equipe.c4 = { ...state.equipe.c4, actif: false };
  state.calendrier = { '2026-10-07': { etat: 'ferme', motif: 'Décision de la direction' } };
  const sansFermeture = (() => { const c = state.calendrier; state.calendrier = {}; const w = week(); state.calendrier = c; return w; })();
  const w = week();
  assert.equal(w[2], '--');
  assert.deepEqual([w[0], w[1], w[3], w[4]], [sansFermeture[0], sansFermeture[1], sansFermeture[2], sansFermeture[3]]);
});
test('jour ouvert exceptionnellement : un férié devient un jour de rotation', () => {
  state.calendrier = { '2026-11-11': { etat: 'ouvert' } };
  assert.notEqual(week('2026-11-09', '2026-11-13')[2], '--');
});
test('jour fermé avec affectation manuelle : l’affectation est ignorée', () => {
  state.affectations = { '2026-10-05': { cells: { '2026-10-07': { ids: ['c4'], mode: 'decale' } } } };
  state.calendrier = { '2026-10-07': { etat: 'ferme' } };
  const p = compute('2026-10-05', '2026-10-09');
  assert.ok(p['2026-10-07'].ferie);
  assert.deepEqual(dutyIds(p['2026-10-07']), []);
  assert.equal(p['2026-10-07'].manual, false);
});
test('mercredi après-midi répété : relais, le matin seulement pour les absents de l’après-midi', () => {
  for (const c of ['c1', 'c2', 'c3']) state.absences['tp' + c] = { collab: c, du: '2026-10-05', au: '', portion: 'apresmidi', rec: { freq: 'hebdo', jours: [2], tous: 1 } };
  state.absences.c4 = { collab: 'c4', du: '2026-10-07', au: '2026-10-07', portion: 'matin' };
  const j = compute('2026-10-05', '2026-10-09')['2026-10-07'];
  assert.equal(j.relais, true);
  assert.equal(j.matin.length, 1);
  assert.notEqual(j.matin[0], 'c4');
  assert.deepEqual(j.apresmidi, ['c4']);
});
test('absence sans fin : ne repasse jamais', () => {
  state.absences = { a: { collab: 'c2', du: '2026-10-01', au: '', portion: 'journee', rec: undefined } };
  // l'ancien outil : au vide = sans fin, même sans répétition
  const p = compute('2026-10-01', '2028-03-31');
  assert.ok(!Object.values(p).some(d => dutyIds(d).includes('c2')));
});
