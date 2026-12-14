// État partagé de l'application : données, préférences d'affichage, synchro, et raccourcis de lecture.

import { Store, sameData, uid } from '../core/store.js';
import { todayISO, mondayOf, isOuvre, addDays, dow, TERRITOIRES, territoireDuFuseau, fuseauAppareil, configurerFeries } from '../core/dates.js';
import { instances, conflits } from '../core/agenda.js';
import { absencesLe, nomComplet } from '../core/equipe.js';
import { analyser } from '../core/voix.js';
import { GitHubSync, b64ToUtf8 } from '../sync/github.js';
import { DEFAUT_REGLAGES, DEFAUT_OBLIGATIONS } from '../core/defaults.js';
import { joursAbsenceBO, absencesPourAM, servicesBO, serviceDe, donneesBO } from '../core/backoffice.js';
import { estImportAgenda, lireImport, planImport, instancesRdv } from '../core/agendaIphone.js';
import { buildIcs } from '../core/ics.js';
import { teinteCategorie } from './palette.js';

const CLE_DONNEES = 'am:donnees';
const CLE_SYNC = 'am:sync';
const CLE_UI = 'am:ui';

const lire = cle => { try { return JSON.parse(localStorage.getItem(cle) ?? 'null'); } catch { return null; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); return true; } catch { return false; } };

