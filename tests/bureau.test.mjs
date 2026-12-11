// Réseau de l'app Mac : fetch() rejoué par curl, comme dans la fenêtre de l'artefact installé.
// Le « desktop » de Claude est simulé avec Node (exec + fs) ; le serveur est local.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { exec as execCb } from 'node:child_process';
import * as fsp from 'node:fs/promises';
import os from 'node:os';
import { fetchParCurl, citer } from '../js/ui/bureau.js';

const desktop = {
  os: { tmpdir: async () => os.tmpdir() },
  fs: {
    writeFile: (p, d, e) => fsp.writeFile(p, d, e),
    readFile: (p, e) => fsp.readFile(p, e),
    rm: (p, o) => fsp.rm(p, o),
  },
  childProcess: {
    exec: (cmd, { input, timeout }) => new Promise(res => {
      const c = execCb(cmd, { timeout }, (err, stdout, stderr) => res({ stdout, stderr, code: err ? (err.code ?? 1) : 0, signal: null, truncated: false }));
      c.stdin.end(input);
    }),
  },
};

function serveur() {
  return new Promise(ok => {
    const s = http.createServer((req, res) => {
      let corps = '';
      req.on('data', c => { corps += c; });
      req.on('end', () => {
        if (req.url === '/vide') { res.writeHead(204); return res.end(); }
        if (req.url === '/absent') { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"message":"Not Found"}'); }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ methode: req.method, auth: req.headers.authorization, accept: req.headers.accept, corps }));
      });
    }).listen(0, '127.0.0.1', () => ok(s));
  });
}

const restes = async () => (await fsp.readdir(os.tmpdir())).filter(f => f.startsWith('agence-manager-'));

test('citer : guillemets, barres obliques et sauts de ligne échappés pour curl', () => {
  assert.equal(citer('a"b\\c\nd'), '"a\\"b\\\\c\\nd"');
});

test('PUT avec corps JSON et en-têtes : transmis tels quels, réponse lisible, rien ne traîne', async () => {
  const s = await serveur();
  const avant = await restes();
  try {
    const corps = JSON.stringify({ message: 'Synchro « été » "guillemets" \\ fin\nligne 2', content: 'eyJhIjoxfQ==' });
    const res = await fetchParCurl(desktop, `http://127.0.0.1:${s.address().port}/repos/x/y/contents/donnees.json`, {
      method: 'PUT', body: corps,
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer jeton-de-test', 'Content-Type': 'application/json' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.ok, true);
    const json = await res.json();
    assert.equal(json.methode, 'PUT');
    assert.equal(json.auth, 'Bearer jeton-de-test');
    assert.equal(json.accept, 'application/vnd.github+json');
    assert.equal(json.corps, corps);
    assert.deepEqual(await restes(), avant);
  } finally { s.close(); }
});

test('404 et 204 : statut rendu comme fetch(), corps vide pour 204', async () => {
  const s = await serveur();
  try {
    const base = `http://127.0.0.1:${s.address().port}`;
    const absent = await fetchParCurl(desktop, `${base}/absent`);
    assert.equal(absent.status, 404);
    assert.equal((await absent.json()).message, 'Not Found');
    const vide = await fetchParCurl(desktop, `${base}/vide`, { method: 'PATCH', body: '{}' });
    assert.equal(vide.status, 204);
    assert.equal(await vide.text(), '');
  } finally { s.close(); }
});

test('serveur injoignable : erreur réseau, comme fetch()', async () => {
  await assert.rejects(() => fetchParCurl(desktop, 'http://127.0.0.1:9/'), TypeError);
});
