import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, ferie, feries, isoWeek, dow, fmtJour, murVersUtc, utcVersMur, configurerFeries, territoireDuFuseau } from '../js/core/dates.js';
import { occurrences, instances, conflits, creneauLibre, enRetard } from '../js/core/agenda.js';
import { absencesLe, presence, heuresFormation, prochaineOccurrence } from "../js/core/equipe.js";
import { echeancier } from '../js/core/obligations.js';
import { buildIcs, fold } from '../js/core/ics.js';
import { Store, merge, sameData, emptyData } from '../js/core/store.js';
import { DEFAUT_OBLIGATIONS, DEFAUT_REGLAGES, DEFAUT_TACHES_BO } from '../js/core/defaults.js';

test('dates : mois plus courts, fériés, semaines ISO', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-10-17', 48), '2030-10-17');
  assert.equal(ferie('2027-03-29'), 'Lundi de Pâques');
  assert.equal(ferie('2026-11-01'), 'Toussaint');
  assert.equal(ferie('2026-05-25'), 'Lundi de Pentecôte');
  assert.equal(isoWeek('2026-10-17'), 42);
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(dow('2026-10-25'), 6); // jour du changement d'heure : dimanche, sans décalage
  assert.equal(fmtJour('2026-10-26'), 'lun. 26 oct.');
});

