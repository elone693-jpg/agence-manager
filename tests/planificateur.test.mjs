import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposerMois, aReplanifier, joursOuvresDuMois } from '../js/core/planificateur.js';
import { isOuvre, configurerFeries, toMin } from '../js/core/dates.js';

configurerFeries({ territoire: 'guadeloupe' });
// Décembre 2026 : jours ouvrés à partir du mardi 1er ; Noël le 25.
const base = (extra = {}) => ({
  mois: '2026-12', estOuvre: isOuvre, depuis: '2026-12-01',
  collabs: [{ id: 'mireille', prenom: 'Mireille' }, { id: 'bastien', prenom: 'Bastien' }],
  absence: () => null, service: () => null, occupe: () => [], moments: () => 0, existant: () => null,
  ...extra,
});
const de = (r, c) => r.find(x => x.collab === c && x.activite === 'de');
const em = (r, c) => r.find(x => x.collab === c && x.activite === 'em');

test('jours ouvrés du mois : sans week-ends ni Noël', () => {
  const j = joursOuvresDuMois('2026-12', isOuvre);
  assert.equal(j[0], '2026-12-01');
  assert.ok(!j.includes('2026-12-25') && !j.includes('2026-12-05'));
  assert.equal(j.length, 22);
});

test('sans contrainte : tout en début de mois, double écoute et entretien des jours différents', () => {
  const r = proposerMois(base());
  assert.equal(r.length, 4);
  for (const p of r) { assert.equal(p.statut, 'propose'); assert.ok(p.dansFenetre); assert.ok(p.date <= '2026-12-14'); }
  assert.notEqual(de(r, 'mireille').date, em(r, 'mireille').date);
  assert.equal(de(r, 'mireille').fin, toHHMMplus(de(r, 'mireille').debut, 60));
  assert.equal(em(r, 'bastien').fin, toHHMMplus(em(r, 'bastien').debut, 45));
});
const toHHMMplus = (h, m) => { const t = toMin(h) + m; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

test('absence en début de mois : une autre date est proposée, avec la raison', () => {
  const absence = (c, d) => (c === 'mireille' && d >= '2026-12-01' && d <= '2026-12-04' ? 'journee' : null);
  const r = proposerMois(base({ absence }));
  const p = de(r, 'mireille');
  assert.equal(p.statut, 'propose');
  assert.ok(p.date >= '2026-12-07', p.date);
  assert.ok(p.dansFenetre);
  assert.match(p.notes.join(), /Absent\(e\) 1 déc\. → 4 déc\./);
});

test('demi-journée d’absence : le créneau passe l’après-midi', () => {
  const absence = (c, d) => (c === 'bastien' ? 'matin' : null);
  const r = proposerMois(base({ absence, collabs: [{ id: 'bastien', prenom: 'Bastien' }] }));
  assert.ok(toMin(de(r, 'bastien').debut) >= 13 * 60, de(r, 'bastien').debut);
});

test('jours de back office évités tant qu’il reste un autre jour', () => {
  const service = (c, d) => (c === 'mireille' && ['2026-12-01', '2026-12-02'].includes(d) ? 'journee' : null);
  const r = proposerMois(base({ service, collabs: [{ id: 'mireille', prenom: 'Mireille' }] }));
  assert.ok(!['2026-12-01', '2026-12-02'].includes(de(r, 'mireille').date));
  assert.match(de(r, 'mireille').notes.join(), /back office évités/);
  // Sans la préférence, le 1er décembre convient.
  const r2 = proposerMois(base({ service, eviterBO: false, collabs: [{ id: 'mireille', prenom: 'Mireille' }] }));
  assert.equal(de(r2, 'mireille').date, '2026-12-01');
});

test('back office tous les jours de la fenêtre : en dernier recours, signalé', () => {
  const service = (c, d) => (d <= '2026-12-31' ? 'journee' : null);
  const r = proposerMois(base({ service, collabs: [{ id: 'mireille', prenom: 'Mireille' }], activites: ['de'] }));
  assert.equal(de(r, 'mireille').statut, 'propose');
  assert.match(de(r, 'mireille').notes.join(), /Jour de back office/);
});

test('agenda du manager et limite de moments par jour respectés', () => {
  const occupe = d => (d === '2026-12-01' ? [[toMin('08:30'), toMin('12:00')], [toMin('13:30'), toMin('18:00')]] : []);
  const r = proposerMois(base({ occupe }));
  assert.ok(r.every(p => p.date !== '2026-12-01'), '1er décembre complet');
  const r2 = proposerMois(base({ maxParJour: 1 }));
  const dates = r2.map(p => p.date);
  assert.equal(new Set(dates).size, dates.length, 'un moment par jour au plus');
});

test('moment déjà planifié ce mois-ci : non reproposé', () => {
  const existant = (c, a) => (c === 'bastien' && a === 'de' ? { id: 't1', date: '2026-12-03', debut: '10:00', fin: '11:00' } : null);
  const r = proposerMois(base({ existant }));
  assert.equal(de(r, 'bastien').statut, 'deja');
  assert.notEqual(em(r, 'bastien').date, '2026-12-03', 'entretien un autre jour que la double écoute');
});

test('aucun jour possible : impossible, sans proposition', () => {
  const r = proposerMois(base({ absence: () => 'journee', collabs: [{ id: 'mireille', prenom: 'Mireille' }] }));
  assert.ok(r.every(p => p.statut === 'impossible'));
});

test('rien avant la date « depuis »', () => {
  const r = proposerMois(base({ depuis: '2026-12-10' }));
  assert.ok(r.every(p => p.date >= '2026-12-10'));
});

test('replanification : une absence arrive sur un moment prévu → autre date proposée', () => {
  const taches = [
    { id: 't1', collab: 'mireille', activite: 'de', date: '2026-12-08', debut: '09:00', fin: '10:00' },
    { id: 't2', collab: 'bastien', activite: 'em', date: '2026-12-08', debut: '14:00', fin: '14:45' },
  ];
  const absence = (c, d) => (c === 'mireille' && d >= '2026-12-07' && d <= '2026-12-11' ? 'journee' : c === 'bastien' && d === '2026-12-08' ? 'matin' : null);
  const occupe = d => (d === '2026-12-08' ? [[toMin('09:00'), toMin('10:00')], [toMin('14:00'), toMin('14:45')]] : []);
  const r = aReplanifier(taches, base({ absence, occupe, depuis: '2026-12-07' }));
  assert.equal(r.length, 1, 'Bastien absent le matin seulement : son entretien de 14 h tient');
  assert.equal(r[0].tache.id, 't1');
  assert.equal(r[0].raison, 'absent(e) toute la journée');
  assert.ok(r[0].proposition.date >= '2026-12-14', r[0].proposition.date);
});

test('replanification : l’autre moment de la même personne garde son jour', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'de', date: '2026-12-08', debut: '09:00', fin: '10:00' }];
  const absence = (c, d) => (c === 'mireille' && d === '2026-12-08' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-07', joursPris: () => ['2026-12-07', '2026-12-08', '2026-12-09'] }));
  assert.equal(r[0].proposition.date, '2026-12-10');
});

