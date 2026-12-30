import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { joursAbsenceBO, absencesPourAM, recurrenceValide, proposerCorrespondances, servicesBO, serviceDe, similarite } from '../js/core/backoffice.js';
import { executerMoteur } from './fixtures/moteurAncien.mjs';

// Données fictives au format de l'outil back office.
const payload = {
  app: 'rotation-back-office', format: 1,
  data: {
    equipe: {
      c1: { nom: 'Capucine', actif: true, ordre: 1 }, c2: { nom: 'Anatole', actif: true, ordre: 2 },
      c3: { nom: 'Ondine', actif: true, ordre: 3 }, c4: { nom: 'Ulysse Testard', actif: false, ordre: 4 },
    },
    absences: {
      a1: { collab: 'c1', du: '2026-12-07', au: '2026-12-09', type: 'conge', portion: 'journee' },
      a2: { collab: 'c2', du: '2026-12-01', au: '', type: 'tempspartiel', portion: 'apresmidi', rec: { freq: 'hebdo', jours: [2], tous: 1 } },
      a3: { collab: 'c4', du: '2026-12-03', au: '2026-12-03', type: 'rtt', portion: 'matin' },
    },
    taches: {}, affectations: {}, ordres: {}, liens: {}, journal: {},
    reglages: { general: { debut: '2026-11-02', feries: true, parJour: 1 } },
  },
};

test('absences du back office : plages, récurrence hebdomadaire sans fin, personne hors rotation', () => {
  const j = joursAbsenceBO(payload, '2026-12-01', '2026-12-31');
  assert.deepEqual(j.filter(x => x.boId === 'c1').map(x => x.date), ['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(j.filter(x => x.boId === 'c2').map(x => x.date), ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30']);
  assert.ok(j.filter(x => x.boId === 'c2').every(x => x.portion === 'apresmidi' && x.type === 'tempspartiel'));
  assert.deepEqual(j.filter(x => x.boId === 'c4').map(x => [x.date, x.portion, x.type]), [['2026-12-03', 'matin', 'rtt']]);
});

test('récurrences : une semaine sur deux, et mensuelle (dernier vendredi)', () => {
  assert.equal(recurrenceValide({ freq: 'hebdo', jours: [0], tous: 2 }, '2026-12-07', '2026-12-21'), true);
  assert.equal(recurrenceValide({ freq: 'hebdo', jours: [0], tous: 2 }, '2026-12-07', '2026-12-14'), false);
  assert.equal(recurrenceValide({ freq: 'mensuel', rang: 5, jour: 4 }, '2026-12-01', '2026-12-25'), true);
  assert.equal(recurrenceValide({ freq: 'mensuel', rang: 5, jour: 4 }, '2026-12-01', '2026-12-18'), false);
});

test('conversion au format AgenceManager : plages regroupées, demi-journées jour par jour, non reliés ignorés', () => {
  const j = joursAbsenceBO(payload, '2026-12-01', '2026-12-31');
  const a = absencesPourAM(j, { c1: 'am-capucine', c2: 'am-anatole' });
  const cap = a.filter(x => x.collab === 'am-capucine');
  assert.deepEqual(cap.map(x => [x.du, x.au, x.portionDebut]), [['2026-12-07', '2026-12-09', 'journee']]);
  assert.equal(cap[0].type, 'conges');
  assert.equal(cap[0].source, 'bo');
  assert.equal(a.filter(x => x.collab === 'am-anatole').length, 5);
  assert.ok(!a.some(x => x.collab === undefined), 'collaborateur non relié ignoré');
});

test('correspondance des noms : prénom seul, nom complet, orthographe voisine à confirmer', () => {
  const am = [
    { id: 'A', prenom: 'Capucine', nom: 'EXEMPLE' }, { id: 'B', prenom: 'Anatole', nom: 'FICTIF' },
    { id: 'C', prenom: 'Ondinne', nom: 'MODELE' }, { id: 'D', prenom: 'Ulysse', nom: 'TESTARD' }, { id: 'E', prenom: 'Camille', nom: 'X' },
  ];
  const r = Object.fromEntries(proposerCorrespondances(payload.data.equipe, am).map(x => [x.boId, [x.amId, x.certitude]]));
  assert.deepEqual(r.c1, ['A', 'sure']);
  assert.deepEqual(r.c2, ['B', 'sure']);
  assert.deepEqual(r.c3, ['C', 'probable']);
  assert.deepEqual(r.c4, ['D', 'sure']);
  assert.ok(similarite('capucine', 'capucnie') > 0.9);
  assert.ok(similarite('isidore', 'leonard') < 0.88);
});

test('moteur réel du back office : une personne par jour, jamais une absente, jours fériés vides', () => {
  const html = readFileSync('tests/fixtures/rotation-back-office.txt', 'utf8');
  const jours = executerMoteur(html, payload, { today: '2026-12-06', from: '2026-12-07', to: '2026-12-31' });
  const services = servicesBO(jours);
  const ouvres = Object.keys(services);
  assert.ok(ouvres.length >= 15);
  for (const d of ouvres) {
    const ids = [...new Set([...services[d].matin, ...services[d].apresmidi])];
    assert.ok(ids.length >= 1, `quelqu'un est de back office le ${d}`);
    assert.ok(!ids.includes('c4'), 'personne inactive jamais de service');
    if (d >= '2026-12-07' && d <= '2026-12-09') assert.ok(!ids.includes('c1'), `Capucine absente le ${d}`);
  }
  assert.equal(jours['2026-12-25'].ferie, 'Noël');
  assert.equal(services['2026-12-25'], undefined);
  const corr = { c1: 'A', c2: 'B', c3: 'C' };
  const d = ouvres.find(x => services[x].matin.includes('c3') && services[x].apresmidi.includes('c3'));
  assert.equal(serviceDe(services, corr, 'C', d), 'journee');
  assert.equal(serviceDe(services, corr, 'A', '2026-12-08'), null);
  assert.equal(globalThis.__TODAY__, undefined, 'aucune variable globale laissée');
});

test('page sans moteur : erreur claire', () => {
  assert.throws(() => executerMoteur('<html><script>var x=1</script></html>', payload, { today: '2026-12-06', from: '2026-12-07', to: '2026-12-08' }), /introuvable/);
});
