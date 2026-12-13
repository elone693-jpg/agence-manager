// Vérifie le cache hors ligne (sw.js) avant une mise en ligne :
//  1. chaque fichier de l'app est dans la liste FICHIERS (sinon il manque hors ligne) ;
//  2. si un fichier de l'app a changé depuis BASE, VERSION a changé aussi (sinon les appareils
//     gardent l'ancienne version : c'est arrivé avec le type « Maternité ») ;
//  3. la version affichée par l'app (js/app.js) est celle du cache (restée à 1.7.1 pendant huit versions).
// Usage : node scripts/verifier-cache.mjs [BASE]   (BASE = commit de comparaison, facultatif)

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const racine = new URL('..', import.meta.url).pathname;
const sw = readFileSync(join(racine, 'sw.js'), 'utf8');
const version = src => src.match(/const VERSION = '([^']+)'/)?.[1];
const fichiers = new Set([...(sw.match(/const FICHIERS = \[([\s\S]*?)\];/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map(m => m[1]));
const erreurs = [];

const lister = dossier => readdirSync(join(racine, dossier)).flatMap(n => {
  const p = `${dossier}/${n}`;
  return statSync(join(racine, p)).isDirectory() ? lister(p) : [p];
});
const app = [...lister('js'), ...lister('css'), ...lister('icons'), 'index.html', 'manifest.webmanifest']
  .filter(f => !f.endsWith('.md'));
for (const f of app) if (!fichiers.has(f)) erreurs.push(`${f} n’est pas dans la liste FICHIERS de sw.js`);
for (const f of fichiers) if (f !== './' && !app.includes(f)) erreurs.push(`${f} est dans FICHIERS mais n’existe pas`);

const affichee = version(readFileSync(join(racine, 'js/app.js'), 'utf8'));
if (`am-${affichee}` !== version(sw)) erreurs.push(`Version affichée par l’app (js/app.js : ${affichee}) différente de celle du cache (sw.js : ${version(sw)})`);

const base = process.argv[2];
if (base && !/^0+$/.test(base)) {
  const git = (...a) => execFileSync('git', a, { cwd: racine, encoding: 'utf8' });
  const changes = git('diff', '--name-only', base, 'HEAD').split('\n').filter(f => app.includes(f));
  const avant = version(git('show', `${base}:sw.js`));
  if (changes.length && avant === version(sw)) {
    erreurs.push(`Fichiers de l’app modifiés (${changes.slice(0, 5).join(', ')}${changes.length > 5 ? '…' : ''}) sans changer VERSION dans sw.js (toujours ${avant})`);
  }
}

if (erreurs.length) {
  console.error(`Cache hors ligne : ${erreurs.length} problème(s)\n - ${erreurs.join('\n - ')}`);
  process.exit(1);
}
console.log(`Cache hors ligne OK : ${app.length} fichiers, version ${version(sw)}`);
