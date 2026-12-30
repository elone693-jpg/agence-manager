// Jumelage d'un appareil par QR code : affichage sur l'appareil déjà connecté, scanner sur le nouveau.

import { store, sync } from './ctx.js';
import { esc, ouvrirDialogue, toast, ICONES } from './dom.js';
import { lienJumelage, lireJumelage } from '../sync/jumelage.js';
import { bureau, SITE } from './bureau.js';
import { emptyData } from '../core/store.js';

const scripts = new Map();
function chargerScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((ok, ko) => {
      const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => { scripts.delete(src); ko(new Error('Chargement impossible (hors ligne ?)')); } });
      document.head.append(s);
    }));
  }
  return scripts.get(src);
}

// ---------- Appareil déjà connecté : afficher le code ----------
export async function afficherCodeJumelage() {
  const cfg = sync.config();
  if (!cfg?.token) return toast('Connectez d’abord cet appareil à la synchronisation.');
  try { await chargerScript('js/vendor/qrcode.min.js'); } catch (e) { return toast(e.message); }
  // Dans l'app Mac (artefact Claude), l'adresse de la page est interne : le lien mène au site publié.
  const lien = lienJumelage(cfg, bureau.artefact ? SITE : location.href);
  const qr = globalThis.qrcode(0, 'M');
  qr.addData(lien); qr.make();
  ouvrirDialogue(`
    <div class="dlg-head"><h2>Connecter un autre appareil</h2><button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <div class="dlg-body" style="align-items:center;text-align:center">
      <div style="background:#fff;padding:14px;border-radius:12px;line-height:0;max-width:300px;width:100%">${qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true })}</div>
      <ol class="steps small" style="text-align:left;align-self:stretch">
        <li>Sur le téléphone, ouvrez <b>AgenceManager depuis son icône</b> sur l’écran d’accueil (installez-la d’abord si besoin : iPhone, Safari → Partager → Sur l’écran d’accueil ; Android, Chrome → ⋮ → Ajouter à l’écran d’accueil).</li>
        <li>Réglages → Synchronisation → <b>Scanner le code du Mac</b>, puis visez ce QR code. Sur Android, l’appareil photo Samsung peut aussi le lire : il ouvre le lien de jumelage.</li>
      </ol>
      <p class="small muted" style="margin:0;text-align:left;align-self:stretch">Pour l’app Mac, qui n’a pas d’appareil photo : <b>copiez le lien</b>, puis collez-le dans l’app (Réglages → Synchronisation → Scanner le code du Mac). Copié sur l’iPhone, il se colle sur le Mac ; sur Android, passez par un gestionnaire de mots de passe. Pas de mail ni de messagerie : ce lien contient votre clé.</p>
      <button class="btn" type="button" data-copier>Copier le lien</button>
      <p class="tiny" style="margin:0;color:var(--danger)">Ce code donne accès à vos données : ne le montrez à personne et fermez cette fenêtre ensuite.</p>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn primary" data-close>Terminé</button></div>`, {
    onMount: dlg => {
      // Retour dans la boîte elle-même : un toast resterait caché derrière elle.
      const btn = dlg.querySelector('[data-copier]');
      btn.onclick = () => navigator.clipboard.writeText(lien)
        .then(() => { btn.textContent = 'Lien copié ✓ : collez-le dans l’app Mac'; })
        .catch(() => { btn.textContent = 'Copie impossible : scannez le QR code avec le téléphone'; });
    },
  });
}

