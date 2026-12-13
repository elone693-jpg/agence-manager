import { test } from 'node:test';
import assert from 'node:assert/strict';
import { occurrencesAReplanifier, deplacerOccurrence } from '../js/core/recurrentes.js';
import { instances } from '../js/core/agenda.js';
import { isOuvre, configurerFeries } from '../js/core/dates.js';

configurerFeries({ territoire: 'guadeloupe' });
// Point hebdo chaque lundi 9 h – 10 h à partir du lundi 7 décembre 2026 (puis 14, 21, 28).
const hebdo = (extra = {}) => ({ id: 'ph', titre: 'Point hebdo', date: '2026-12-07', debut: '09:00', fin: '10:00', collabs: [], rec: { freq: 'hebdo' }, ...extra });
const absDu = (jours, portion = 'journee') => d => (jours.includes(d) ? portion : null);
const plageJours = (a, b) => { const out = []; for (let d = new Date(a); d <= new Date(b); d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; };
const o = (extra = {}) => ({ depuis: '2026-12-01', jusqua: '2026-12-31', absence: () => null, absenceManager: () => null, estOuvre: isOuvre, occupe: () => [], ...extra });

test('congé du manager un lundi : le point hebdo passe au mardi', () => {
  const r = occurrencesAReplanifier([hebdo()], o({ absenceManager: absDu(['2026-12-14']) }));
  assert.equal(r.length, 1);
  assert.equal(r[0].date, '2026-12-14');
  assert.equal(r[0].proposition.date, '2026-12-15');
  assert.match(r[0].raison, /vous êtes absent/);
});

test('semaine entière de congé : le vendredi d’avant, jamais au-delà de l’occurrence suivante', () => {
  const r = occurrencesAReplanifier([hebdo()], o({ absenceManager: absDu(plageJours('2026-12-14', '2026-12-18')) }));
  assert.equal(r[0].proposition.date, '2026-12-11');
  assert.deepEqual(r[0].bornes, ['2026-12-08', '2026-12-20']);
});

test('absence du matin et point à 14 h : pas de conflit', () => {
  const r = occurrencesAReplanifier([hebdo({ debut: '14:00', fin: '15:00' })], o({ absenceManager: absDu(['2026-12-14'], 'matin') }));
  assert.equal(r.length, 0);
});

test('réunion d’équipe : une seule absence ne la déplace pas, toute l’équipe absente oui', () => {
  const t = hebdo({ collabs: ['lea', 'bastien'] });
  assert.equal(occurrencesAReplanifier([t], o({ absence: (c, d) => (c === 'lea' && d === '2026-12-14' ? 'journee' : null) })).length, 0);
  const r = occurrencesAReplanifier([t], o({ absence: (c, d) => (d === '2026-12-14' ? 'journee' : null) }));
  assert.equal(r.length, 1);
  assert.match(r[0].raison, /toute l’équipe/);
});

test('entretien individuel répété : collaborateur absent, nouvelle date où il est là', () => {
  const t = hebdo({ collabs: ['lea'] });
  const r = occurrencesAReplanifier([t], o({ absence: (c, d) => absDu(['2026-12-14', '2026-12-15'])(d) }));
  assert.equal(r[0].proposition.date, '2026-12-16');
  assert.match(r[0].raison, /absent\(e\) toute la journée/);
});

test('créneau déjà pris le mardi : le mercredi', () => {
  const r = occurrencesAReplanifier([hebdo()], o({ absenceManager: absDu(['2026-12-14']), occupe: d => (d === '2026-12-15' ? [[540, 600]] : []) }));
  assert.equal(r[0].proposition.date, '2026-12-16');
});

test('aucune date libre entre les deux occurrences voisines : pas de proposition', () => {
  const r = occurrencesAReplanifier([hebdo()], o({ absenceManager: absDu(plageJours('2026-12-08', '2026-12-20')) }));
  assert.equal(r[0].proposition, null);
});

test('jamais avant demain, et occurrences faites ou annulées ignorées', () => {
  const t = hebdo({ occ: { '2026-12-21': { statut: 'fait' }, '2026-12-28': { annule: true } } });
  const abs = absDu(['2026-12-14', '2026-12-21', '2026-12-28']);
  const r = occurrencesAReplanifier([t], o({ depuis: '2026-12-14', absenceManager: abs }));
  assert.deepEqual(r.map(x => x.date), ['2026-12-14']);
  assert.equal(r[0].proposition.date, '2026-12-15', 'le vendredi 11 est passé');
});

test('tâche sans horaire : seule une absence d’une journée la gêne', () => {
  const t = hebdo({ debut: '', fin: '' });
  assert.equal(occurrencesAReplanifier([t], o({ absenceManager: absDu(['2026-12-14'], 'apresmidi') })).length, 0);
  assert.equal(occurrencesAReplanifier([t], o({ absenceManager: absDu(['2026-12-14']) })).length, 1);
});

test('série mensuelle : la date peut glisser jusqu’à la veille de l’occurrence suivante', () => {
  const t = hebdo({ rec: { freq: 'mensuel' } });
  const r = occurrencesAReplanifier([t], o({ depuis: '2026-12-08', jusqua: '2027-01-31', absenceManager: absDu(plageJours('2027-01-04', '2027-01-08')) }));
  assert.equal(r[0].date, '2027-01-07');
  assert.equal(r[0].proposition.date, '2027-01-11', 'lundi 11 janv. (4 jours après) plutôt que jeudi 31 déc. (7 jours avant, 1er janv. férié)');
  assert.deepEqual(r[0].bornes, ['2026-12-08', '2027-02-06']);
});

test('déplacer une occurrence : annulée dans la série, recréée seule à la nouvelle date', () => {
  const t = hebdo({ _t: 5, occ: { '2026-12-07': { statut: 'fait' } } });
  const { occ, tache } = deplacerOccurrence(t, '2026-12-14', '2026-12-15');
  assert.deepEqual(occ['2026-12-14'], { annule: true, deplaceAu: '2026-12-15' });
  assert.deepEqual(occ['2026-12-07'], { statut: 'fait' });
  assert.equal(tache.date, '2026-12-15');
  assert.equal(tache.serie, 'ph');
  assert.ok(!tache.rec && !tache.id && !tache.occ && !tache._t);
  const vues = instances([{ ...t, occ }, { ...tache, id: 'n1' }], '2026-12-14', '2026-12-15');
  assert.deepEqual(vues.map(i => [i.date, i.recurrent]), [['2026-12-15', false]]);
});
