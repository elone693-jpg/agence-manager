// Rappel par mail de 17 h, porté depuis l'ancien outil (scripts/rappel.mjs) sur les données d'AgenceManager.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executerMoteur } from './fixtures/moteurAncien.mjs';
import { planReprise, ecrireReprise } from '../js/core/migrationBO.js';
import { Store } from '../js/core/store.js';
import { DEFAUT_TACHES_BO } from '../js/core/defaults.js';
import { addDays, dow } from '../js/core/dates.js';
import { composerRappel } from '../scripts/rappel.mjs';
import { scenario } from './fixtures/scenarioBO.mjs';

const ANCIEN = readFileSync('tests/fixtures/rotation-back-office.html', 'utf8');
const T0 = Date.parse('2026-12-14T09:00:00');

// Données d'AgenceManager après une reprise de l'ancien outil (scénario partagé), écrites le 14/12/2026.
function donnees(modifier) {
  let t = T0;
  const s = new Store(undefined, () => ++t);
  ecrireReprise(s, planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM: [], moi: null }),
    { quand: '2026-12-14T09:00', coupure: '2026-12-14', source: null });
  for (const x of DEFAUT_TACHES_BO) s.put('boTaches', x);
  modifier?.(s);
  return s.data;
}
const opts = { maintenant: T0 + 3600000 };

test('rappel : rien le week-end, rien sans reprise', () => {
  assert.deepEqual(composerRappel(donnees(), '2026-12-19', opts), { envoyer: false, raison: 'week-end' });
  const r = composerRappel(new Store().data, '2026-12-14', opts);
  assert.equal(r.envoyer, false);
  assert.match(r.raison, /reprise/);
});

test('rappel : lundi, vise demain, sujet et première ligne', () => {
  const r = composerRappel(donnees(), '2026-12-14', opts);
  assert.equal(r.envoyer, true);
  assert.equal(r.cible, '2026-12-15');
  assert.ok(r.qui.length >= 1);
  assert.match(r.sujet, /^Back office mardi 15 déc\. : /);
  assert.match(r.texte, /^Demain \(mardi 15 déc\.\), .+ (est|sont) de back office\./);
  assert.match(r.texte, /Programme :\n- Matin : Traitement des mails/);
  assert.doesNotMatch(r.texte, /ouvrez AgenceManager/);
});

test('rappel : vendredi vise lundi ; lendemain fermé par la direction, jour suivant', () => {
  const v = composerRappel(donnees(), '2026-12-18', opts);
  assert.equal(v.cible, '2026-12-21');
  assert.match(v.texte, /^Lundi 21 déc\., /);
  const f = composerRappel(donnees(s => s.put('boCalendrier', { id: '2026-12-15', etat: 'ferme', motif: 'Inventaire' })), '2026-12-14', opts);
  assert.equal(f.cible, '2026-12-16');
  // Férié de métropole : 24/12 jeudi → vendredi 25 férié → lundi 28.
  assert.equal(composerRappel(donnees(), '2026-12-24', opts).cible, '2026-12-28');
});

test('rappel : mêmes personnes que l’ancien outil, chaque jour ouvré d’octobre à janvier', () => {
  const ancien = executerMoteur(ANCIEN, scenario(1), { today: '2026-10-01', from: '2026-10-01', to: '2027-02-15' });
  const data = donnees(), ecarts = [];
  for (let d = '2026-10-01'; d <= '2027-01-31'; d = addDays(d, 1)) {
    if (dow(d) > 4) continue;
    const r = composerRappel(data, d, opts);
    const a = ancien[r.cible];
    const attendu = [...new Set([...a.matin, ...a.apresmidi])].map(x => `bo-${x}`);
    if (JSON.stringify(r.qui) !== JSON.stringify(attendu)) ecarts.push({ d, cible: r.cible, attendu, obtenu: r.qui });
  }
  assert.deepEqual(ecarts, []);
});

test('rappel : le manager n’est jamais désigné ; une absence demandée ne retire personne', () => {
  const base = composerRappel(donnees(), '2026-12-14', opts);
  const qui = base.qui[0];
  const sansMoi = composerRappel(donnees(s => s.patch('reglages', 'general', { moi: qui })), '2026-12-14', opts);
  assert.ok(!sansMoi.qui.includes(qui));
  const demandee = composerRappel(donnees(s => s.put('absences', { id: 'dm', collab: qui, du: '2026-12-15', au: '2026-12-15', type: 'conges', statut: 'demandee' })), '2026-12-14', opts);
  assert.deepEqual(demandee.qui, base.qui);
  const validee = composerRappel(donnees(s => s.put('absences', { id: 'dv', collab: qui, du: '2026-12-15', au: '2026-12-15', type: 'conges', statut: 'validee' })), '2026-12-14', opts);
  assert.ok(!validee.qui.includes(qui));
  assert.match(validee.texte, /Absents : .*/);
});

test('rappel : données anciennes signalées ; lien en dernière ligne', () => {
  const r = composerRappel(donnees(), '2026-12-21', { maintenant: T0 + 5 * 86400000, lien: 'https://exemple.test/am/' });
  assert.match(r.texte, /Aucune modification synchronisée depuis 5 jours : ouvrez AgenceManager/);
  assert.equal(r.texte.split('\n').at(-1), 'AgenceManager : https://exemple.test/am/');
});

// Ligne de commande : lancée par la tâche planifiée du Mac. Une sortie vide = un rappel perdu sans alerte.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const lancer = (args, env = {}) => JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...env } }));

test('ligne de commande : lancée par un chemin qui passe par un lien symbolique', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rappel-'));
  symlinkSync(resolve('.'), join(dir, 'lien'));
  writeFileSync(join(dir, 'd.json'), JSON.stringify(donnees()));
  const r = lancer([join(dir, 'lien', 'scripts', 'rappel.mjs'), join(dir, 'd.json'), '2026-12-18']);
  assert.equal(r.envoyer, true);
});

test('ligne de commande : dépôt illisible, repli sur la copie de l’app Mac, signalé', () => {
  const home = mkdtempSync(join(tmpdir(), 'rappel-home-'));
  mkdirSync(join(home, 'Library/Application Support/AgenceManager'), { recursive: true });
  writeFileSync(join(home, 'Library/Application Support/AgenceManager/donnees.json'), JSON.stringify(donnees()));
  const r = lancer(['scripts/rappel.mjs', 'github:x/y/donnees.json', '2026-12-18'], { GH_BIN: '/bin/false', HOME: home });
  assert.equal(r.envoyer, true);
  assert.match(r.texte, /copie enregistrée sur ce Mac/);
  const vide = lancer(['scripts/rappel.mjs', 'github:x/y/donnees.json', '2026-12-18'], { GH_BIN: '/bin/false', HOME: mkdtempSync(join(tmpdir(), 'rappel-vide-')) });
  assert.equal(vide.envoyer, false);
  assert.match(vide.raison, /illisible/);
});

test('rappel : une formation groupée (tâche « retirer du back office ») retire ses participants', () => {
  const qui = composerRappel(donnees(), '2026-12-14', opts).qui[0];
  const r = composerRappel(donnees(s => s.put('taches', { id: 'fg', titre: 'Formation', date: '2026-12-15', debut: '', fin: '', collabs: [qui], retireBO: true, statut: 'afaire' })), '2026-12-14', opts);
  assert.ok(!r.qui.includes(qui));
});