export const store = new Store(lire(CLE_DONNEES) ?? undefined);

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
function sauverDonnees() {
  clearTimeout(saveTimer); saveTimer = null;
  if (!ecrire(CLE_DONNEES, store.data)) console.warn('Sauvegarde locale impossible (stockage plein ou privé).');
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
const SUR_IPHONE = typeof matchMedia === 'function' && matchMedia('(max-width: 860px)').matches;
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
export const absences = () => [...store.list('absences').filter(a => !a.doublon), ...absencesBO()];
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
const CAT_AGENDA = { id: '__agenda', nom: 'Agenda iPhone', couleur: '#7C949A', duree: 60 };
// Couleurs à l'affichage : palette des séries de la charte (les données ne sont pas modifiées).
const teinte = c => ({ ...c, couleur: teinteCategorie(c.couleur) });
export const cat = id => (id === '__agenda' ? CAT_AGENDA : teinte(store.categorie(id)));
export const categories = () => store.categories().map(teinte);
export const collab = id => store.get('equipe', id);
export const nomCollab = (id, court = false) => { const c = collab(id); return !c ? '?' : court ? `${c.prenom} ${c.nom?.[0] ?? ''}.` : nomComplet(c); };
// Le manager (vous) : réglé dans Réglages → Profil, sinon la seule fiche dont le poste est directeur/manager.
export function moi() {
  const id = store.reglages().moi;
  if (id && store.get('equipe', id)) return id;
  const dir = store.list('equipe').filter(c => /directeur|directrice|manager|responsable/i.test(c.poste ?? ''));
  return dir.length === 1 ? dir[0].id : null;
}

// Conflits d'une tâche : chevauchements, collaborateurs absents, et vos propres absences.
export const conflitsDe = t => {
  if (!t.date) return [];
  const abs = absencesSur(t.date);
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

  async lancer() {
    const cfg = this.config();
    if (!cfg?.token) return this.set('off', 'Synchro désactivée');
    if (!navigator.onLine) return this.set('horsligne', 'Hors ligne : envoi au retour du réseau');
    if (this.enCours) { this.relancer = true; return; }
    this.enCours = true;
    this.set('encours', 'Synchronisation…');
    try {
      const gh = new GitHubSync(cfg);
      // 1. Dictées en attente → éléments locaux (ids déterministes).
      // Les issues « Agenda » viennent du Raccourci d'import de l'agenda iPhone.
      const dictees = await gh.dictees();
      let rdvImportes = null;
      for (const d of dictees) {
        if (!d.texte) continue;
        if (estImportAgenda(d.titre, d.texte)) rdvImportes = importerAgenda(d.texte, new Date(d.recu));
        else appliquerAnalyse(d.texte, analyser(d.texte, contexteAnalyse()), { id: `voix-${d.numero}`, source: 'montre', recu: d.recu });
      }
      // 2. Fusion avec le dépôt.
      const { data } = await gh.synchroniser(store.data);
      if (!sameData(data, store.data)) store.replace(data);
      // 3. Dictées clôturées seulement une fois enregistrées dans le dépôt.
      for (const d of dictees) await gh.cloreDictee(d.numero).catch(() => {});
      const nbDictees = dictees.filter(d => !estImportAgenda(d.titre, d.texte)).length;
      if (nbDictees) this.nouvellesDictees?.(nbDictees);
      if (rdvImportes) this.agendaImporte?.(rdvImportes);
      // 4. Calendrier abonné (iPhone, Mac, montre) : republié seulement s'il a changé.
      await actualiserBO(gh);
      await publierCalendrierSiBesoin(gh);
      this.derniere = new Date();
      this.set('ok', `Synchronisé à ${this.derniere.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`);
    } catch (e) {
      this.set(navigator.onLine ? 'erreur' : 'horsligne', navigator.onLine ? e.message : 'Hors ligne : envoi au retour du réseau');
    } finally {
      this.enCours = false;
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

export function effacerAgendaImporte() { for (const r of rdvs()) store.remove('agenda', r.id); }

export const calendrier = {
  message: '',
  // Fenêtre publiée : 2 semaines passées, 4 mois à venir.
  contenu() {
    const d = today();
    const r = store.reglages();
    return buildIcs({ insts: insts(addDays(d, -14), addDays(d, 120)), absences: absences(), fin: addDays(d, 120), equipe: equipe(), categorie: cat,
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
const hashTexte = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

// ---------- Outil back office ----------
// Lecture seule : son fichier de données (absences, équipe) et son moteur de rotation (qui est de service).
const CLE_BO = 'am:bo', CLE_BO_MOTEUR = 'am:bo-moteur';
export const bo = { cache: lire(CLE_BO), message: '', enCours: false };
export const boEquipe = () => donneesBO(bo.cache?.payload).equipe ?? {};
export const boRelie = () => reglagesBO().actif && !!bo.cache?.payload;

let memoAbsBO = { cle: '', val: [] };
export function absencesBO() {
  const r = reglagesBO();
  // Après la reprise, ces absences sont dans le store : les relire ici les compterait deux fois.
  if (!r.actif || !bo.cache?.payload || r.migration) return []; // migration : vraie reprise (pas les données d'exemple)
  const cle = `${bo.cache.lu}|${JSON.stringify(r.correspondance)}|${today()}`;
  if (memoAbsBO.cle !== cle) memoAbsBO = { cle, val: absencesPourAM(joursAbsenceBO(bo.cache.payload, addDays(today(), -60), addDays(today(), 200)), r.correspondance) };
  return memoAbsBO.val;
}
let memoServ = { cle: '', val: {} };
// Portion de service back office du collaborateur ce jour-là ('journee' | 'matin' | 'apresmidi' | null).
export function serviceBO(amId, date) {
  const r = reglagesBO();
  if (!r.actif || !bo.cache?.jours) return null;
  if (memoServ.cle !== bo.cache.calculeLe) memoServ = { cle: bo.cache.calculeLe, val: servicesBO(bo.cache.jours) };
  return serviceDe(memoServ.val, r.correspondance, amId, date);
}

// Moteur de l'ancien outil, tel que lu à la dernière synchro (null si jamais lu).
export const moteurBO = () => lire(CLE_BO_MOTEUR);
const calculerServices = (html, payload) => moteurAncien(html, payload, { from: addDays(today(), -7), to: addDays(today(), 120), delai: 15000 });

// Exécute l'ancien moteur dans un Worker sur une période (contrôle de conformité de la reprise : toute l'histoire).
export function moteurAncien(html, payload, { from, to, delai = 60000 }) {
  return new Promise((ok, ko) => {
    let w;
    try { w = new Worker(new URL('../bo/worker.js', import.meta.url), { type: 'module' }); } catch (e) { return ko(e); }
    const minuteur = setTimeout(() => { w.terminate(); ko(new Error('calcul trop long')); }, delai);
    w.onmessage = ({ data }) => { clearTimeout(minuteur); w.terminate(); data.ok ? ok(data.jours) : ko(new Error(data.erreur)); };
    w.onerror = e => { clearTimeout(minuteur); w.terminate(); ko(new Error(e.message || 'erreur du moteur')); };
    w.postMessage({ html, payload, today: today(), from, to });
  });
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
    // Après la reprise : seulement l'empreinte et la copie, pour signaler les changements. Ni page ni Worker.
    if (r.migration) {
      bo.cache = { payload, sha: json.sha, lu: new Date().toISOString(), jours: null, calculeLe: '' };
      ecrire(CLE_BO, bo.cache);
      bo.message = `Ancien outil lu à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (surveillance des changements).`;
      store.emit();
      return;
    }
    // Moteur de rotation : la page publiée du back office, relue une fois par jour.
    let moteur = lire(CLE_BO_MOTEUR), nouveauMoteur = false;
    if (!moteur?.html || Date.now() - moteur.lu > 86400000) {
      try {
        const html = await (await fetch(new URL('index.html', r.page), { cache: 'no-cache' })).text();
        moteur = { html, lu: Date.now() }; nouveauMoteur = true;
        ecrire(CLE_BO_MOTEUR, moteur);
      } catch { /* hors ligne : on garde l'ancien moteur */ }
    }
    let jours = bo.cache?.jours ?? null, calculeLe = bo.cache?.calculeLe ?? '', alerte = '';
    if (moteur?.html && (nouveauMoteur || json.sha !== bo.cache?.sha || !jours || !calculeLe.startsWith(today()))) {
      try { jours = await calculerServices(moteur.html, payload); calculeLe = `${today()} ${Date.now()}`; }
      catch (e) { alerte = ` Jours de back office indisponibles (${e.message}).`; }
    }
    bo.cache = { payload, sha: json.sha, lu: new Date().toISOString(), jours, calculeLe };
    ecrire(CLE_BO, bo.cache);
    const n = Object.keys(donneesBO(payload).absences ?? {}).length;
    bo.message = `Back office lu à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} : ${n} absence(s).${alerte}`;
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
