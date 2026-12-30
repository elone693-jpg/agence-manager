// Failles corrigées en 1.23.1 : chacune a été reproduite avant correction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { assainir, merge, Store, emptyData } from '../js/core/store.js';
import { lireJumelage } from '../js/sync/jumelage.js';
import { GitHubSync } from '../js/sync/github.js';
import { buildIcs } from '../js/core/ics.js';

test('fusion : un fichier piégé ne modifie pas Object.prototype', () => {
  const piege = t => JSON.parse(`{"taches":{"a":{"titre":"x${t}","_t":${t},"__proto__":{"pollue":1},"constructor":{"pollue":1}},"__proto__":{"titre":"y","_t":1}},"__proto__":{"b":{"_t":1}}}`);
  const f = merge(piege(1), piege(2));
  assert.equal({}.pollue, undefined);
  assert.equal(f.taches.a.titre, 'x2');
  assert.equal(Object.getPrototypeOf(f), Object.prototype);
  assert.equal(Object.getPrototypeOf(f.taches), Object.prototype);
});

test('assainir : identifiants HTML et clés dangereuses écartés, données normales intactes', () => {
  const s = new Store(emptyData(0));
  s.put('taches', { id: 'tache:1', titre: '<b>gardé, échappé à l’affichage</b>', notes: 'é "x"' });
  const d = JSON.parse(JSON.stringify(s.data));
  assert.deepEqual(assainir(d), d);
  d.memos['"><img src=x onerror=1>'] = { texte: 'x', _t: 1 };
  d.memos.m = JSON.parse('{"texte":"ok","_t":1,"x":[{"__proto__":{"a":1}}]}');
  assert.deepEqual(Object.keys(assainir(d).memos), ['m']);
  assert.equal(assainir(d).memos.m.x[0].a, undefined);
  for (const mauvais of [null, [], 'x', 3]) assert.throws(() => assainir(mauvais));
});

test('jumelage : compte, dépôt et clé limités aux caractères de GitHub', () => {
  const code = o => `#/jumeler?c=${Buffer.from(JSON.stringify({ v: 1, o: 'moi', r: 'depot', t: 'github_pat_x', ...o })).toString('base64url')}`;
  assert.deepEqual(lireJumelage(code({})), { owner: 'moi', repo: 'depot', token: 'github_pat_x' });
  for (const o of [{ o: 'a/b' }, { r: '..' }, { r: '../autre' }, { r: 'x?y' }, { t: 'a\nb' }, { o: '<b>' }]) assert.equal(lireJumelage(code(o)), null, JSON.stringify(o));
});

test('calendrier : suppression du gist, absent = déjà fait, refus signalé', async () => {
  const appel = status => { const vus = []; return { vus, s: new GitHubSync({ owner: 'o', repo: 'r', token: 't' }, async (u, o) => { vus.push(`${o.method} ${u}`); return { status, ok: status < 300, json: async () => ({}) }; }) }; };
  const a = appel(204); await a.s.supprimerCalendrier('g1');
  assert.deepEqual(a.vus, ['DELETE https://api.github.com/gists/g1']);
  await appel(404).s.supprimerCalendrier('g1');
  await assert.rejects(appel(403).s.supprimerCalendrier('g1'));
});

test('calendrier : aucun prénom ni nom dans les titres sans « noms complets », aucune ligne ajoutée', () => {
  const equipe = [{ id: 'a', prenom: 'Marc', nom: 'Petit' }, { id: 'b', prenom: 'Léa', nom: 'Martin' }];
  const inst = (titre, collabs, key = 'k1') => ({ key, date: '2027-01-05', debut: '10:00', fin: '11:00', statut: 'afaire', tache: { titre, collabs, _t: 1 } });
  const ics = (i, nomsComplets) => buildIcs({ insts: [i], equipe, nomsComplets, fuseau: 'Europe/Paris' });
  const titre = s => s.match(/SUMMARY:(.*)/)[1].trim();
  assert.equal(titre(ics(inst('Double écoute — Marc', ['a']))), 'Double écoute — M.P.');
  assert.equal(titre(ics(inst('Point Léa Martin et Marc', []))), 'Point L.M. et M.P.');
  assert.equal(titre(ics(inst('Marché du Marcheur', []))), 'Marché du Marcheur');
  assert.equal(titre(ics(inst('Double écoute — Marc', ['a']), true)), 'Double écoute — Marc');
  assert.ok(!/^ATTACH/m.test(ics(inst('x\rATTACH:y', [], 'k\r\nATTACH:z')).replace(/\r/g, '\n')));
});

test('bibliothèques : empreintes attendues, aucun script tiers en ligne', () => {
  const sha = f => createHash('sha256').update(readFileSync(`js/vendor/${f}`)).digest('hex');
  assert.equal(sha('jsQR.js'), 'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859');
  assert.equal(sha('qrcode.min.js'), '164fc2c1c9eaf0a03aa8dfdb855e82e41a5c6922fbad8bb3238116207e26bef7');
  assert.equal(sha('three.module.min.js'), '08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7');
  const sources = readdirSync('js', { recursive: true }).map(f => `js/${f}`.replaceAll('\\', '/')).filter(f => f.endsWith('.js') && !f.includes('/vendor/'));
  for (const f of [...sources, 'index.html']) assert.ok(!/(import\(|src=|from )\s*['"`]https?:/.test(readFileSync(f, 'utf8')), f);
});