test('congés du directeur : aucun moment pendant ses absences, demi-journée respectée', () => {
  const absenceManager = d => (d >= '2026-12-01' && d <= '2026-12-08' ? 'journee' : d === '2026-12-09' ? 'matin' : null);
  const r = proposerMois(base({ absenceManager }));
  for (const p of r) {
    assert.ok(p.date >= '2026-12-09', p.date);
    if (p.date === '2026-12-09') assert.ok(toMin(p.debut) >= 13 * 60, p.debut);
  }
  assert.match(de(r, 'mireille').notes.join(), /Vous êtes absent\(e\) 1 déc\. → 8 déc\./);
});

test('replanification : des congés du directeur posés sur un moment prévu', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-10', debut: '09:00', fin: '09:45' }];
  const r = aReplanifier(taches, base({ absenceManager: d => (d === '2026-12-10' ? 'journee' : null), depuis: '2026-12-07' }));
  assert.equal(r.length, 1);
  assert.equal(r[0].parManager, true);
  assert.match(r[0].raison, /vous êtes absent/);
  assert.notEqual(r[0].proposition.date, '2026-12-10');
});

test('entretien mensuel fixé à 14 h 30 : un seul par jour à cette heure', () => {
  const r = proposerMois(base({ heures: { em: '14:30' } }));
  assert.equal(em(r, 'mireille').debut, '14:30');
  assert.equal(em(r, 'mireille').fin, '15:15');
  assert.equal(em(r, 'bastien').debut, '14:30');
  assert.notEqual(em(r, 'mireille').date, em(r, 'bastien').date);
  // La double écoute n'est pas concernée et ne gêne pas le créneau de 14 h 30.
  assert.equal(de(r, 'bastien').debut, '08:30');
});

