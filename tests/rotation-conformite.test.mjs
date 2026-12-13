// Conformité : le nouveau moteur (js/core/rotation.js), alimenté par les données converties (js/core/conversionBO.js),
// doit désigner exactement les mêmes personnes, matin et après-midi, que l'ancien outil « Rotation back office »
// (son index.html, copie conforme dans tests/fixtures), sur un scénario écrit et sur 200 jeux tirés au hasard.
// Une différence est un défaut du portage : on corrige le portage, jamais ce test ni l'ancien code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executerMoteur } from '../js/bo/moteur.js';
import { convertirBO } from '../js/core/conversionBO.js';
import { entreeRotation, calculerRotation } from '../js/core/rotation.js';
import { effectifs, planBureaux } from '../js/core/bureaux.js';
import { equite } from '../js/core/boStats.js';
import { addDays, mondayOf } from '../js/core/dates.js';

const ANCIEN = readFileSync('tests/fixtures/rotation-back-office.html', 'utf8');

function comparer(payload, from, to, { correspondance = {}, collabsAM = [] } = {}) {
  const ancien = executerMoteur(ANCIEN, payload, { today: from, from, to });
  const conv = convertirBO(payload, { correspondance, collabsAM });
  const nouveau = calculerRotation({ from, to, ...entreeRotation({ ...conv, boCalendrier: {}, moi: null }) });
  const id = x => correspondance[x] ?? `bo-${x}`;
  const diffs = [];
  for (const [d, a] of Object.entries(ancien)) {
    const n = nouveau[d];
    const attendu = { ferie: !!a.ferie, matin: a.matin.map(id), apresmidi: a.apresmidi.map(id) };
    const obtenu = n ? { ferie: !!n.ferie, matin: n.matin, apresmidi: n.apresmidi } : null;
    if (JSON.stringify(attendu) !== JSON.stringify(obtenu)) diffs.push({ date: d, ancien: attendu, nouveau: obtenu });
  }
  if (Object.keys(nouveau).length !== Object.keys(ancien).length) diffs.push({ date: '*', ancien: Object.keys(ancien).length, nouveau: Object.keys(nouveau).length });
  return diffs;
}
const payload = data => ({ app: 'rotation-back-office', data: { taches: {}, journal: {}, ordres: {}, affectations: {}, absences: {}, ...data } });

function scenario(parJour) {
  const m = (nom, ordre, extra = {}) => ({ nom, actif: true, debut: '', fin: '', ordre, ...extra });
  return payload({
    equipe: {
      lea: m('Léa', 1), bas: m('Bastien', 2, { eviter: [0] }), car: m('Carla', 3), dav: m('David', 4, { fin: '2026-12-31' }),
      eve: m('Ève', 5), nou: m('Nouveau', 6, { doublure: { tuteur: 'lea', jusqu: '2026-11-15' } }),
    },
    absences: {
      a1: { collab: 'car', du: '2026-10-12', au: '2026-10-16', type: 'conge', portion: 'journee' },
      a2: { collab: 'bas', du: '2026-10-20', au: '2026-10-20', type: 'rtt', portion: 'matin' },
      a3: { collab: 'eve', du: '2026-10-07', au: '', type: 'tempspartiel', portion: 'apresmidi', rec: { freq: 'hebdo', jours: [2], tous: 1 } },
      a4: { collab: 'lea', du: '2026-11-02', au: '2027-03-01', type: 'autre', portion: 'journee', rec: { freq: 'hebdo', jours: [4], tous: 2 } },
      a5: { collab: 'dav', du: '2026-10-01', au: '', type: 'formation', portion: 'journee', rec: { freq: 'mensuel', rang: 1, jour: 0 } },
      a6: { collab: 'car', du: '2027-02-01', au: '', type: 'maladie', portion: 'journee' },
      a7: { collab: 'bas', du: '2026-12-07', au: '2026-12-11', type: 'formation', portion: 'matin' },
    },
    affectations: {
      // échange qui traverse le 11 novembre (férié)
      '2026-11-09': { cells: { '2026-11-10': { ids: ['eve'], mode: 'echange' } } },
      '2026-10-26': { cells: { '2026-10-27': { ids: ['car'], mode: 'echange' } } },
      '2026-11-30': { cells: { '2026-12-01': { ids: ['lea'], mode: 'decale' } } },
    },
    ordres: { '2027-01-04': { depuis: '2027-01-04', ordre: ['eve', 'bas', 'lea'] } },
    reglages: { general: { debut: '2026-09-21', feries: true, parJour } },
  });
}

test('scénario écrit, une personne par jour, septembre 2026 à décembre 2027', () => {
  assert.deepEqual(comparer(scenario(1), '2026-09-21', '2027-12-31').slice(0, 3), []);
});
test('scénario écrit, deux personnes par jour', () => {
  assert.deepEqual(comparer(scenario(2), '2026-09-21', '2027-12-31').slice(0, 3), []);
});

