import { test } from 'node:test';
import assert from 'node:assert/strict';
import { absenceDuFormulaire, analyserSaisieMasse, absencesDeSaisie, libelleRepetition, terminerLaVeille } from '../js/core/saisieAbsences.js';
import { absencesLe } from '../js/core/equipe.js';

const base = { collab: 'marc', type: 'conges', du: '2026-12-16', au: '2026-12-16', portionDebut: 'journee', portionFin: 'journee', statut: 'validee', note: '', repete: 'non' };

test('formulaire : absence simple inchangée', () => {
  const a = absenceDuFormulaire({ ...base, au: '2026-12-18' });
  assert.equal(a.au, '2026-12-18');
  assert.equal(a.rec, undefined);
  assert.equal(a.sansFin, undefined);
  assert.equal('repete' in a, false);
});

test('formulaire : répétée, une seule portion gardée et jours en nombres', () => {
  const a = absenceDuFormulaire({ ...base, au: '', portionDebut: 'apresmidi', portionFin: 'matin', repete: 'hebdo', jours: ['2'] });
  assert.equal(a.portionDebut, 'apresmidi');
  assert.equal(a.portionFin, 'apresmidi');
  assert.deepEqual(a.rec, { freq: 'hebdo', jours: [2], tous: 1 });
  assert.equal(a.au, '');
  assert.equal(absencesLe([{ ...a, id: 'x' }], '2027-06-02')[0].portion, 'apresmidi'); // un mercredi, sans fin
});

test('formulaire : une semaine sur deux et mensuel', () => {
  assert.equal(absenceDuFormulaire({ ...base, repete: 'quinzaine', jours: ['0', '4'] }).rec.tous, 2);
  assert.deepEqual(absenceDuFormulaire({ ...base, repete: 'mensuel', rang: '5', jourMois: '4' }).rec, { freq: 'mensuel', rang: 5, jour: 4 });
});

test('formulaire : sans fin', () => {
  const a = absenceDuFormulaire({ ...base, type: 'maladie', au: '2026-12-20', sansFin: 'on' });
  assert.equal(a.au, '');
  assert.equal(a.sansFin, true);
  assert.equal(absencesLe([{ ...a, id: 'x' }], '2028-01-03').length, 1);
});

test('formulaire : erreurs', () => {
  assert.deepEqual(absenceDuFormulaire({ ...base, repete: 'hebdo', jours: [] }), { erreur: 'Cochez au moins un jour.' });
  assert.deepEqual(absenceDuFormulaire({ ...base, au: '2026-12-10' }), { erreur: 'La date de fin est avant le début.' });
});

const EQUIPE = [
  { id: 'marc', prenom: 'Marc', nom: 'Durand' }, { id: 'carla', prenom: 'Carla', nom: 'Petit' },
  { id: 'lea1', prenom: 'Léa', nom: 'Martin' }, { id: 'lea2', prenom: 'Léa', nom: 'Bernard' },
  { id: 'sandra', prenom: 'Sandra', nom: 'Koné' },
];
const lire = (texte, absences = []) => analyserSaisieMasse(texte, { equipe: EQUIPE, absences, aujourdhui: '2026-12-13' });

test('saisie en masse : tabulations, points-virgules et texte libre', () => {
  const l = lire('Marc\t12/01/2027\t16/01/2027\tcp\nCarla;15/01/2027;rtt;matin\nSandra Koné 20/01/2027 au 22/01/2027 formation');
  assert.deepEqual(l.map(r => [r.collab, r.du, r.au, r.type, r.portion, r.err]), [
    ['marc', '2027-01-12', '2027-01-16', 'conges', 'journee', undefined],
    ['carla', '2027-01-15', '2027-01-15', 'rtt', 'matin', undefined],
    ['sandra', '2027-01-20', '2027-01-22', 'formation', 'journee', undefined],
  ]);
});

test('saisie en masse : virgules, initiales, note libre', () => {
  const [a, b] = lire('Carla, 04/02/2027, maladie\nSK 05/02/2027 rendez-vous banque');
  assert.deepEqual([a.collab, a.type], ['carla', 'maladie']);
  assert.deepEqual([b.collab, b.type, b.note], ['sandra', 'conges', 'rendez-vous banque']);
});

test('saisie en masse : nom ambigu ou inconnu', () => {
  const [a, b, c] = lire('Léa 12/01/2027\nLéa B 12/01/2027\nPaul 12/01/2027');
  assert.match(a.err, /plusieurs personnes/);
  assert.equal(b.collab, 'lea2');
  assert.match(c.err, /ne correspond à personne/);
});