test('récurrences : hebdo, 2 semaines, mensuelle, occurrence annulée', () => {
  const t = { id: 't', date: '2026-10-02', rec: { freq: 'hebdo' }, occ: { '2026-10-16': { annule: true } } };
  assert.deepEqual(occurrences(t, '2026-10-12', '2026-10-31'), ['2026-10-23', '2026-10-30']);
  assert.deepEqual(occurrences({ date: '2026-10-05', rec: { freq: '2sem' } }, '2026-10-06', '2026-11-03'), ['2026-10-19', '2026-11-02']);
  assert.deepEqual(occurrences({ date: '2026-01-31', rec: { freq: 'mensuel', jusqu: '2026-04-30' } }, '2026-01-01', '2026-12-31'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
});

const T = (id, date, debut, fin, extra = {}) => ({ id, titre: id, date, debut, fin, statut: 'afaire', collabs: [], ...extra });

test('conflits : chevauchement, bord à bord accepté, annulée ignorée, absence', () => {
  const insts = instances([T('A', '2026-10-19', '09:00', '10:00'), T('B', '2026-10-19', '11:00', '12:00', { statut: 'annule' })], '2026-10-19', '2026-10-19');
  assert.equal(conflits(T('X', '2026-10-19', '09:30', '10:30'), insts, []).length, 1);
  assert.equal(conflits(T('X', '2026-10-19', '10:00', '11:00'), insts, []).length, 0);
  assert.equal(conflits(T('X', '2026-10-19', '11:00', '12:00'), insts, []).length, 0);
  const abs = absencesLe([{ id: 'a', collab: 'carla', du: '2026-10-19', au: '2026-10-23', type: 'conges', statut: 'validee' }], '2026-10-23');
  assert.equal(conflits(T('E', '2026-10-23', '16:00', '17:00', { collabs: ['carla'] }), [], abs)[0].type, 'absence');
  assert.equal(conflits(T('E', '2026-10-23', '16:00', '17:00', { collabs: ['marc'] }), [], abs).length, 0);
});

test('demi-journée : absente le matin, disponible l’après-midi', () => {
  const abs = absencesLe([{ id: 'a', collab: 'c', du: '2026-10-20', au: '2026-10-20', portionDebut: 'matin', type: 'rtt', statut: 'validee' }], '2026-10-20');
  assert.equal(abs[0].portion, 'matin');
  assert.equal(conflits(T('E', '2026-10-20', '10:00', '11:00', { collabs: ['c'] }), [], abs).length, 1);
  assert.equal(conflits(T('E', '2026-10-20', '14:00', '15:00', { collabs: ['c'] }), [], abs).length, 0);
});

test('présence : demi-journées, télétravail présent, demandes non comptées', () => {
  const equipe = ['a', 'b', 'c', 'd'].map(id => ({ id, prenom: id, nom: '', actif: true }));
  const absences = [
    { collab: 'a', du: '2026-10-20', au: '2026-10-20', type: 'conges', statut: 'validee' },
    { collab: 'b', du: '2026-10-20', au: '2026-10-20', type: 'rtt', portionDebut: 'apresmidi', statut: 'validee' },
    { collab: 'c', du: '2026-10-20', au: '2026-10-20', type: 'teletravail', statut: 'validee' },
    { collab: 'd', du: '2026-10-20', au: '2026-10-20', type: 'conges', statut: 'demandee' },
  ];
  assert.deepEqual(presence(equipe, absences, '2026-10-20'), { presents: 2.5, effectif: 4 });
});

test('créneau libre : saute week-end, absences, déjeuner et créneaux pris', () => {
  const insts = instances([T('A', '2026-10-19', '08:30', '11:30')], '2026-10-19', '2026-10-30');
  const absences = [{ collab: 'c', du: '2026-10-20', au: '2026-10-20', type: 'conges', statut: 'validee' }];
  const r = creneauLibre({ depuis: '2026-10-17', duree: 60, collabs: [], insts, absencesSur: d => absencesLe(absences, d), estOuvre: d => dow(d) < 5 && !ferie(d) });
  // Samedi 17 → lundi 19 ; 08:30–11:30 pris, 11:30–12:30 empiète sur le déjeuner → 13:30.
  assert.deepEqual(r, { date: '2026-10-19', debut: '13:30', fin: '14:30', collabs: [] });
  const r2 = creneauLibre({ depuis: '2026-10-20', duree: 60, collabs: ['c'], insts, absencesSur: d => absencesLe(absences, d), estOuvre: d => dow(d) < 5 });
  assert.equal(r2.date, '2026-10-21');
});

test('retards : occurrences récurrentes passées non faites', () => {
  const taches = [T('R', '2026-10-05', '15:00', '16:00', { rec: { freq: 'hebdo' }, occ: { '2026-10-05': { statut: 'fait' } } })];
  assert.deepEqual(enRetard(taches, '2026-10-17').map(i => i.date), ['2026-10-12']);
});

test('obligations : à partir de l’entrée, de la dernière réalisation, planifiée', () => {
  const equipe = [
    { id: 'nouveau', prenom: 'N', nom: 'X', entree: '2026-03-01', actif: true },
    { id: 'ancien', prenom: 'A', nom: 'Y', entree: '2015-01-01', actif: true },
    { id: 'planif', prenom: 'P', nom: 'Z', entree: '2015-01-01', actif: true },
  ];
  const taches = [
    T('e1', '2023-09-01', '10:00', '11:00', { oblig: 'epp', collabs: ['ancien'], statut: 'fait' }),
    T('e2', '2026-11-05', '10:00', '11:00', { oblig: 'epp', collabs: ['planif'] }),
  ];
  const rows = echeancier({ obligations: DEFAUT_OBLIGATIONS.filter(o => o.id === 'epp'), taches, equipe, today: '2026-10-17' });
  const by = id => rows.find(r => r.collab.id === id);
  assert.equal(by('nouveau').echeance, '2027-03-01');
  assert.equal(by('nouveau').etat, 'ajour');
  assert.equal(by('ancien').echeance, '2027-09-01');
  assert.equal(by('planif').etat, 'planifie');
  assert.equal(by('planif').prochaine, '2026-11-05');
  // Ancien collaborateur sans aucun historique : à planifier, pas « 9 ans de retard ».
  const sansHisto = echeancier({ obligations: DEFAUT_OBLIGATIONS.filter(o => o.id === 'coaching'), taches: [], equipe: [equipe[1]], today: '2026-10-17' });
  assert.equal(sansHisto[0].etat, 'aplanifier');
  assert.equal(sansHisto[0].echeance, '2026-10-17');
});

test('DDA : heures de formation de l’année', () => {
  const abs = [
    { collab: 'c', du: '2026-03-02', type: 'formation', heures: 7, statut: 'validee' },
    { collab: 'c', du: '2026-09-10', type: 'formation', heures: 3.5, statut: 'validee' },
    { collab: 'c', du: '2025-09-10', type: 'formation', heures: 7, statut: 'validee' },
    { collab: 'c', du: '2026-11-10', type: 'formation', heures: 7, statut: 'demandee' },
  ];
  assert.equal(heuresFormation(abs, 'c', 2026), 10.5);
});

test('ICS : heures en UTC depuis le fuseau de l’agence, échappement, absences génériques, lignes ≤ 75 octets', () => {
  const equipe = [{ id: 'carla', prenom: 'Carla', nom: 'Petit' }, { id: 'lea', prenom: 'Léa', nom: 'Martin' }];
  const taches = [
    T('t1', '2026-10-26', '09:00', '10:00', { titre: 'Entretien annuel; objectifs, primes', cat: 'entretien', collabs: ['carla'] }),
    T('t2', '2026-10-23', '', '', { titre: 'Visa contrats', cat: 'admin' }),
    T('t3', '2026-10-24', '09:00', '10:00', { titre: 'Annulée', statut: 'annule' }),
  ];
  const ics = buildIcs({
    insts: instances(taches, '2026-10-01', '2026-11-30'), equipe, rappelMinutes: 10,
    absences: [{ id: 'a1', collab: 'lea', du: '2026-10-29', au: '2026-10-30', type: 'maladie', note: 'arrêt médical', statut: 'validee' }],
    now: new Date('2026-10-17T20:00:00Z'), fuseau: 'Europe/Paris',
  });
  assert.ok(ics.includes('DTSTART:20261026T080000Z'), 'Paris, après le passage à l’heure d’hiver : UTC+1');
  assert.ok(ics.includes('SUMMARY:Entretien annuel\\; objectifs\\, primes — C.P.'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261023'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20261031'));
  assert.ok(ics.includes('TRIGGER:-PT10M'));
  assert.ok(!/Annulée|maladie|médical/i.test(ics));
  for (const l of ics.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  assert.equal(fold('X:' + 'é'.repeat(80)).split('\r\n ').join(''), 'X:' + 'é'.repeat(80));
});

test('fusion : la plus récente gagne, suppressions propagées et purgées après 90 jours', () => {
  const now = Date.UTC(2026, 9, 17);
  const h = now - 3600000;
  const a = { taches: { x: { titre: 'A', _t: h + 10 }, y: { titre: 'y', _t: h + 5 }, old: { _del: true, _t: now - 100 * 86400000 } } };
  const b = { taches: { x: { titre: 'B', _t: h + 20 }, y: { _del: true, _t: h + 6 }, z: { titre: 'z', _t: h + 1 } } };
  const m = merge(a, b, now);
  assert.equal(m.taches.x.titre, 'B');
  assert.equal(m.taches.y._del, true);
  assert.equal(m.taches.z.titre, 'z');
  assert.equal(m.taches.old, undefined);
  assert.ok(sameData({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }));
});

test('store : écritures ordonnées même dans la même milliseconde', () => {
  const s = new Store(emptyData(1000), () => 1000);
  const id = s.put('taches', { titre: 'a' });
  assert.equal(s.get('taches', id).id, id, 'get() renvoie l’identifiant');
  assert.equal(s.data.taches[id].id, undefined, 'l’identifiant n’est pas dupliqué dans les données');
  const t1 = s.data.taches[id]._t;
  s.patch('taches', id, { titre: 'b' });
  assert.ok(s.data.taches[id]._t > t1);
  s.remove('taches', id);
  assert.equal(s.get('taches', id), null);
  assert.equal(s.list('taches').length, 0);
});

test('ICS stable : identique tant que rien ne change, rendez-vous importés exclus', () => {
  const taches = [{ id: 't1', titre: 'Visa', cat: 'admin', date: '2026-10-20', debut: '10:00', fin: '11:00', statut: 'afaire', collabs: [], _t: 1760000000000 }];
  const ext = [{ key: 'rdv@2026-10-20', id: 'rdv', date: '2026-10-20', debut: '14:00', fin: '15:00', statut: 'afaire', externe: true, tache: { titre: 'Comité', collabs: [] } }];
  const gen = now => buildIcs({ insts: [...instances(taches, '2026-10-01', '2026-10-31'), ...ext], now });
  assert.equal(gen(new Date('2026-10-18T08:00:00Z')), gen(new Date('2026-10-18T09:30:00Z')));
  assert.ok(!gen(new Date()).includes('Comité'));
  assert.ok(gen(new Date()).includes('REFRESH-INTERVAL;VALUE=DURATION:PT15M'));
});

test('fuseau Guadeloupe : 10 h à l’agence = 14 h UTC, sans changement d’heure', () => {
  const taches = [{ id: 'g', titre: 'Coaching', cat: 'coaching', date: '2026-10-20', debut: '10:00', fin: '11:00', statut: 'afaire', collabs: [] },
    { id: 'h', titre: 'Coaching', cat: 'coaching', date: '2027-03-30', debut: '10:00', fin: '11:00', statut: 'afaire', collabs: [] }];
  const ics = buildIcs({ insts: instances(taches, '2026-10-01', '2027-04-30'), fuseau: 'America/Guadeloupe' });
  assert.ok(ics.includes('DTSTART:20261020T140000Z'));
  assert.ok(ics.includes('DTSTART:20270330T140000Z'));
  assert.ok(ics.includes('X-WR-TIMEZONE:America/Guadeloupe'));
});

test('jours fériés : Guadeloupe (27 mai légal) et jours chômés d’usage à cocher', () => {
  assert.equal(feries(2026, { territoire: 'guadeloupe' })['2026-05-27'], 'Abolition de l’esclavage');
  assert.equal(feries(2026, { territoire: 'metropole' })['2026-05-27'], undefined);
  assert.equal(feries(2026, { territoire: 'martinique' })['2026-05-22'], 'Abolition de l’esclavage');
  const usages = feries(2026, { territoire: 'guadeloupe', usages: ['vendrediSaint', 'mardiGras', 'cendres', 'schoelcher'] });
  assert.equal(usages['2026-04-03'], 'Vendredi saint');
  assert.equal(usages['2026-02-17'], 'Mardi gras');
  assert.equal(usages['2026-02-18'], 'Mercredi des Cendres');
  assert.equal(usages['2026-07-21'], 'Fête Victor Schœlcher');
  assert.equal(feries(2026, { territoire: 'alsacemoselle' })['2026-12-26'], 'Saint-Étienne');
  assert.equal(territoireDuFuseau('America/Guadeloupe'), 'guadeloupe');
  assert.equal(territoireDuFuseau('Europe/Paris'), 'metropole');
  configurerFeries({ territoire: 'guadeloupe' });
  assert.equal(ferie('2026-05-27'), 'Abolition de l’esclavage');
  configurerFeries({ territoire: 'metropole' });
  assert.equal(ferie('2026-05-27'), null);
});

test('jour chômé d’usage : Mi-Carême, troisième jeudi de carême, seulement si coché', () => {
  const f = (an, usages) => feries(an, { territoire: 'guadeloupe', usages });
  assert.equal(f(2026, ['miCareme'])['2026-03-12'], 'Mi-Carême');
  assert.equal(f(2027, ['miCareme'])['2027-03-04'], 'Mi-Carême');
  assert.equal(f(2027, ['cendres'])['2027-02-10'], 'Mercredi des Cendres');
  assert.equal(f(2027, ['cendres'])['2027-03-04'], undefined);
});

test('heure murale ↔ UTC', () => {
  assert.equal(murVersUtc('2026-10-23', '09:00', 'Europe/Paris').toISOString(), '2026-10-23T07:00:00.000Z');
  assert.equal(murVersUtc('2026-10-26', '09:00', 'Europe/Paris').toISOString(), '2026-10-26T08:00:00.000Z');
  assert.equal(murVersUtc('2026-10-26', '09:00', 'America/Guadeloupe').toISOString(), '2026-10-26T13:00:00.000Z');
  assert.deepEqual(utcVersMur(new Date('2026-10-26T13:00:00Z'), 'America/Guadeloupe'), { date: '2026-10-26', heure: '09:00' });
  assert.deepEqual(utcVersMur(new Date('2026-10-27T02:30:00Z'), 'America/Guadeloupe'), { date: '2026-10-26', heure: '22:30' });
});

test('appareil neuf : ses valeurs par défaut n’écrasent pas les réglages synchronisés', () => {
  const mac = new Store(emptyData(0), () => 5000);
  mac.put('reglages', { ...mac.reglages(), id: 'general', territoire: 'guadeloupe', seuilPresents: 3 });
  const iphone = new Store(undefined, () => 9000);
  const fusion = merge(iphone.data, mac.data);
  assert.equal(fusion.reglages.general.territoire, 'guadeloupe');
  assert.equal(fusion.reglages.general.seuilPresents, 3);
});

import { dureeAbsenceContinue } from '../js/core/equipe.js';
test('durée d’un arrêt : prolongations enchaînées (week-end entre deux) cumulées', () => {
  const abs = [
    { collab: 'm', type: 'maladie', du: '2026-12-07', au: '2026-12-11' },
    { collab: 'm', type: 'maladie', du: '2026-12-14', au: '2026-12-24' },
    { collab: 'm', type: 'conges', du: '2027-01-05', au: '2027-01-08' },
    { collab: 'x', type: 'maladie', du: '2026-12-01', au: '2026-12-31' },
    { collab: 'm', type: 'teletravail', du: '2026-12-25', au: '2026-12-31' },
  ];
  const ouvre = d => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) && d !== '2026-12-25';
  assert.equal(dureeAbsenceContinue(abs, 'm', '2026-12-10', ouvre), 18, '7 → 24 déc.');
  assert.equal(dureeAbsenceContinue(abs, 'm', '2027-01-06', ouvre), 4);
  assert.equal(dureeAbsenceContinue(abs, 'm', '2026-12-28', ouvre), 0, 'télétravail : pas une absence');
  // Limité aux arrêts : 3 semaines de congés payés ne comptent pas ; maladie puis maternité s'enchaînent.
  const L = ['maladie', 'maternite'];
  const abs2 = [
    { collab: 'm', type: 'conges', du: '2026-12-01', au: '2026-12-21' },
    { collab: 'm', type: 'maladie', du: '2027-02-01', au: '2027-02-12' },
    { collab: 'm', type: 'maternite', du: '2027-02-15', au: '2027-06-04' },
  ];
  assert.equal(dureeAbsenceContinue(abs2, 'm', '2026-12-10', ouvre, L), 0);
  assert.equal(dureeAbsenceContinue(abs2, 'm', '2027-02-03', ouvre, L), 124, '1er févr. → 4 juin');
});

test('obligation mensuelle abandonnée pour arrêt : « non dû » au lieu de « en retard »', () => {
  const equipe = [{ id: 'm', prenom: 'M', nom: 'X', entree: '2015-01-01', actif: true }];
  const ob = DEFAUT_OBLIGATIONS.filter(o => o.id === 'mensuel');
  const taches = [
    T('n', '2026-11-05', '14:30', '15:15', { oblig: 'mensuel', collabs: ['m'], statut: 'fait' }),
    T('d', '2026-12-28', '14:30', '15:15', { oblig: 'mensuel', collabs: ['m'], statut: 'annule', nonDu: true }),
  ];
  const r = echeancier({ obligations: ob, taches, equipe, today: '2026-12-29' })[0];
  assert.equal(r.etat, 'nondu');
  assert.equal(r.echeance, '2027-01-28');
  // Le mois suivant redevient dû normalement.
  assert.equal(echeancier({ obligations: ob, taches, equipe, today: '2027-01-25' })[0].etat, 'aplanifier');
  // Une simple annulation (sans arrêt) ne couvre pas la période : en retard.
  const sansArret = taches.map(t => ({ ...t, nonDu: undefined }));
  assert.equal(echeancier({ obligations: ob, taches: sansArret, equipe, today: '2026-12-29' })[0].etat, 'retard');
});

// ---------- Absences répétées et sans fin (fusion du back office) ----------
const absRep = extra => ({ collab: 'a', type: 'tempspartiel', statut: 'validee', portionDebut: 'journee', portionFin: 'journee', ...extra });
test('absence répétée chaque mercredi après-midi, sans date de fin', () => {
  const l = [absRep({ du: '2026-10-07', au: '', portionDebut: 'apresmidi', portionFin: 'apresmidi', rec: { freq: 'hebdo', jours: [2], tous: 1 } })];
  assert.equal(absencesLe(l, '2026-10-14')[0].portion, 'apresmidi');
  assert.equal(absencesLe(l, '2026-10-15').length, 0);
  assert.equal(absencesLe(l, '2027-06-02').length, 1);
});
test('absence répétée une semaine sur deux, avec date de fin', () => {
  const l = [absRep({ du: '2026-10-05', au: '2026-11-30', rec: { freq: 'hebdo', jours: [0], tous: 2 } })];
  assert.equal(absencesLe(l, '2026-10-12').length, 0);
  assert.equal(absencesLe(l, '2026-10-19').length, 1);
  assert.equal(absencesLe(l, '2026-12-14').length, 0);
});
test('absence répétée mensuelle : dernier vendredi', () => {
  const l = [absRep({ du: '2026-10-01', au: '', rec: { freq: 'mensuel', rang: 5, jour: 4 } })];
  assert.equal(absencesLe(l, '2026-10-30').length, 1);
  assert.equal(absencesLe(l, '2026-10-23').length, 0);
});
test('absence sans fin', () => {
  const l = [absRep({ type: 'maladie', du: '2026-10-05', au: '', sansFin: true })];
  assert.equal(absencesLe(l, '2028-01-03').length, 1);
});
test('absence sans date de fin ni répétition : un seul jour (inchangé)', () => {
  const l = [absRep({ type: 'conges', du: '2026-10-05', au: '' })];
  assert.equal(absencesLe(l, '2026-10-05').length, 1);
  assert.equal(absencesLe(l, '2026-10-06').length, 0);
});
test('durée d’absence continue : un arrêt sans fin est un long arrêt', () => {
  const abs = [{ collab: 'm', type: 'maladie', statut: 'validee', du: '2026-12-07', au: '', sansFin: true }];
  assert.ok(dureeAbsenceContinue(abs, 'm', '2026-12-10', () => true, ['maladie']) >= 365);
});
test('durée d’absence continue : une absence répétée n’est pas un arrêt continu', () => {
  const abs = [{ collab: 'm', type: 'maladie', statut: 'validee', du: '2026-12-02', au: '', rec: { freq: 'hebdo', jours: [2], tous: 1 } }];
  assert.equal(dureeAbsenceContinue(abs, 'm', '2026-12-09', () => true, ['maladie']), 0);
});

test('back office : emptyData contient les collections du back office', () => {
  const cles = Object.keys(emptyData());
  for (const c of ['boTaches', 'boAffectations', 'boOrdres', 'boCalendrier', 'boJournal']) assert.ok(cles.includes(c), c);
});

test('back office : merge fusionne boJournal élément par élément', () => {
  const a = { boJournal: { '2026-12-14': { note: 'ancienne', _t: 1 }, '2026-12-15': { note: 'seul A', _t: 1 } } };
  const b = { boJournal: { '2026-12-14': { note: 'récente', _t: 2 } } };
  const m = merge(a, b);
  assert.equal(m.boJournal['2026-12-14'].note, 'récente');
  assert.equal(m.boJournal['2026-12-15'].note, 'seul A');
});

test('back office : réglages par défaut', () => {
  const b = DEFAUT_REGLAGES.backoffice;
  assert.equal(b.parJour, 1);
  assert.equal(b.bureauxRythme, 'semaine');
  assert.equal(b.pasDeSuite, true);
  assert.deepEqual(b.correspondance, {});
  assert.deepEqual(DEFAUT_TACHES_BO.map(t => [t.id, t.creneau, t.ordre]),
    [['t_mails', 'matin', 1], ['t_alertes', 'matin', 2], ['t_perso', 'matin', 3], ['t_appels', 'apresmidi', 4]]);
});

test('ics : une absence sans fin s’arrête à l’horizon', () => {
  const ics = buildIcs({ insts: [], equipe: [{ id: 'a', prenom: 'Léa', nom: 'Martin' }], fin: '2027-02-07',
    absences: [{ id: 'x', collab: 'a', du: '2026-12-14', au: '', sansFin: true, statut: 'validee' }] });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 1);
  assert.match(ics, /DTEND;VALUE=DATE:20270208/);
});

test('ics : une absence répétée exporte un évènement par jour', () => {
  const ics = buildIcs({ insts: [], equipe: [{ id: 'a', prenom: 'Léa', nom: 'Martin' }], fin: '2027-01-06',
    absences: [{ id: 'x', collab: 'a', du: '2026-12-16', au: '', portionDebut: 'apresmidi', portionFin: 'apresmidi', statut: 'validee', rec: { freq: 'hebdo', jours: [2], tous: 1 } }] });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 4);
  for (const d of ['20261216', '20261223', '20261230', '20270106']) assert.match(ics, new RegExp(`UID:abs-x-${d}@agencemanager`));
});