test('entretien à 14 h 30 : un jour où 14 h 30 est pris ou l’après-midi absent est sauté', () => {
  const occupe = d => (d === '2026-12-01' ? [[toMin('14:00'), toMin('15:00')]] : []);
  const absence = (c, d) => (d === '2026-12-02' ? 'apresmidi' : null);
  const r = proposerMois(base({ heures: { em: '14:30' }, occupe, absence, activites: ['em'], collabs: [{ id: 'mireille', prenom: 'Mireille' }] }));
  assert.equal(em(r, 'mireille').date, '2026-12-03');
  assert.equal(em(r, 'mireille').debut, '14:30');
});

test('replanification au plus près : la date libre la plus proche, avant comme après', () => {
  // Prévu le jeudi 17, absente le 17 seulement : le 16 et le 18 sont à 1 jour, le plus tôt l'emporte.
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-17', debut: '14:30', fin: '15:15' }];
  const absence = (c, d) => (c === 'mireille' && d === '2026-12-17' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-09', heures: { em: '14:30' } }));
  assert.equal(r[0].proposition.date, '2026-12-16');
  assert.equal(r[0].proposition.debut, '14:30');
  assert.match(r[0].proposition.notes.join(), /plus proche/);
});

test('replanification au plus près : congés du directeur sur plusieurs jours, hors début de mois', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'de', date: '2026-12-22', debut: '10:00', fin: '11:00' }];
  const absenceManager = d => (d >= '2026-12-21' && d <= '2026-12-23' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absenceManager, depuis: '2026-12-09' }));
  assert.equal(r[0].proposition.date, '2026-12-24', 'jeudi 24 (2 jours après) plus proche que vendredi 18 (4 jours avant)');
  assert.equal(r[0].proposition.debut, '10:00', 'même heure que prévu si elle est libre');
});

test('replanification : rien de libre dans le mois → premiers jours du mois suivant', () => {
  // Entretien du 28 déc., collaboratrice absente du 28 au 31 : report début janvier (le 1er est férié).
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-28', debut: '14:30', fin: '15:15' }];
  const absence = (c, d) => (c === 'mireille' && d >= '2026-12-28' && d <= '2026-12-31' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-28', heures: { em: '14:30' } }));
  const p = r[0].proposition;
  assert.equal(p.date, '2027-01-04');
  assert.equal(p.debut, '14:30');
  assert.equal(p.moisRattache, '2026-12', 'reste l’entretien de décembre');
  assert.match(p.notes.join(), /mois suivant/);
});

test('replanification vers le mois suivant : évite le jour du moment de janvier de la même personne', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-31', debut: '14:30', fin: '15:15' }];
  const absence = (c, d) => (c === 'mireille' && d === '2026-12-31' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-31', heures: { em: '14:30' }, joursPris: () => ['2027-01-04'] }));
  assert.equal(r[0].proposition.date, '2027-01-05');
});

test('replanification : un moment déjà rattaché garde son mois d’origine', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2027-01-04', debut: '14:30', fin: '15:15', moisRattache: '2026-12' }];
  const absence = (c, d) => (c === 'mireille' && d === '2027-01-04' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2027-01-01', heures: { em: '14:30' } }));
  assert.equal(r[0].proposition.date, '2027-01-05');
  assert.equal(r[0].proposition.moisRattache, '2026-12');
});

test('long arrêt sans date libre dans le mois : abandon proposé, pas de report', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-28', debut: '14:30', fin: '15:15' }];
  const absence = (c, d) => (c === 'mireille' && d >= '2026-12-10' && d <= '2027-01-20' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-10', heures: { em: '14:30' }, seuilLongArret: 15, dureeAbsence: () => 42 }));
  assert.equal(r[0].proposition, null);
  assert.equal(r[0].abandon, true);
  assert.match(r[0].raisonAbandon, /Arrêt de 42 jours/);
});

test('absence plus courte que le seuil : report au mois suivant comme avant', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-28', debut: '14:30', fin: '15:15' }];
  const absence = (c, d) => (c === 'mireille' && d >= '2026-12-28' && d <= '2026-12-31' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-28', heures: { em: '14:30' }, seuilLongArret: 15, dureeAbsence: () => 4 }));
  assert.equal(r[0].abandon, false);
  assert.equal(r[0].proposition.date, '2027-01-04');
});

test('long arrêt mais une date reste libre dans le mois : on la propose', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-15', debut: '14:30', fin: '15:15' }];
  const absence = (c, d) => (c === 'mireille' && d >= '2026-12-14' && d <= '2027-01-15' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absence, depuis: '2026-12-09', heures: { em: '14:30' }, seuilLongArret: 15, dureeAbsence: () => 33 }));
  assert.equal(r[0].abandon, false);
  assert.equal(r[0].proposition.date, '2026-12-11');
});