// Générateur à graine fixe (mulberry32) : jeux reproductibles.
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function jeuAleatoire(graine) {
  const r = mulberry32(graine), ent = (a, b) => a + Math.floor(r() * (b - a + 1)), un = l => l[ent(0, l.length - 1)];
  const debut = '2026-09-21', jour = (a, b) => addDays(debut, ent(a, b));
  const n = ent(3, 8), ids = Array.from({ length: n }, (_, i) => `m${i}`);
  const equipe = {};
  for (const [i, id] of ids.entries()) {
    const m = { nom: un(['Ana', 'Ben', 'Cléo', 'Dan', 'Ève', 'Fab', 'Gil', 'Hugo']) + i, actif: r() > 0.1, debut: r() < 0.15 ? jour(0, 200) : '', fin: r() < 0.1 ? jour(100, 450) : '', ordre: r() < 0.2 ? un([1, 2, 3]) : i + 1 };
    if (r() < 0.25) m.eviter = [ent(0, 4)];
    if (i > 0 && r() < 0.15) m.doublure = { tuteur: un(ids.slice(0, i)), jusqu: jour(10, 120) };
    if (r() < 0.05) delete m.ordre;
    equipe[id] = m;
  }
  const absences = {};
  for (let k = 0, nb = ent(0, 25); k < nb; k++) {
    const du = jour(0, 430), forme = r(), portion = un(['journee', 'journee', 'matin', 'apresmidi']);
    const a = { collab: un(ids), du, type: un(['conge', 'rtt', 'maladie', 'formation', 'tempspartiel', 'autre']), portion };
    if (forme < 0.5) a.au = addDays(du, ent(0, 12));
    else if (forme < 0.6) a.au = '';
    else if (forme < 0.85) { a.au = r() < 0.5 ? '' : addDays(du, ent(14, 200)); a.rec = { freq: 'hebdo', jours: [ent(0, 4)], tous: un([1, 2]) }; }
    else { a.au = r() < 0.5 ? '' : addDays(du, ent(30, 300)); a.rec = { freq: 'mensuel', rang: ent(1, 5), jour: ent(0, 4) }; }
    absences[`a${k}`] = a;
  }
  const affectations = {};
  for (let k = 0, nb = ent(0, 6); k < nb; k++) {
    const d = jour(0, 430), lundi = addDays(d, -((new Date(`${d}T12:00`).getDay() + 6) % 7));
    (affectations[lundi] ??= { cells: {} }).cells[d] = { ids: [un(ids)], mode: un(['echange', 'decale']) };
  }
  const ordres = {};
  for (let k = 0, nb = ent(0, 2); k < nb; k++) { const d = jour(20, 400); ordres[d] = { depuis: d, ordre: [...ids].sort(() => r() - 0.5).slice(0, ent(1, n)) }; }
  const general = { debut, feries: r() > 0.1, parJour: un([1, 1, 1, 2]) };
  for (const k of ['pasDeSuite', 'lundiLundi', 'vendrediLundi']) if (r() < 0.3) general[k] = false;
  return payload({ equipe, absences, affectations, ordres, reglages: { general } });
}

test('200 jeux aléatoires sur 15 mois : aucune différence', () => {
  for (let g = 20261213; g < 20261213 + 200; g++) {
    const diffs = comparer(jeuAleatoire(g), '2026-09-21', '2027-12-17');
    assert.deepEqual(diffs.slice(0, 3), [], `graine ${g}`);
  }
});