test('ics : une absence sans fin qui commence après l’horizon n’est pas exportée', () => {
  const ics = buildIcs({ insts: [], equipe: [{ id: 'a', prenom: 'Léa', nom: 'Martin' }], fin: '2027-04-12',
    absences: [{ id: 'x', collab: 'a', du: '2027-08-01', au: '', sansFin: true, statut: 'validee' }] });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 0);
});

test('prochaineOccurrence : premier jour d’une absence répétée dans la période', () => {
  const rep = { id: 'r', collab: 'a', du: '2026-11-04', au: '', portionDebut: 'journee', statut: 'validee', rec: { freq: 'hebdo', jours: [2], tous: 1 } };
  assert.equal(prochaineOccurrence(rep, '2026-12-15', '2026-12-20'), '2026-12-16');
  assert.equal(prochaineOccurrence(rep, '2026-12-17', '2026-12-20'), null);
  const simple = { id: 's', collab: 'a', du: '2026-12-10', au: '2026-12-18', statut: 'validee' };
  assert.equal(prochaineOccurrence(simple, '2026-12-15', '2026-12-20'), '2026-12-15');
});

test('store.lot : une seule émission pour plusieurs écritures', () => {
  const s = new Store(); let n = 0; s.onChange(() => n++);
  s.lot(() => { s.put('absences', { id: 'a', du: '2026-12-01' }); s.put('absences', { id: 'b', du: '2026-12-02' }); });
  assert.equal(n, 1); assert.equal(s.list('absences').length, 2);
});

test('store.lot : émet même si la fonction lève, et l’erreur remonte', () => {
  const s = new Store(); let n = 0; s.onChange(() => n++);
  assert.throws(() => s.lot(() => { s.put('absences', { id: 'a', du: '2026-12-01' }); throw new Error('x'); }), /x/);
  assert.equal(n, 1);
  s.put('absences', { id: 'b', du: '2026-12-02' });
  assert.equal(n, 2);
});
