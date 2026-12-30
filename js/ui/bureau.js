// Application Mac : la même page, publiée comme artefact Claude et installée depuis l'app Claude
// (« Installer comme app »), comme « Suivi des affaires ». Sur le site web, ce module ne fait rien.
//
// Dans un artefact, le cadre bloque le réseau vers GitHub. Dans la fenêtre de l'app installée,
// une fois « l'accès complet » accordé, ces appels passent par curl (macOS) : la synchro, le back
// office et le calendrier abonné marchent comme sur le web, sans toucher à leur logique.
// L'accès sert aussi à garder une copie des données sur le Mac et à enregistrer les exports.

import { assainir } from '../core/store.js';

const HOTES = /^https:\/\/(api\.github\.com|gist\.githubusercontent\.com|[\w-]+\.github\.io)\//;
export const SITE = 'https://elone693-jpg.github.io/agence-manager/';
const DOSSIER = '~/Library/Application Support/AgenceManager';
const COPIE = `${DOSSIER}/donnees.json`;

export const MSG_AUTORISER = 'Cliquez ici pour autoriser l’accès au réseau';
const MSG_ACCES = 'Autorisez d’abord l’accès au réseau : bouton « Autoriser l’accès » de Réglages › Application Mac.';
const MSG_HORS_APP = 'Ici, la synchro ne passe pas : utilisez l’app Mac installée ou le site.';

// ---------- Réseau par curl ----------
// Guillemets d'un fichier de configuration curl : \\ \" \n \r \t.
export const citer = s => `"${String(s).replace(/[\\"]/g, m => `\\${m}`).replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;

// fetch() réduit à ce qu'utilise l'app : méthode, en-têtes, corps texte ; réponse texte.
// La clé d'accès passe par l'entrée standard de curl, jamais par la ligne de commande.
export async function fetchParCurl(desktop, url, init = {}) {
  const tmp = `${await desktop.os.tmpdir()}/agence-manager-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const entete = init.headers instanceof Headers ? Object.fromEntries(init.headers) : (init.headers ?? {});
  // Une redirection ne peut pas faire quitter HTTPS (http n'existe que dans les tests, HOTES l'exclut).
  const proto = `proto = "=${String(url).startsWith('http://') ? 'http' : 'https'}"`;
  const lignes = [`url = ${citer(String(url))}`, `request = ${citer(init.method ?? 'GET')}`,
    ...Object.entries(entete).map(([k, v]) => `header = ${citer(`${k}: ${v}`)}`),
    `output = ${citer(`${tmp}.rep`)}`, 'write-out = "%{http_code}"', 'silent', 'show-error', 'location', proto, `proto-redir${proto.slice(5)}`, 'max-time = 60'];
  if (init.body != null) {
    await desktop.fs.writeFile(`${tmp}.corps`, String(init.body), 'utf8');
    lignes.push(`data-binary = ${citer(`@${tmp}.corps`)}`);
  }
  try {
    const r = await desktop.childProcess.exec('/usr/bin/curl -K -', { input: `${lignes.join('\n')}\n`, timeout: 90000 });
    const status = Number.parseInt(String(r.stdout).trim(), 10) || 0;
    if (r.code !== 0 || status < 200 || status > 599) throw new TypeError(`Réseau indisponible${r.stderr ? ` (${String(r.stderr).trim().slice(0, 120)})` : ''}`);
    const texte = await desktop.fs.readFile(`${tmp}.rep`, 'utf8').catch(() => '');
    return new Response(status === 204 || status === 304 ? null : texte, { status });
  } finally {
    await desktop.fs.rm(`${tmp}.rep`, { force: true }).catch(() => {});
    if (init.body != null) await desktop.fs.rm(`${tmp}.corps`, { force: true }).catch(() => {});
  }
}

// ---------- Icône du Dock ----------
const ICONE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A96A3"/><stop offset="1" stop-color="#00707B"/></linearGradient></defs>
<rect x="100" y="104" width="824" height="824" rx="185" fill="#00000033"/>
<rect x="100" y="96" width="824" height="824" rx="185" fill="url(#g)"/>
<g transform="translate(100 96) scale(1.609)">
<rect x="112" y="136" width="288" height="256" rx="36" fill="none" stroke="#fff" stroke-width="28"/>
<path d="M112 212h288M192 104v64M320 104v64" stroke="#fff" stroke-width="28" stroke-linecap="round"/>
<path d="M196 300l42 40 82-86" fill="none" stroke="#fff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;