test('longs congés du directeur : jamais d’abandon, report', () => {
  const taches = [{ id: 't1', collab: 'mireille', activite: 'em', date: '2026-12-28', debut: '14:30', fin: '15:15' }];
  const absenceManager = d => (d >= '2026-12-10' && d <= '2026-12-31' ? 'journee' : null);
  const r = aReplanifier(taches, base({ absenceManager, depuis: '2026-12-10', heures: { em: '14:30' }, seuilLongArret: 15, dureeAbsence: () => 0 }));
  assert.equal(r[0].abandon, false);
  assert.equal(r[0].proposition.date, '2027-01-04');
});

// ---------- Consignes (règles issues du texte libre) ----------
test('consigne interdire : pas de double écoute le vendredi, rien la semaine du 7', () => {
  const regles = [
    { type: 'interdire', activite: 'de', joursSemaine: [4] },
    { type: 'interdire', du: '2026-12-07', au: '2026-12-11' },
  ];
  const r = proposerMois(base({ regles }));
  for (const p of r) {
    assert.ok(!(p.date >= '2026-12-07' && p.date <= '2026-12-11'), p.date);
    if (p.activite === 'de') assert.notEqual(new Date(`${p.date}T12:00:00Z`).getUTCDay(), 5, p.date);
  }
});

test('consigne préférer : Mireille plutôt jeudi ou vendredi, dans le début de mois', () => {
  const regles = [{ type: 'preferer', collab: 'mireille', joursSemaine: [3, 4] }];
  const r = proposerMois(base({ regles }));
  assert.equal(de(r, 'mireille').date, '2026-12-03');
  assert.equal(em(r, 'mireille').date, '2026-12-04');
  assert.equal(de(r, 'bastien').date, '2026-12-01', 'Bastien non concerné');
});

test('consigne horaire : doubles écoutes l’après-midi seulement', () => {
  const r = proposerMois(base({ regles: [{ type: 'horaire', activite: 'de', apres: '13:30' }] }));
  assert.ok(toMin(de(r, 'mireille').debut) >= toMin('13:30'));
  assert.ok(toMin(de(r, 'bastien').debut) >= toMin('13:30'));
});

test('consigne exclure : collaborateur retiré du mois', () => {
  const r = proposerMois(base({ regles: [{ type: 'exclure', collab: 'bastien' }] }));
  assert.ok(r.every(p => p.collab !== 'bastien'));
  assert.equal(r.length, 2);
});

test('consigne interdire sur tout le mois : impossible, pas contournée', () => {
  const r = proposerMois(base({ regles: [{ type: 'interdire', collab: 'mireille', du: '2026-12-01', au: '2026-12-31' }] }));
  assert.ok(r.filter(p => p.collab === 'mireille').every(p => p.statut === 'impossible'));
});

test('consigne du mois : ne s’applique pas à un autre mois', () => {
  const regles = [{ type: 'interdire', collab: 'mireille', du: '2026-12-01', au: '2026-12-31' }, { type: 'exclure', collab: 'bastien', mois: '2026-11' }];
  const r = proposerMois(base({ regles }));
  assert.ok(r.some(p => p.collab === 'bastien'), 'l’exclusion de novembre ne vaut pas en décembre');
  const r2 = proposerMois(base({ regles: [{ type: 'exclure', collab: 'bastien', mois: '2026-12' }] }));
  assert.ok(!r2.some(p => p.collab === 'bastien'));
});
