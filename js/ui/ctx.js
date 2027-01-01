// État partagé de l'application : données, préférences d'affichage, synchro, et raccourcis de lecture.

import { Store, assainir, sameData, uid } from '../core/store.js';
import { todayISO, mondayOf, isOuvre, addDays, dow, TERRITOIRES, territoireDuFuseau, fuseauAppareil, configurerFeries } from '../core/dates.js';
import { instances, conflits, conflitsTache } from '../core/agenda.js';
import { absencesLe, nomComplet, moiDe } from '../core/equipe.js';
import { analyser } from '../core/voix.js';
import { GitHubSync, b64ToUtf8, reconcilier } from '../sync/github.js';
import { DEFAUT_REGLAGES, DEFAUT_OBLIGATIONS } from '../core/defaults.js';
import { joursAbsenceBO, absencesPourAM, donneesBO } from '../core/backoffice.js';
import { estImportAgenda, lireImport, planImport, instancesRdv } from '../core/agendaIphone.js';
import { lireTelephone, appliquerOps, planRdv, avecChamps, nouvelOrdre, contenuCanal } from '../core/telephone.js';
import { buildIcs } from '../core/ics.js';
import { absencesDeTaches } from '../core/groupe.js';
import { teinteCategorie } from './palette.js';

const CLE_DONNEES = 'am:donnees';
const CLE_SYNC = 'am:sync';
const CLE_UI = 'am:ui';

const lire = cle => { try { return JSON.parse(localStorage.getItem(cle) ?? 'null'); } catch { return null; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); return true; } catch { return false; } };

const donneesLocales = () => { const d = lire(CLE_DONNEES); try { return d ? assainir(d) : undefined; } catch { return undefined; } };
export const store = new Store(donneesLocales());

// Obligations ajoutées après la première version : présentes sur tous les appareils, datées de 1
// pour ne jamais écraser un réglage déjà fait ailleurs.
for (const o of DEFAUT_OBLIGATIONS) if (!store.data.obligations[o.id]) store.data.obligations[o.id] = { ...o, _t: 1 };

export const reglagesBO = () => ({ ...DEFAUT_REGLAGES.backoffice, ...(store.reglages().backoffice ?? {}) });
export const reglagesPlanif = () => ({ ...DEFAUT_REGLAGES.planif, ...(store.reglages().planif ?? {}) });

// Territoire de l'agence (jours fériés) et fuseau horaire : réglés, sinon déduits de l'appareil.
export const territoire = () => store.reglages().territoire || territoireDuFuseau();
export const fuseau = () => (store.reglages().territoire ? TERRITOIRES[store.reglages().territoire]?.fuseau : null) || fuseauAppareil();
const appliquerFeries = () => configurerFeries({ territoire: territoire(), usages: store.reglages().usagesFeries ?? [] });
appliquerFeries();
store.onChange(appliquerFeries);

// Sauvegarde locale regroupée (150 ms) pour ne pas réécrire à chaque frappe, mais forcée dès que
// l'app passe en arrière-plan ou se ferme : sur iPhone, une app quittée juste après un clic
// n'a pas toujours le temps d'attendre le minuteur.
let saveTimer = null;
// Échec d'écriture (stockage plein ou navigation privée) : app.js l'affiche à chaque modification non enregistrée.
export const stockage = { enEchec: false, signaler: null };
function sauverDonnees() {
  clearTimeout(saveTimer); saveTimer = null;
  stockage.enEchec = !ecrire(CLE_DONNEES, store.data);
  if (stockage.enEchec) { console.warn('Sauvegarde locale impossible (stockage plein ou privé).'); stockage.signaler?.(); }
}
store.onChange(() => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(sauverDonnees, 150);
});
const sauverSiEnAttente = () => { if (saveTimer !== null) sauverDonnees(); };
addEventListener('pagehide', sauverSiEnAttente);
addEventListener('beforeunload', sauverSiEnAttente);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sauverSiEnAttente(); });

