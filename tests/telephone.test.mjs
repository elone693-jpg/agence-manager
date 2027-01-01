process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Store, merge, sameData } from '../js/core/store.js';
import { lireTelephone, appliquerOps, planRdv, avecChamps, nouvelOrdre, contenuCanal, estCanal, TITRE_CANAL, LIMITE_CORPS } from '../js/core/telephone.js';
import { estImportAgenda } from '../js/core/agendaIphone.js';
import { GitHubSync } from '../js/sync/github.js';

const partage = f => readFileSync(new URL(`../android/format/src/test/resources/${f}`, import.meta.url), 'utf8');
const H = 3600000, T0 = Date.parse('2027-01-11T08:00:00Z');
const base = (o = {}) => ({ titre: 'Point', cat: 'admin', date: '2027-01-12', debut: '09:00', fin: '10:00', collabs: [], statut: 'afaire', prio: 'normale', notes: 'privé', ...o });
function banc(taches) {
  let t = T0; const s = new Store(undefined, () => t);
  for (const [id, x] of Object.entries(taches)) s.put('taches', { id, ...x });
  return { s, avance: n => { t += n * H; }, op: (...ops) => appliquerOps(s, { dev: 'abcdef', ops: ops.map((o, i) => ({ n: i + 1, t: T0 + H, ...o })) }, 0, { aujourdhui: '2027-01-11', analyse: () => ({ cat: 'suivi', collabs: ['c1'] }) }) };
}
const blocs = s => JSON.parse(contenuCanal({ taches: s.list('taches'), commandes: [], tel: { dev: 'abcdef' }, tz: 'Europe/Paris', aujourdhui: '2027-01-11' }).split('\n')[1]).ev;

test('message du téléphone (fichier partagé avec Android) : lu en entier', () => {
  const texte = partage('message-telephone.txt'), m = lireTelephone(texte);
  assert.ok(estImportAgenda('Agenda', texte));
  assert.deepEqual([m.dev, m.canal, m.du, m.au], ['abc123def456', 12, '2027-01-11', '2027-03-12']);
  assert.deepEqual(m.rdv.map(r => [r.id, r.modifiable, r.titre, r.date, r.debut, r.fin, r.journee, r.jusqu ?? null]), [
    ['rdv-42', true, 'Comité | budget "2027"', '2027-01-12', '09:00', '10:30', false, null],
    ['rdv-43@1799884800000', false, 'Séminaire', '2027-01-14', '', '', true, '2027-01-15']]);
  assert.deepEqual(m.ops.map(o => [o.n, o.type]), [[3, 'creer'], [4, 'modifier'], [5, 'supprimer']]);
  assert.deepEqual(m.fait, [{ id: 'o1', erreur: '' }, { id: 'o2', erreur: 'il a des invités' }]);
});

test('message abîmé ou piégé : refusé, ou champs fautifs écartés', () => {
  for (const x of ['', '#AGENDA\n2027|…', '#TEL {', '#TEL {"v":1}', '#TEL null']) assert.equal(lireTelephone(x), null);
  const m = lireTelephone(`#TEL ${JSON.stringify({ v: 1, dev: 'abcdef', canal: 1, h: 'x', du: '2027-01-01', au: '2027-02-01',
    rdv: [{ r: '"><img>', t: 'x', d: '2027-01-02' }, { r: '1', t: 'x', d: 'hier' }, null],
    ops: [{ n: 1, t: 1, type: 'creer', c: { t: 'x' } }, { n: -1, t: 1, type: 'supprimer', k: 'a' }, { n: 2, t: 1, type: 'effacerTout' }, { n: 3, t: 1, type: 'modifier', k: 'a', c: { d: '2027-01-02', h: '99:00' } }] })}`);
  assert.deepEqual(m.rdv, []);
  assert.deepEqual(m.ops, [{ n: 3, t: 1, type: 'modifier', k: 'a', c: { d: '2027-01-02', h: '', f: '' } }]);
});