// ---------- Nouvel appareil : scanner ----------
export async function scannerJumelage() {
  if (bureau.artefact) return collerJumelage();
  let flux = null, arret = false;
  const stopper = () => { arret = true; flux?.getTracks().forEach(t => t.stop()); };
  ouvrirDialogue(`
    <div class="dlg-head"><h2>Scanner le code du Mac</h2><button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <div class="dlg-body">
      <p class="small muted" style="margin:0">Sur le Mac : Réglages → Synchronisation → <b>Connecter un autre appareil</b>. Visez le QR code qui s’affiche.</p>
      <div style="position:relative;border-radius:12px;overflow:hidden;background:#000;aspect-ratio:1/1;max-width:420px;width:100%;align-self:center">
        <video playsinline muted autoplay style="width:100%;height:100%;object-fit:cover"></video>
        <div style="position:absolute;inset:18%;border:3px solid rgba(255,255,255,.85);border-radius:16px"></div>
      </div>
      <p class="small" data-etat style="margin:0;text-align:center">Ouverture de l’appareil photo…</p>
      <details><summary class="small" style="cursor:pointer">Pas d’appareil photo ? Coller le lien de jumelage</summary>
        <div class="row" style="margin-top:8px;flex-wrap:nowrap"><input type="text" data-lien placeholder="https://…#/jumeler?c=…" autocapitalize="off" spellcheck="false"><button class="btn" data-valider>Valider</button></div>
      </details>
    </div>`, {
    onClose: stopper,
    onMount: async (dlg, fermer) => {
      const etat = t => { const el = dlg.querySelector('[data-etat]'); if (el) el.textContent = t; };
      const reussi = cfg => { stopper(); fermer(); appliquerJumelage(cfg); };
      dlg.querySelector('[data-valider]').onclick = () => {
        const cfg = lireJumelage(dlg.querySelector('[data-lien]').value);
        cfg ? reussi(cfg) : toast('Ce lien n’est pas un code de jumelage AgenceManager.');
      };
      try {
        await chargerScript('js/vendor/jsQR.js');
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotSupported' });
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (arret) return stopper();
        const video = dlg.querySelector('video');
        video.srcObject = flux;
        await video.play().catch(() => {});
        etat('Visez le QR code affiché sur le Mac.');
        const canvas = document.createElement('canvas');
        const c2d = canvas.getContext('2d', { willReadFrequently: true });
        let dernier = '';
        const lire = () => {
          if (arret) return;
          if (video.readyState >= 2 && video.videoWidth) {
            const k = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.round(video.videoWidth * k); canvas.height = Math.round(video.videoHeight * k);
            c2d.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = c2d.getImageData(0, 0, canvas.width, canvas.height);
            const code = globalThis.jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
            if (code?.data && code.data !== dernier) {
              dernier = code.data;
              const cfg = lireJumelage(code.data);
              if (cfg) return reussi(cfg);
              etat('Ce QR code n’est pas un code de jumelage AgenceManager.');
            }
          }
          requestAnimationFrame(lire);
        };
        requestAnimationFrame(lire);
      } catch (e) {
        etat(e.name === 'NotAllowedError' ? 'Accès à l’appareil photo refusé : autorisez-le (Réglages → Safari → Appareil photo), ou collez le lien ci-dessous.'
          : e.name === 'NotFoundError' || e.name === 'NotSupported' ? 'Aucun appareil photo disponible : collez le lien de jumelage ci-dessous.'
          : (e.message || 'Appareil photo indisponible.'));
        const d = dlg.querySelector('details'); if (d) d.open = true;
      }
    },
  });
}

// App Mac (artefact Claude) : l'appareil photo n'y est pas disponible, le lien se colle.
function collerJumelage() {
  ouvrirDialogue(`
    <div class="dlg-head"><h2>Coller le lien de jumelage</h2><button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <div class="dlg-body">
      <ol class="steps small" style="margin:0">
        <li>Sur l’appareil déjà synchronisé (iPhone, Android ou site) : Réglages → Synchronisation → <b>Connecter un autre appareil</b>, puis <b>Copier le lien</b>.</li>
        <li>Collez-le ici (⌘V). Copié sur l’iPhone, il se colle directement sur le Mac.</li>
      </ol>
      <p class="tiny faint" style="margin:0">Sans ce bouton sur l’autre appareil : scannez son QR code avec l’appareil photo du téléphone, touchez longuement le lien qui s’affiche, puis « Copier ».</p>
      <form class="row" data-form style="flex-wrap:nowrap"><input type="text" data-lien placeholder="https://…#/jumeler?c=…" autocapitalize="off" spellcheck="false" aria-label="Lien de jumelage"><button class="btn primary" type="submit">Valider</button></form>
    </div>`, {
    onMount: (dlg, fermer) => {
      const champ = dlg.querySelector('[data-lien]');
      const valider = () => {
        const cfg = lireJumelage(champ.value);
        if (cfg) { fermer(); appliquerJumelage(cfg); } else toast('Ce lien n’est pas un code de jumelage AgenceManager.');
      };
      dlg.querySelector('[data-form]').onsubmit = e => { e.preventDefault(); valider(); };
      champ.addEventListener('paste', () => setTimeout(() => { if (lireJumelage(champ.value)) valider(); }, 0));
      champ.focus();
    },
  });
}