const today0 = todayISO();
// Le week-end, le planning s'ouvre sur la semaine qui vient.
export const semaineParDefaut = d => (dow(d) >= 5 ? addDays(mondayOf(d), 7) : mondayOf(d));
export const ui = {
  vue: 'aujourdhui',
  semaine: semaineParDefaut(today0),
  jour: today0,
  filtreTaches: 'avenir',
  catsTaches: [],
  rechercheTaches: '',
  ongletEquipe: 'presence',
  debutPresence: semaineParDefaut(today0),
  ...(lire(CLE_UI) ?? {}),
};
// Affichages : la semaine par défaut sur iPhone ; mois et 15 jours sur Mac. Seuls les choix faits
// en touchant les boutons sont retenus (ui.vues) : les anciennes valeurs enregistrées d'office sont ignorées.
// Même règle que le CSS (css/app.css, « Tablette / mobile ») : téléphone sous 640 px de large ou 500 px de haut.
export const ECRAN_TELEPHONE = '(max-width: 639px), (max-height: 499px)';
const SUR_IPHONE = typeof matchMedia === 'function' && matchMedia(ECRAN_TELEPHONE).matches;
const VUES_DEFAUT = SUR_IPHONE
  ? { vuePlanningMobile: 'semaine', plagePresence: 'semaine', vuePlanif: 'semaine' }
  : { vuePlanningMobile: 'semaine', plagePresence: '15j', vuePlanif: 'mois' };
ui.vues = ui.vues ?? {};
Object.assign(ui, VUES_DEFAUT, ui.vues);
export const choisirVue = (cle, valeur) => { ui[cle] = valeur; ui.vues[cle] = valeur; sauverUi(); };
// Une réouverture le lendemain doit revenir sur la semaine en cours.
if (ui.jour < today0) { ui.jour = today0; ui.semaine = semaineParDefaut(today0); ui.debutPresence = semaineParDefaut(today0); }
export const sauverUi = () => ecrire(CLE_UI, { filtreTaches: ui.filtreTaches, ongletEquipe: ui.ongletEquipe, catsTaches: ui.catsTaches, vues: ui.vues });

export const today = () => todayISO();
export const equipe = () => store.list('equipe').sort((a, b) => (a.prenom + a.nom).localeCompare(b.prenom + b.nom, 'fr'));
export const equipeActive = () => equipe().filter(c => c.actif !== false);
// Absences : celles saisies ici + celles du back office (lecture seule, source 'bo').
// Les absences du back office reprises en double (doublon) restent dans le store pour la rotation passée, jamais affichées.
// Plus les absences « Formation » calculées depuis les tâches groupées (js/core/groupe.js).
export const absences = () => [...store.list('absences').filter(a => !a.doublon), ...absencesBO(), ...absencesDeTaches(store.list('taches'))];
export const taches = () => store.list('taches');
export const rdvs = () => store.list('agenda');
// avecAgenda : ajoute les rendez-vous importés de l'iPhone (lecture seule).
export const insts = (from, to, { avecAgenda = false } = {}) => {
  const t = instances(taches(), from, to);
  if (!avecAgenda) return t;
  return [...t, ...instancesRdv(rdvs(), from, to)].sort((a, b) => (a.date + (a.debut || '99')).localeCompare(b.date + (b.debut || '99')));
};
export const absencesSur = d => absencesLe(absences(), d);
export const estOuvre = d => isOuvre(d);
const CAT_AGENDA = { id: '__agenda', nom: 'Agenda du téléphone', couleur: '#7C949A', duree: 60 };
// Couleurs à l'affichage : palette des séries de la charte (les données ne sont pas modifiées).
const teinte = c => ({ ...c, couleur: teinteCategorie(c.couleur) });
export const cat = id => (id === '__agenda' ? CAT_AGENDA : teinte(store.categorie(id)));
export const categories = () => store.categories().map(teinte);
export const collab = id => store.get('equipe', id);
export const nomCollab = (id, court = false) => { const c = collab(id); return !c ? '?' : court ? `${c.prenom} ${c.nom?.[0] ?? ''}.` : nomComplet(c); };
// Le manager (vous) : voir moiDe.
export const moi = () => moiDe(store.reglages(), store.list('equipe'));

// Conflits d'une tâche : chevauchements, collaborateurs absents, et vos propres absences.
// Tâche sur plusieurs jours : chaque jour est vérifié, le jour est précisé (« mer. 13/01 : … »).
export const conflitsDe = t => (!t.date ? [] : conflitsTache(t, x => conflitsDuJour(x).map(c => c.texte), j => fmtCourtJour(j))
  .map(texte => ({ type: 'conflit', texte })));
const fmtCourtJour = j => `${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'][dow(j)]} ${j.slice(8)}/${j.slice(5, 7)}`;
const conflitsDuJour = t => {
  // Une tâche groupée n'est pas en conflit avec les absences qu'elle crée elle-même.
  const abs = absencesSur(t.date).filter(a => !t.id || a.tache !== t.id);
  const res = conflits(t, insts(t.date, t.date, { avecAgenda: true }), abs, equipe());
  const m = moi();
  if (m && !(t.collabs ?? []).includes(m) && conflits({ ...t, collabs: [m] }, [], abs, equipe()).length) {
    res.push({ type: 'absence', texte: 'Vous êtes absent(e) à ce moment-là' });
  }
  return res;
};