test('issue écrite pour le téléphone : conforme au fichier partagé, sans notes ni participants', () => {
  const { s } = banc({ t1: base({ titre: 'Point équipe', statut: 'fait', collabs: ['c1'] }), t3: base({ titre: 'Visas', date: '2027-01-20', debut: '', fin: '' }), t4: base({ statut: 'annule' }), t5: base({ date: '' }) });
  const corps = contenuCanal({ taches: s.list('taches'), commandes: [{ id: 'o3', ref: '42', type: 'modifier', c: { t: 'Banque' } }], tel: { dev: 'abc123def456', recu: 5, vu: 'ff' }, tz: 'Europe/Paris', aujourdhui: '2027-01-11' });
  assert.equal(corps, partage('message-canal.txt').trimEnd());
});

test('création : catégorie reconnue, une seule fois même lue par deux appareils', () => {
  const op = { type: 'creer', c: { t: 'Visas', d: '2027-01-20', h: '14:00', f: '15:00', n: 'salle' } };
  const a = banc({}), b = banc({});
  assert.equal(a.op(op), 1); assert.equal(a.op(op), 0); b.op(op);
  const f = merge(a.s.data, b.s.data);
  assert.ok(sameData(f.taches, a.s.data.taches));
  const t = a.s.list('taches')[0];
  assert.deepEqual([t.id, t.titre, t.cat, t.debut, t.fin, t.notes, t.collabs], ['tel-abcdef-1', 'Visas', 'suivi', '14:00', '15:00', 'salle', ['c1']]);
});

test('modification : date, heures, titre, fait ; les notes restent', () => {
  const { s, op } = banc({ a: base() });
  op({ type: 'modifier', k: 'a', c: { t: 'Point 2', d: '2027-01-14', h: '11:00', f: '11:30', s: true } });
  const t = s.get('taches', 'a');
  assert.deepEqual([t.titre, t.date, t.debut, t.fin, t.statut, t.faitLe, t.notes], ['Point 2', '2027-01-14', '11:00', '11:30', 'fait', '2027-01-11', 'privé']);
  op({ n: 2, type: 'modifier', k: 'a', c: { d: '2027-01-14', h: '11:00', f: '12:00' } });
  assert.equal(s.get('taches', 'a').fin, '12:00');
});

test('conflit : la modification la plus récente gagne, champ par champ', () => {
  const { s, op, avance } = banc({ a: base() });
  avance(2); s.patch('taches', 'a', { titre: 'Changé après sur le Mac' });
  op({ type: 'modifier', k: 'a', c: { t: 'Titre du téléphone', d: '2027-01-15', h: '09:00', f: '10:00' } });
  assert.deepEqual([s.get('taches', 'a').titre, s.get('taches', 'a').date], ['Changé après sur le Mac', '2027-01-15']);
  op({ n: 2, type: 'supprimer', k: 'a' });
  assert.ok(s.get('taches', 'a'), 'une tâche modifiée après la suppression est gardée');
});

test('tâche répétée : seule l’occurrence touchée change', () => {
  const { s, op } = banc({ r: base({ rec: { freq: 'hebdo' } }) });
  op({ type: 'modifier', k: 'r@2027-01-19', c: { d: '2027-01-20', h: '15:00', f: '16:00' } }, { type: 'supprimer', k: 'r@2027-01-26' }, { type: 'modifier', k: 'r@2027-02-02', c: { s: true } });
  const v = Object.fromEntries(blocs(s).map(e => [e.k, e]));
  assert.ok(v['r@2027-01-12'] && !v['r@2027-01-19'] && !v['r@2027-01-26'] && v['r@2027-02-02'].s === 1 && v['r@2027-02-09'].h === '09:00');
  assert.deepEqual([v['tel-abcdef-1'].d, v['tel-abcdef-1'].h], ['2027-01-20', '15:00']);
});

test('tâche sur plusieurs jours : déplacer un bloc déplace tout, supprimer le 2e jour la raccourcit', () => {
  const { s, op } = banc({ m: base({ au: '2027-01-13' }) });
  op({ type: 'modifier', k: 'm#2027-01-13', c: { d: '2027-01-15', h: '09:00', f: '10:00' } });
  assert.deepEqual([s.get('taches', 'm').date, s.get('taches', 'm').au], ['2027-01-14', '2027-01-15']);
  op({ n: 2, type: 'supprimer', k: 'm#2027-01-15' });
  assert.deepEqual([s.get('taches', 'm').date, s.get('taches', 'm').au], ['2027-01-14', undefined]);
});