// ---------- Connexion avec la configuration reçue ----------
const aDesDonnees = () => store.list('equipe').length + store.list('taches').length + store.list('absences').length > 0;

// Choix explicite avant tout envoi : fermer la boîte ou « Annuler » ne connecte rien.
function choisirJumelage(cfg, { ancien, donnees, parLien }) {
  const cible = `${cfg.owner}/${cfg.repo}`;
  return new Promise(resolve => {
    let choix = null;
    ouvrirDialogue(`
      <div class="dlg-head"><h2>Connecter cet appareil ?</h2></div>
      <div class="dlg-body">
        <p style="margin:0">Dépôt de données : <b>${esc(cible)}</b></p>
        ${ancien ? `<div class="alert warn">Cet appareil est déjà connecté à <b>${esc(`${ancien.owner}/${ancien.repo}`)}</b> : il le quitterait.</div>` : ''}
        ${parLien ? '<p class="small" style="margin:0">Cette demande vient d’un lien. Continuez seulement si vous venez de créer ce code sur votre autre appareil et si le compte ci-dessus est le vôtre.</p>' : ''}
        ${donnees ? '<p class="small" style="margin:0"><b>Remplacer</b> : les données de cet appareil (par exemple l’exemple de démonstration) laissent la place à celles du dépôt. <b>Fusionner</b> : elles sont envoyées dans ce dépôt.</p>' : ''}
      </div>
      <div class="dlg-foot"><button class="btn" data-close autofocus>Annuler</button><span class="spacer"></span>
        ${donnees ? '<button class="btn" data-choix="fusionner">Fusionner</button><button class="btn primary" data-choix="remplacer">Remplacer</button>' : '<button class="btn primary" data-choix="remplacer">Connecter</button>'}
      </div>`, {
      onMount: (dlg, fermer) => dlg.querySelectorAll('[data-choix]').forEach(b => { b.onclick = () => { choix = b.dataset.choix; fermer(); }; }),
      onClose: () => resolve(choix),
    });
  });
}

// parLien : adresse ouverte hors de l'app (message, page web, appareil photo), donc peut-être envoyée par un tiers.
export async function appliquerJumelage(cfg, { parLien = false } = {}) {
  const ancien = sync.config()?.token ? sync.config() : null;
  if (ancien?.token === cfg.token && ancien.repo === cfg.repo && ancien.owner === cfg.owner) {
    toast('Cet appareil est déjà connecté.');
    return sync.lancer();
  }
  const memeDepot = ancien?.owner === cfg.owner && ancien?.repo === cfg.repo; // clé renouvelée : rien à remplacer
  const donnees = aDesDonnees() && !memeDepot;
  if (parLien || donnees || ancien) {
    const choix = await choisirJumelage(cfg, { ancien: memeDepot ? null : ancien, donnees, parLien });
    if (!choix) return toast('Connexion annulée : rien n’a changé.');
    if (choix === 'fusionner') return connecter(cfg, false);
  }
  return connecter(cfg, !memeDepot);
}

async function connecter(cfg, repartirDeZero) {
  const { GitHubSync } = await import('../sync/github.js');
  toast('Connexion…');
  try {
    await new GitHubSync(cfg).verifier();
  } catch (e) {
    return toast(e.message || 'Connexion impossible.', { duree: 7000 });
  }
  if (repartirDeZero) store.replace(emptyData(0));
  sync.configurer(cfg);
  await sync.lancer();
  toast(sync.etat === 'ok' ? 'Appareil connecté : vos données sont là.' : `Connecté, mais : ${sync.message}`, { duree: 6000 });
}

// Adresse ouverte depuis l'appareil photo (…#/jumeler?c=…) : on retire aussitôt le code de l'adresse.
export function traiterLienJumelage() {
  if (!location.hash.startsWith('#/jumeler')) return false;
  const cfg = lireJumelage(location.hash);
  history.replaceState(null, '', `${location.pathname}${location.search}#/reglages`);
  if (cfg) appliquerJumelage(cfg, { parLien: true });
  else toast('Code de jumelage illisible.');
  return true;
}

export const htmlBoutonsJumelage = connecte => (connecte
  ? '<button class="btn" type="button" data-act="jumeler-afficher">Connecter un autre appareil (QR code)</button>'
  : '<button class="btn primary" type="button" data-act="jumeler-scanner">Scanner le code du Mac</button>');