// ---------- Création depuis une phrase (saisie ou dictée) ----------
export function contexteAnalyse() {
  const r = store.reglages();
  return { today: today(), equipe: equipeActive(), categories: store.categories(), categorieDefaut: r.categorieDefaut };
}

// Applique une analyse : création directe si elle est sûre, sinon élément « À valider ».
// id déterministe pour les dictées (voix-<n°>) : un second traitement ne crée pas de doublon.
export function appliquerAnalyse(texte, analyse, { id = uid(), source = 'saisie', recu = new Date().toISOString() } = {}) {
  for (const col of ['taches', 'absences', 'memos', 'inbox']) if (store.data[col][id]) return { col: null, id };
  if (analyse.ok && analyse.action === 'tache') {
    store.put('taches', { id, titre: analyse.titre, cat: analyse.cat, date: analyse.date, debut: analyse.debut, fin: analyse.fin,
      collabs: analyse.collabs, statut: 'afaire', prio: 'normale', notes: '', source });
    return { col: 'taches', id };
  }
  if (analyse.ok && analyse.action === 'absence') {
    store.put('absences', { id, collab: analyse.collab, type: analyse.type, du: analyse.du, au: analyse.au,
      portionDebut: analyse.portionDebut, portionFin: analyse.portionFin, statut: 'validee', note: '', source });
    return { col: 'absences', id };
  }
  if (analyse.ok && analyse.action === 'memo') {
    store.put('memos', { id, texte: analyse.texte, date: today(), source });
    return { col: 'memos', id };
  }
  store.put('inbox', { id, texte, analyse, source, recu });
  return { col: 'inbox', id };
}

// ---------- Synchronisation ----------
export const sync = {
  etat: 'off', message: 'Synchro désactivée', derniere: null, enCours: false, listeners: new Set(),
  config() { return lire(CLE_SYNC); },
  configurer(cfg) { cfg ? ecrire(CLE_SYNC, cfg) : localStorage.removeItem(CLE_SYNC); this.set(cfg ? 'pret' : 'off', cfg ? 'Synchro prête' : 'Synchro désactivée'); },
  set(etat, message) { this.etat = etat; this.message = message; for (const fn of this.listeners) fn(); },
  onChange(fn) { this.listeners.add(fn); },

  // Le dépôt doit être privé : contrôlé au premier envoi, puis chaque heure (il a pu être rendu public depuis).
  controle: { cle: '', le: 0 },
  async controlerDepot(gh, cfg) {
    const cle = `${cfg.owner}/${cfg.repo}`;
    if (this.controle.cle === cle && Date.now() - this.controle.le < 3600000) return;
    await gh.verifier();
    this.controle = { cle, le: Date.now() };
  },

  async lancer() {
    const cfg = this.config();
    if (!cfg?.token) return this.set('off', 'Synchro désactivée');
    if (!navigator.onLine) return this.set('horsligne', 'Hors ligne : envoi au retour du réseau');
    if (this.enCours) { this.relancer = true; return; }
    this.enCours = true;
    this.fusionnee = false;
    this.set('encours', 'Synchronisation…');
    try {
      const gh = new GitHubSync(cfg);
      await this.controlerDepot(gh, cfg);
      // 1. Dictées en attente → éléments locaux (ids déterministes).
      // Les issues « Agenda » viennent du Raccourci d'import de l'agenda iPhone.
      const dictees = await gh.dictees();
      let rdvImportes = null, bilanTel = null;
      for (const d of dictees) {
        if (!d.texte) continue;
        const tel = lireTelephone(d.texte);
        if (tel) { d.garder = true; bilanTel = importerTelephone(tel) ?? bilanTel; }
        else if (estImportAgenda(d.titre, d.texte)) rdvImportes = importerAgenda(d.texte, new Date(d.recu));
        else appliquerAnalyse(d.texte, analyser(d.texte, contexteAnalyse()), { id: `voix-${d.numero}`, source: 'montre', recu: d.recu });
      }
      // 2. Fusion avec le dépôt.
      // Ce qui a été saisi pendant l'envoi est gardé (refusionné) et repartira à la synchro suivante.
      const { data } = await gh.synchroniser(store.data);
      const { donnees, relancer } = reconcilier(data, store.data);
      if (relancer) this.relancer = true;
      if (!sameData(donnees, store.data)) store.replace(donnees);
      this.fusionnee = true;
      // 3. Dictées clôturées seulement une fois enregistrées dans le dépôt.
      // L'issue du téléphone reste ouverte : il la récrit sur place.
      for (const d of dictees) if (!d.garder) await gh.cloreDictee(d.numero).catch(() => {});
      const nbDictees = dictees.filter(d => !estImportAgenda(d.titre, d.texte)).length;
      if (nbDictees) this.nouvellesDictees?.(nbDictees);
      if (rdvImportes) this.agendaImporte?.(rdvImportes);
      if (bilanTel) this.telephoneLu?.(bilanTel);
      await publierTelephone(gh);
      // 4. Calendrier abonné (iPhone, Mac, montre) : republié seulement s'il a changé.
      await actualiserBO(gh);
      await publierCalendrierSiBesoin(gh);
      this.derniere = new Date();
      this.set('ok', `Synchronisé à ${this.derniere.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`);
    } catch (e) {
      this.set(navigator.onLine ? 'erreur' : 'horsligne', navigator.onLine ? e.message : 'Hors ligne : envoi au retour du réseau');
    } finally {
      this.enCours = false;
      this.fusionnee = false;
      if (this.relancer) { this.relancer = false; setTimeout(() => this.lancer(), 500); }
    }
  },
};
if (sync.config()?.token) sync.etat = 'pret';