test('saisie en masse : année devinée (règle des 60 jours)', () => {
  const [a, b] = lire('Marc 05/01\nMarc 20/11');
  assert.equal(a.du, '2027-01-05');
  assert.equal(b.du, '2026-11-20');
  assert.equal(b.warn, 'Absence déjà passée');
});

test('saisie en masse : date absente, fin avant début, commentaire', () => {
  const l = lire('# exemple\nMarc;congés\nMarc 10/01/2027 05/01/2027');
  assert.equal(l.length, 2);
  assert.match(l[0].err, /Date absente/);
  assert.match(l[1].err, /précède/);
});

test('saisie en masse : doublon ignoré, chevauchement signalé', () => {
  const ex = [{ id: 'x', collab: 'marc', du: '2027-01-12', au: '2027-01-16', portionDebut: 'journee', portionFin: 'journee' }];
  const [a, b] = lire('Marc 12/01/2027 16/01/2027\nMarc 15/01/2027 20/01/2027', ex);
  assert.equal(a.dup, true);
  assert.equal(a.warn, 'Déjà enregistrée, sera ignorée');
  assert.equal(b.dup, undefined);
  assert.equal(b.warn, 'Chevauche une absence déjà saisie');
  const abs = absencesDeSaisie([a, b, { err: 'x' }]);
  assert.equal(abs.length, 1);
  assert.deepEqual(abs[0], { collab: 'marc', type: 'conges', du: '2027-01-15', au: '2027-01-20', portionDebut: 'journee', portionFin: 'journee', statut: 'validee', note: '' });
});

test('libellé d’une répétition', () => {
  assert.equal(libelleRepetition({ freq: 'hebdo', jours: [2], tous: 1 }), 'chaque mercredi');
  assert.equal(libelleRepetition({ freq: 'hebdo', jours: [0, 4], tous: 2 }), 'un lundi et vendredi sur deux');
  assert.equal(libelleRepetition({ freq: 'mensuel', rang: 5, jour: 4 }), 'le dernier vendredi du mois');
  assert.equal(libelleRepetition({ freq: 'mensuel', rang: 1, jour: 0 }), 'le 1er lundi du mois');
});

test('saisie en masse : en janvier, une date de décembre sans année est celle de décembre passé', () => {
  const equipe = [{ id: 'marc', prenom: 'Marc', nom: 'Petit' }];
  const [r] = analyserSaisieMasse('Marc 22/12 au 31/12', { equipe, aujourdhui: '2027-01-10' });
  assert.equal(r.du, '2026-12-22');
  assert.equal(r.au, '2026-12-31');
  assert.equal(r.warn, 'Absence déjà passée');
});

test('formulaire : sans répétition ni « Sans date de fin », une fin vide est refusée', () => {
  const r = absenceDuFormulaire({ ...base, au: '' });
  assert.equal(r.erreur, 'Indiquez la date de fin, ou cochez « Sans date de fin ».');
});

test('terminerLaVeille : absence en cours, répétée sans fin, future, passée', () => {
  const enCours = { du: '2026-12-01', au: '2026-12-31', type: 'maladie' };
  assert.equal(terminerLaVeille(enCours, '2026-12-14').au, '2026-12-13');
  const rep = { du: '2026-09-02', au: '', rec: { freq: 'hebdo', jours: [2], tous: 1 } };
  const r = terminerLaVeille(rep, '2026-12-14');
  assert.equal(r.au, '2026-12-13'); assert.deepEqual(r.rec, rep.rec);
  const sf = terminerLaVeille({ du: '2026-11-02', au: '', sansFin: true }, '2026-12-14');
  assert.equal(sf.au, '2026-12-13'); assert.equal(sf.sansFin, undefined);
  assert.equal(terminerLaVeille({ du: '2026-12-20', au: '2026-12-22' }, '2026-12-14'), null);
  assert.equal(terminerLaVeille({ du: '2026-11-02', au: '2026-11-06' }, '2026-12-14'), null);
  assert.equal(terminerLaVeille({ du: '2026-12-14', au: '2026-12-20' }, '2026-12-14'), null);
});

test('terminerLaVeille : la veille reste une journée entière quand la fin était une demi-journée', () => {
  const a = { ...base, type: 'maladie', du: '2026-12-07', au: '2026-12-18', portionDebut: 'journee', portionFin: 'matin' };
  const r = terminerLaVeille(a, '2026-12-16');
  assert.equal(r.au, '2026-12-15');
  assert.equal(absencesLe([a], '2026-12-15')[0].portion, absencesLe([r], '2026-12-15')[0].portion);
  // Commencée hier l'après-midi : hier garde sa demi-journée de début.
  const b = terminerLaVeille({ ...a, du: '2026-12-15', portionDebut: 'apresmidi' }, '2026-12-16');
  assert.equal(absencesLe([b], '2026-12-15')[0].portion, 'apresmidi');
});