// Jours à risque et bureaux : mêmes résultats que l'ancien effMap et l'ancien deskPlan.
function comparerExtras(payload, from, to) {
  const g = payload.data.reglages.general;
  const ancien = executerMoteur(ANCIEN, payload, { today: from, from, to, exporter: ['deskPlan', 'effMap'] });
  const e = entreeRotation({ ...convertirBO(payload, {}), boCalendrier: {}, moi: null });
  const debut = g.debut;
  const plan = calculerRotation({ from: mondayOf(debut < from ? debut : from), to, ...e });
  const bureaux = planBureaux(plan, e.equipe, { debut, rythme: g.bureauxRythme === 'jour' ? 'jour' : 'semaine', from });
  const eff = effectifs(calculerRotation({ from, to, ...e }), e.equipe, { seuil: g.seuil });
  const id = x => (x ? `bo-${x}` : x);
  const diffs = [];
  for (const [d, x] of Object.entries(ancien.deskPlan)) {
    const attendu = { desks: Object.fromEntries(Object.entries(x.desks).map(([k, v]) => [k, id(v)])), pool: x.pool, bo: id(x.bo), sans: x.sans.map(id), presents: x.presents };
    const n = bureaux[d];
    const obtenu = n && { desks: n.desks, pool: n.pool, bo: n.bo, sans: n.sans, presents: n.presents };
    if (JSON.stringify(attendu) !== JSON.stringify(obtenu)) diffs.push({ date: d, quoi: 'bureaux', ancien: attendu, nouveau: obtenu });
  }
  if (Object.keys(bureaux).length !== Object.keys(ancien.deskPlan).length) diffs.push({ quoi: 'bureaux', nb: [Object.keys(ancien.deskPlan).length, Object.keys(bureaux).length] });
  const resume = l => l.map(r => `${r.d}:${r.eff}:${r.level}`).join(' ');
  if (resume(ancien.effMap) !== resume(eff)) diffs.push({ quoi: 'effectifs' });
  return diffs;
}
test('bureaux et jours à risque, scénario écrit, rythme hebdomadaire et quotidien', () => {
  for (const rythme of ['semaine', 'jour']) {
    const p = scenario(1);
    Object.assign(p.data.reglages.general, { bureauxRythme: rythme, seuil: 4 });
    assert.deepEqual(comparerExtras(p, '2026-10-05', '2027-06-30').slice(0, 2), [], rythme);
  }
});
test('bureaux et jours à risque, 50 jeux aléatoires', () => {
  for (let g = 20261213; g < 20261213 + 50; g++) {
    const p = jeuAleatoire(g);
    Object.assign(p.data.reglages.general, { bureauxRythme: g % 2 ? 'jour' : 'semaine', seuil: (g % 4) + 1 });
    assert.deepEqual(comparerExtras(p, '2026-11-02', '2027-08-27').slice(0, 2), [], `graine ${g}`);
  }
});

// Chemin réel de la migration : membres reliés à des fiches AgenceManager existantes (identifiants différents,
// fiches actives côté agence même quand le membre est inactif dans le back office).
test('avec correspondance vers des fiches AgenceManager actives, membres inactifs compris', () => {
  for (let g = 20261213; g < 20261213 + 100; g++) {
    const p = jeuAleatoire(g);
    const ids = Object.keys(p.data.equipe);
    const correspondance = Object.fromEntries(ids.filter((_, i) => i % 3 !== 2).map(b => [b, `am-${b}`]));
    const collabsAM = Object.values(correspondance).map(id => ({ id, prenom: `P${id}`, nom: 'X', actif: true }));
    assert.deepEqual(comparer(p, '2026-09-21', '2027-06-30', { correspondance, collabsAM }).slice(0, 3), [], `graine ${g}`);
  }
});

// Équité : la formule de l'ancien vEquite appliquée au plan de l'ancien moteur, contre equite() sur le nouveau.
function equiteAncienne(plan, team) {
  const st = {}; team.forEach(c => { st[c.id] = { bo: 0, pres: 0, abs: 0 }; });
  const inRotation = (c, d) => c.actif && (!c.debut || c.debut <= d) && (!c.fin || c.fin >= d);
  for (const day of Object.values(plan)) {
    if (day.ferie) continue;
    for (const id of day.matin) if (st[id]) st[id].bo += 0.5;
    for (const id of day.apresmidi) if (st[id]) st[id].bo += 0.5;
    for (const c of team) if (inRotation(c, day.iso)) { const ab = day.absents.find(x => x.id === c.id); if (ab) { st[c.id].abs += ab.p === 'journee' ? 1 : 0.5; st[c.id].pres += ab.p === 'journee' ? 0 : 0.5; } else st[c.id].pres += 1; }
  }
  const rows = team.filter(c => st[c.id].pres || st[c.id].abs);
  const totalBo = rows.reduce((s, c) => s + st[c.id].bo, 0), totalPres = rows.reduce((s, c) => s + st[c.id].pres, 0);
  return rows.map(c => ({ id: `bo-${c.id}`, ...st[c.id], attendu: totalPres ? totalBo * st[c.id].pres / totalPres : 0 }));
}
test('équité identique à l’ancien outil sur 50 jeux aléatoires', () => {
  for (let g = 20261213; g < 20261213 + 50; g++) {
    const p = jeuAleatoire(g), from = '2026-10-05', to = '2027-03-26';
    const ancien = executerMoteur(ANCIEN, p, { today: from, from, to, exporter: ['plan'] }).plan;
    const team = Object.entries(p.data.equipe).map(([id, v]) => ({ id, ...v }));
    const e = entreeRotation({ ...convertirBO(p, {}), boCalendrier: {}, moi: null });
    const attendu = equiteAncienne(ancien, team).sort((a, b) => a.id.localeCompare(b.id));
    const obtenu = equite(calculerRotation({ from, to, ...e }), e.equipe).sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(obtenu, attendu, `graine ${g}`);
  }
});