// ---------- Agenda de l'iPhone ----------
// Applique un import du Raccourci (instantané des 31 prochains jours).
export function importerAgenda(texte, recu = new Date()) {
  const { rdv, ignores } = lireImport(texte, fuseau());
  const { ecrire: aEcrire, supprimer, total } = planImport(rdvs(), rdv, recu, undefined, fuseau());
  for (const r of aEcrire) store.put('agenda', r);
  for (const id of supprimer) store.remove('agenda', id);
  store.put('reglages', { ...(store.get('reglages', 'agendaIphone') ?? {}), id: 'agendaIphone', dernierImport: recu.toISOString(), total, ignores: ignores.length });
  return { total, ajoutes: aEcrire.length, supprimes: supprimer.length, ignores: ignores.length };
}

// ---------- Agenda du téléphone Android (AM Agenda), dans les deux sens ----------
export const telephone = () => store.get('reglages', 'telephone');
const ordres = () => store.list('telOrdres');

// Applique un message du téléphone ; null s'il a déjà été lu.
export function importerTelephone(m) {
  const avant = telephone();
  const memeApp = avant?.dev === m.dev;
  if (memeApp && avant.vu === m.h && avant.canal === m.canal) return null;
  const recu = memeApp ? avant.recu ?? 0 : 0;
  return store.lot(() => {
    // App réinstallée : les ordres en attente visaient des rendez-vous qu'elle ne numérote plus pareil.
    const finis = new Map(m.fait.map(f => [f.id, f.erreur]));
    let erreur = '';
    for (const k of ordres()) if (!memeApp || finis.has(k.id)) { erreur = finis.get(k.id) || erreur; store.remove('telOrdres', k.id); }
    const changements = appliquerOps(store, m, recu, { aujourdhui: today(), analyse: titre => {
      const a = analyser(titre, contexteAnalyse());
      return { cat: a.cat ?? store.reglages().categorieDefaut, collabs: a.collabs ?? [] };
    } });
    const { ecrire: aEcrire, supprimer } = planRdv(rdvs(), m, ordres());
    for (const r of aEcrire) store.put('agenda', r);
    for (const id of supprimer) store.remove('agenda', id);
    store.put('reglages', { id: 'telephone', dev: m.dev, canal: m.canal, vu: m.h, recu: Math.max(recu, ...m.ops.map(o => o.n)), lu: new Date().toISOString() });
    return { changements, erreur };
  });
}

// Modifie ou supprime un rendez-vous du téléphone : visible tout de suite ici, exécuté au prochain passage d'AM Agenda.
export function changerRdv(id, type, champs = {}) {
  const r = store.get('agenda', id);
  if (!r?.modifiable || !r.ref) return;
  store.lot(() => {
    const { ordre, remplace } = nouvelOrdre(ordres(), r.ref, type, champs);
    for (const k of remplace) store.remove('telOrdres', k);
    store.put('telOrdres', ordre);
    if (type === 'supprimer') store.remove('agenda', id); else store.put('agenda', avecChamps(r, champs));
  });
}

async function publierTelephone(gh) {
  const tel = telephone();
  if (!tel?.canal) return;
  await gh.publierCanal(tel.canal, contenuCanal({ taches: taches(), commandes: ordres(), tel, tz: fuseau(), aujourdhui: today() }));
}

export function effacerAgendaImporte() { for (const r of rdvs()) store.remove('agenda', r.id); }