test('répétition créée sur le téléphone ; changement déjà reçu ou tâche disparue ignorés', () => {
  const { s, op } = banc({});
  op({ type: 'creer', c: { t: 'Hebdo', d: '2027-01-12', h: '09:00', f: '10:00', r: { freq: 'hebdo', jusqu: '2027-02-02' } } }, { type: 'supprimer', k: 'inconnue' });
  assert.deepEqual(blocs(s).map(e => e.d), ['2027-01-12', '2027-01-19', '2027-01-26', '2027-02-02']);
  assert.equal(appliquerOps(s, { dev: 'abcdef', ops: [{ n: 1, t: T0, type: 'creer', c: { t: 'x', d: '2027-01-12' } }] }, 1, { aujourdhui: '2027-01-11' }), 0);
});

test('rendez-vous : instantané de la période, ordre en attente prioritaire', () => {
  const r = (ref, o = {}) => ({ id: `rdv-${ref}`, ref, modifiable: true, calendrier: 'Pro', titre: 'R', date: '2027-01-12', debut: '09:00', fin: '10:00', journee: false, ...o });
  const avant = [r('1'), r('2'), { id: 'rdv-ancien', titre: 'V1', date: '2027-01-13' }, r('9', { date: '2027-01-01' })];
  const snap = { rdv: [r('1'), r('2', { date: '2027-01-14' }), r('3')], du: '2027-01-11', au: '2027-03-12' };
  let p = planRdv(avant, snap, []);
  assert.deepEqual([p.ecrire.map(x => x.id), p.supprimer], [['rdv-2', 'rdv-3'], ['rdv-ancien']]);
  p = planRdv([avecChamps(r('1'), { t: 'Changé' })], snap, [{ ref: '1', type: 'modifier', c: { t: 'Changé' } }, { ref: '3', type: 'supprimer' }]);
  assert.deepEqual(p.ecrire.map(x => x.id), ['rdv-2']);
  const { ordre, remplace } = nouvelOrdre([{ id: 'o1', ref: '1', type: 'modifier', c: { t: 'Changé' } }], '1', 'modifier', { d: '2027-01-15', h: '', f: '' });
  assert.deepEqual([ordre.c, remplace], [{ t: 'Changé', d: '2027-01-15', h: '', f: '' }, ['o1']]);
});

test('trop de tâches : coupé à une journée entière, sous la limite de GitHub', () => {
  const { s } = banc(Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`t${i}`, base({ titre: `Tâche numéro ${i}`, date: `2027-0${1 + (i % 9)}-15` })])));
  const c = contenuCanal({ taches: s.list('taches'), commandes: [], tel: { dev: 'abcdef' }, tz: 'Europe/Paris', aujourdhui: '2027-01-11' });
  const o = JSON.parse(c.split('\n')[1]);
  assert.ok(c.length <= LIMITE_CORPS + 50); assert.ok(o.ev.length > 100 && o.ev.every(e => e.d <= o.au));
});

test('issue du téléphone : jamais prise pour une dictée, récrite seulement si elle change, titre contrôlé', async () => {
  assert.ok(estCanal(TITRE_CANAL)); assert.ok(!estImportAgenda(TITRE_CANAL, '#CANAL'));
  const appels = []; const issues = { 7: { title: TITRE_CANAL, body: '#CANAL' }, 8: { title: 'Dictée', body: 'x' } };
  const gh = new GitHubSync({ owner: 'o', repo: 'r', token: 't' }, async (url, { method, body }) => {
    const n = /issues\/(\d+)$/.exec(url)?.[1]; appels.push(method);
    if (method === 'PATCH') Object.assign(issues[n], JSON.parse(body));
    const json = n ? issues[n] : [{ number: 7, ...issues[7] }, { number: 8, ...issues[8] }];
    return { ok: !!json, status: json ? 200 : 404, json: async () => json };
  });
  assert.deepEqual((await gh.dictees()).map(d => d.numero), [8]);
  assert.equal(await gh.publierCanal(7, 'A'), true); assert.equal(await gh.publierCanal(7, 'A'), false);
  assert.equal(await gh.publierCanal(8, 'A'), false); assert.equal(await gh.publierCanal(9, 'A'), false);
  assert.equal(issues[8].body, 'x'); assert.equal(appels.filter(m => m === 'PATCH').length, 1);
});