function dessinerIcone() {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
      c.getContext('2d').drawImage(img, 0, 0, 512, 512);
      ok(c.toDataURL('image/png'));
    };
    img.onerror = ko;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ICONE)}`;
  });
}

// ---------- État partagé avec l'interface ----------
export const bureau = {
  artefact: false,      // page servie comme artefact Claude
  app: false,           // fenêtre de l'app installée
  acces: 'unavailable', // accès complet : granted | prompt | denied | unavailable
  installation: 'unavailable', // hors de l'app : available | installed | unavailable
  dictee: null,
  desktop: null,
  listeners: new Set(),
  onChange(fn) { this.listeners.add(fn); },
  emit() { for (const fn of this.listeners) fn(); },
  besoinAcces() { return this.app && this.acces !== 'granted'; },
};

let attente = null; // promesse résolue quand on sait si le réseau par curl est possible
let reseauPret = false;

export function initBureau({ store, sync, toast, actions = {} }) {
  const claude = globalThis.claude;
  if (typeof claude?.use !== 'function') return;
  bureau.artefact = true;
  document.documentElement.classList.add('artefact');

  // Les appels vers GitHub attendent de savoir si l'app peut les faire, au lieu d'échouer dans le cadre.
  let fini;
  attente = new Promise(r => { fini = r; });
  const fetchOrigine = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (url, init) => {
    const u = typeof url === 'string' ? url : url?.url ?? String(url);
    if (!HOTES.test(u)) return fetchOrigine(url, init);
    return attente.then(() => {
      if (reseauPret) return fetchParCurl(bureau.desktop, u, init);
      throw new Error(bureau.app ? MSG_ACCES : MSG_HORS_APP);
    });
  };

  (async () => {
    const desktop = await claude.use('desktop').catch(() => null);
    bureau.desktop = desktop;
    if (!desktop?.fs) {
      bureau.installation = await desktop?.install?.state().catch(() => 'unavailable') ?? 'unavailable';
      fini();
      bureau.emit();
      return;
    }
    bureau.app = true;
    document.documentElement.classList.add('bureau');
    dessinerIcone().then(png => desktop.app.dock.setIcon(png)).catch(() => {});
    desktop.window.setOptions({ titleBarStyle: 'hiddenInset', width: 1240, height: 860, minWidth: 380, minHeight: 560 }).catch(() => {});
    menu(desktop, actions);
    bureau.acces = await desktop.permissions.state('full-access').catch(() => 'unavailable');
    if (bureau.acces === 'granted') await accesAccorde(store, sync, toast);
    fini();
    if (reseauPret && sync.config()) sync.lancer();
    bureau.emit();
  })();

  claude.use('dictation').then(d => { if (d) brancherDictee(d, toast); }).catch(() => {});
}

async function accesAccorde(store, sync, toast) {
  bureau.acces = 'granted';
  reseauPret = true;
  await copieDuMac(store, toast);
}

// Demandée par un clic : l'app Claude affiche sa propre fenêtre d'autorisation.
export async function autoriserBureau({ store, sync, toast }) {
  const d = bureau.desktop;
  if (!bureau.app) return;
  try {
    if (bureau.acces === 'denied') { await d.permissions.manage(); bureau.acces = await d.permissions.state('full-access'); }
    else bureau.acces = (await d.permissions.request(['full-access']))['full-access'];
  } catch (e) { toast(`Autorisation impossible : ${e.message}`); }
  if (bureau.acces === 'granted') {
    await accesAccorde(store, sync, toast);
    if (sync.config()) sync.lancer(); else sync.set('off', 'Synchro désactivée');
    toast('Accès autorisé : synchro, copie sur le Mac et exports actifs.');
  } else if (bureau.acces === 'denied') {
    toast('Accès refusé : cliquez à nouveau pour ouvrir les autorisations de l’app.');
  }
  bureau.emit();
}

export function installerBureau(toast) {
  const i = bureau.desktop?.install;
  if (!i) return;
  const appel = bureau.installation === 'installed' && i.open ? i.open() : i.request();
  appel.then(r => {
    if (r === 'installed') { bureau.installation = 'installed'; bureau.emit(); }
    if (r === 'failed') toast('Installation impossible pour le moment.');
  }).catch(e => toast(`Installation impossible : ${e.message}`));
}

// ---------- Copie des données sur le Mac ----------
// Filet de sécurité de l'app : si son stockage du navigateur était vidé, les données reviennent
// de cette copie (la clé de synchro n'y est pas). Elle suit chaque modification.
async function copieDuMac(store, toast) {
  const fs = bureau.desktop.fs;
  const vide = ['equipe', 'taches', 'absences', 'memos'].every(c => !Object.keys(store.data[c] ?? {}).length);
  if (vide && await fs.exists(COPIE).catch(() => false)) {
    try {
      const data = JSON.parse(await fs.readFile(COPIE, 'utf8'));
      if (data?.equipe) { store.replace(assainir(data)); toast('Données reprises de la copie enregistrée sur ce Mac.'); }
    } catch { /* copie illisible : on garde l'état actuel */ }
  }
  let minuteur;
  const ecrire = () => fs.mkdir(DOSSIER, { recursive: true })
    .then(() => fs.writeFile(`${COPIE}.tmp`, JSON.stringify(store.data), 'utf8'))
    .then(() => fs.rename(`${COPIE}.tmp`, COPIE)).catch(() => {});
  store.onChange(() => { clearTimeout(minuteur); minuteur = setTimeout(ecrire, 1500); });
  ecrire();
}

// Exports (.ics, .json) : enregistrés dans Téléchargements puis montrés dans le Finder.
export async function telechargerBureau(nom, contenu, toast) {
  if (!bureau.app) return false;
  if (bureau.acces !== 'granted') { toast('Autorisez d’abord l’accès au Mac (Réglages → Application Mac).'); return true; }
  const fs = bureau.desktop.fs;
  const [base, ext] = nom.match(/^(.*?)(\.[^.]*)?$/).slice(1);
  let chemin = `~/Downloads/${nom}`;
  for (let i = 2; await fs.exists(chemin).catch(() => false); i++) chemin = `~/Downloads/${base} ${i}${ext ?? ''}`;
  try {
    await fs.writeFile(chemin, contenu, 'utf8');
    await bureau.desktop.shell.showItemInFolder(chemin).catch(() => {});
    toast(`Enregistré dans Téléchargements : ${chemin.split('/').pop()}`);
  } catch (e) { toast(`Enregistrement impossible : ${e.message}`); }
  return true;
}

// ---------- Dictée ----------
let cible = null, fixe = '', ecoute = false;
function brancherDictee(d, toast) {
  bureau.dictee = d;
  const ecrire = t => { if (!cible) return; cible.value = (fixe + t).trimStart(); cible.dispatchEvent(new Event('input', { bubbles: true })); };
  d.onPartial?.(({ text }) => ecrire(text));
  d.onFinal?.(({ text }) => { ecrire(text); fixe = `${cible?.value ?? ''} `; });
  d.onState?.(({ state }) => { ecoute = state === 'listening'; if (!ecoute && cible) { cible.focus(); cible = null; } });
  bureau.toast = toast;
  bureau.emit();
}

// Appelée directement depuis le clic sur le micro (rien n'est attendu avant start()).
export function dicterBureau(input) {
  const d = bureau.dictee;
  if (ecoute) { d.stop().catch(() => {}); return; }
  cible = input; fixe = input.value ? `${input.value.trimEnd()} ` : '';
  d.start().then(() => bureau.toast?.('Parlez… Cliquez à nouveau sur le micro pour arrêter.', { duree: 2500 }))
    .catch(e => bureau.toast?.(/not_granted/.test(e?.message ?? e) ? 'Micro non autorisé.' : 'Dictée indisponible.'));
}

// ---------- Menus du Mac ----------
function menu(desktop, actions) {
  const aller = v => () => { location.hash = `#/${v}`; };
  const vues = [['Aujourd’hui', 'aujourdhui'], ['Planning', 'planning'], ['Tâches', 'taches'], ['Équipe', 'equipe'], ['Obligations', 'obligations'], ['Planifier', 'planifier'], ['À valider', 'avalider']];
  desktop.Menu.setApplicationMenu([
    { label: 'Fichier', submenu: [
      { label: 'Nouvelle tâche', accelerator: 'CmdOrCtrl+N', click: () => actions.nouvelleTache?.() },
      { label: 'Synchroniser maintenant', accelerator: 'CmdOrCtrl+Shift+S', click: () => actions.synchroniser?.() },
      { type: 'separator' },
      { label: 'Réglages de l’agence', click: aller('reglages') },
    ] },
    { role: 'editMenu' },
    { label: 'Affichage', submenu: vues.map(([l, v], i) => ({ label: l, accelerator: `CmdOrCtrl+${i + 1}`, click: aller(v) })) },
    { role: 'windowMenu' },
  ]).catch(() => {});
}

// Pastille du Dock : éléments à valider.
export function pastille(n) {
  if (bureau.app) bureau.desktop.app.dock.setBadge(n ? String(n) : '').catch(() => {});
}