export const calendrier = {
  message: '',
  // Fenêtre publiée : 2 semaines passées, 4 mois à venir.
  contenu() {
    const d = today();
    const r = store.reglages();
    return buildIcs({ insts: insts(addDays(d, -14), addDays(d, 120)), absences: absences().filter(a => a.source !== 'tache'), fin: addDays(d, 120), equipe: equipe(), categorie: cat,
      nomsComplets: !!r.calendrier?.nomsComplets, rappelMinutes: r.rappelMinutes, fuseau: fuseau() });
  },
};

async function publierCalendrierSiBesoin(gh) {
  const r = store.reglages();
  if (!r.calendrier?.actif) return;
  const ics = calendrier.contenu();
  const empreinte = `${r.calendrier.gistId ?? ''}:${ics.length}:${hashTexte(ics)}`;
  if (lire('am:ics') === empreinte) return;
  try {
    const res = await gh.publierCalendrier(ics, r.calendrier.gistId);
    if (res.gistId !== r.calendrier.gistId || res.url !== r.calendrier.url) {
      store.put('reglages', { ...store.reglages(), id: 'general', calendrier: { ...r.calendrier, gistId: res.gistId, url: res.url } });
      sync.relancer = true; // envoyer le lien aux autres appareils
    }
    ecrire('am:ics', `${res.gistId}:${ics.length}:${hashTexte(ics)}`);
    calendrier.message = `Calendrier publié à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (e) {
    calendrier.message = e.status === 403 || e.status === 404
      ? 'Calendrier non publié : ajoutez l’autorisation « Gists » (lecture et écriture) à votre clé d’accès.'
      : `Calendrier non publié : ${e.message}`;
  }
}
// Arrêt de la publication : le lien est supprimé chez GitHub, sinon il resterait lisible avec ses anciennes versions.
export async function arreterCalendrier() {
  const r = store.reglages(), id = r.calendrier?.gistId, cfg = sync.config();
  if (id && cfg?.token) await new GitHubSync(cfg).supprimerCalendrier(id);
  const { gistId: _g, url: _u, ...reste } = store.reglages().calendrier ?? {};
  store.put('reglages', { ...store.reglages(), id: 'general', calendrier: { ...reste, actif: false } });
  localStorage.removeItem('am:ics');
  calendrier.message = '';
}
const hashTexte = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

// ---------- Outil back office ----------
// Après la reprise, l'ancien outil n'est plus lu que pour signaler ses changements (empreinte sha, bandeau).
// Son moteur n'est plus exécuté ici : la copie qu'en gardaient les versions précédentes est effacée.
const CLE_BO = 'am:bo';
try { localStorage.removeItem('am:bo-moteur'); } catch { /* stockage indisponible */ }
export const bo = { cache: lire(CLE_BO), message: '', enCours: false };
export const boEquipe = () => donneesBO(bo.cache?.payload).equipe ?? {};

let memoAbsBO = { cle: '', val: [] };
export function absencesBO() {
  const r = reglagesBO();
  // Après la reprise, ces absences sont dans le store : les relire ici les compterait deux fois.
  if (!r.actif || !bo.cache?.payload || r.migration) return []; // migration : vraie reprise (pas les données d'exemple)
  const cle = `${bo.cache.lu}|${JSON.stringify(r.correspondance)}|${today()}`;
  if (memoAbsBO.cle !== cle) memoAbsBO = { cle, val: absencesPourAM(joursAbsenceBO(bo.cache.payload, addDays(today(), -60), addDays(today(), 200)), r.correspondance) };
  return memoAbsBO.val;
}

async function actualiserBO(gh) {
  const r = reglagesBO();
  if (!r.actif || bo.enCours) return;
  bo.enCours = true;
  try {
    const base = `https://api.github.com/repos/${r.depot}`;
    const { status, json } = await gh.requete(`${base}/contents/donnees.json`);
    if (status === 404) throw Object.assign(new Error('introuvable'), { status: 404 });
    const b64 = json.content || (await gh.requete(`${base}/git/blobs/${json.sha}`)).json.content;
    const payload = JSON.parse(b64ToUtf8(b64));
    bo.cache = { payload, sha: json.sha, lu: new Date().toISOString() };
    ecrire(CLE_BO, bo.cache);
    bo.message = `Ancien outil lu à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (surveillance des changements).`;
    store.emit();
  } catch (e) {
    bo.message = e.status === 404 || e.status === 403
      ? 'Back office illisible : ajoutez le dépôt rotation-back-office-donnees à votre clé d’accès (Contents : lecture).'
      : `Back office non lu : ${e.message}`;
  } finally {
    bo.enCours = false;
  }
}

// Raccourcis de dates pour les vues.
export const semaineDe = iso => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(iso), i));
