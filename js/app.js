// Point d'entrée : navigation, actions de l'interface, saisie/dictée, synchro automatique.

import { store, ui, sauverUi, choisirVue, sync, today, insts, absences, absencesSur, estOuvre, equipe, collab, cat, nomCollab, contexteAnalyse, appliquerAnalyse, conflitsDe, importerAgenda, effacerAgendaImporte, telephone, changerRdv, fuseau, arreterCalendrier, reglagesPlanif, reglagesBO, boEquipe, moi, categories, stockage, ECRAN_TELEPHONE } from './ui/ctx.js';
import { $, esc, toast, ouvrirDialogue, confirmer, telecharger, ICONES } from './ui/dom.js';
import { ouvrirTache, ouvrirAbsence, ouvrirCollab, ouvrirSaisieMasse } from './ui/forms.js';
import { basculerFait } from './ui/views/commun.js';
import * as vAujourdhui from './ui/views/aujourdhui.js';
import * as vPlanning from './ui/views/planning.js';
import * as vTaches from './ui/views/taches.js';
import * as vEquipe from './ui/views/equipe.js';
import * as vObligations from './ui/views/obligations.js';
import * as vAValider from './ui/views/avalider.js';
import * as vReglages from './ui/views/reglages.js';
import * as vPlanifier from './ui/views/planifier.js';
import * as vBackoffice from './ui/views/backoffice.js';
import * as vBoAnalyses from './ui/views/boAnalyses.js';
import { saisirJournal } from './ui/views/carteBO.js';
import { boActif } from './ui/bo.js';
import { ouvrirJourBO, ecrireJoursFixes } from './ui/formsBO.js';
import { imprimerMois, imprimerBureaux } from './ui/impressionBO.js';
import { analyser } from './core/voix.js';
import { creneauLibre, champsDate } from './core/agenda.js';
import { proposerCorrespondances } from './core/backoffice.js';
import { addDays, diffDays, fmtJour, fmtHeure, toMin, toHHMM } from './core/dates.js';
import { buildIcs } from './core/ics.js';
import { assainir, emptyData, merge } from './core/store.js';
import { donneesExemple } from './ui/exemple.js';
import { afficherCodeJumelage, scannerJumelage, traiterLienJumelage } from './ui/jumelage.js';
import { finAbsence, typeAbsence } from './core/equipe.js';
import { animerVue, chiffres, celebrer } from './ui/anime.js';
import { Stage } from './ui/stage.js';
import { etatObjectifs, franchis } from './core/objectifs.js';
import { ia, initIA, interpreterConsignes } from './ui/ia.js';
import { trierRegles, reconduire } from './core/consignes.js';
import { deplacerOccurrence } from './core/recurrentes.js';
import { heureDepuisY, planDeplacement, planEchange } from './core/glisser.js';
import { bureau, MSG_AUTORISER, initBureau, autoriserBureau, installerBureau, dicterBureau, pastille } from './ui/bureau.js';

const VERSION = '1.24.0';
globalThis.AM_VERSION = VERSION;

const VUES = {
  aujourdhui: { mod: vAujourdhui, nom: 'Aujourd’hui', icone: ICONES.aujourdhui },
  planning: { mod: vPlanning, nom: 'Planning', icone: ICONES.planning },
  taches: { mod: vTaches, nom: 'Tâches', icone: ICONES.taches },
  equipe: { mod: vEquipe, nom: 'Équipe', icone: ICONES.equipe },
  backoffice: { mod: vBackoffice, nom: 'Back office', icone: ICONES.backoffice },
  planifier: { mod: vPlanifier, nom: 'Planifier', icone: ICONES.calendrier },
  obligations: { mod: vObligations, nom: 'Obligations', icone: ICONES.obligations },
  avalider: { mod: vAValider, nom: 'À valider', icone: ICONES.avalider },
  reglages: { mod: vReglages, nom: 'Réglages', icone: ICONES.reglages },
};
// Onglets en pastilles dans le bandeau : les cinq vues principales, puis les outils (Réglages : roue dentée en haut).
const ONGLETS = ['aujourdhui', 'planning', 'taches', 'equipe', 'backoffice', 'obligations', '|', 'planifier', 'avalider'];

// ---------- Thème ----------
function appliquerTheme() {
  let t = 'auto';
  try { t = localStorage.getItem('am:theme') || 'auto'; } catch { /* stockage indisponible */ }
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t === 'sombre' ? 'dark' : 'light';
}
appliquerTheme();

// ---------- Navigation ----------
function lireRoute() {
  const [, vue = 'aujourdhui', query = ''] = location.hash.match(/^#\/([a-z]+)\??(.*)$/) ?? [];
  ui.vue = VUES[vue] ? vue : vue === 'plus' ? 'plus' : 'aujourdhui';
  const f = new URLSearchParams(query).get('f');
  if (f && ui.vue === 'taches') ui.filtreTaches = f;
}

function rendreNav() {
  const inbox = store.list('inbox').length;
  pastille(inbox);
  $('#bureau-installer').hidden = bureau.installation !== 'available';
  const nav = $('#nav');
  nav.innerHTML = ONGLETS.filter(id => id !== 'backoffice' || boActif()).map(id => {
    if (id === '|') return '<span class="sep" aria-hidden="true"></span>';
    const courant = ui.vue === id;
    const b = id === 'avalider' && inbox ? ` <span class="badge" aria-label="${inbox} à valider">${inbox}</span>` : '';
    return `<a href="#/${id}"${courant ? ' aria-current="page"' : ''}>${VUES[id].nom}${b}</a>`;
  }).join('');
  const reg = $('#lien-reglages');
  if (!reg.firstChild) reg.innerHTML = ICONES.reglages;
  if (ui.vue === 'reglages') reg.setAttribute('aria-current', 'page'); else reg.removeAttribute('aria-current');
  // Pastille active visible quand la rangée défile (iPhone).
  const actif = nav.querySelector('[aria-current]');
  if (actif && (actif.offsetLeft < nav.scrollLeft || actif.offsetLeft + actif.offsetWidth > nav.scrollLeft + nav.clientWidth)) nav.scrollLeft = actif.offsetLeft - 16;
}

function vuePlus() {
  return `<div class="stack">${['planifier', 'obligations', 'avalider', 'reglages'].map(id => `<a class="card row" href="#/${id}" style="text-decoration:none;color:inherit">${VUES[id].icone}<b>${VUES[id].nom}</b><span class="spacer"></span>${id === 'avalider' && store.list('inbox').length ? `<span class="badge">${store.list('inbox').length}</span>` : ''}<span class="faint">›</span></a>`).join('')}</div>`;
}

let rafRendu = 0;
function rendre() {
  cancelAnimationFrame(rafRendu);
  rafRendu = requestAnimationFrame(() => {
    // Conserver le focus d'un champ de recherche pendant la frappe.
    const actif = document.activeElement?.dataset?.input;
    const sel = actif ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    const v = VUES[ui.vue];
    $('#title').textContent = v ? v.mod.titre() : 'Plus';
    document.title = `${v ? v.nom : 'Plus'} · AgenceManager`;
    const vue = $('#view');
    vue.innerHTML = v ? v.mod.render() : vuePlus();
    if (ui.vue !== 'aujourdhui') Stage.mount(null);
    v?.mod.apresRendu?.();
    animerVue(vue, ui.vue);
    chiffres(vue, ui.vue);
    rendreNav();
    rendreSync();
    verifierObjectifs();
    if (actif) { const el = document.querySelector(`[data-input="${actif}"]`); if (el) { el.focus(); el.setSelectionRange(...sel); } }
  });
}

function rendreSync() {
  const b = $('#sync-state');
  // App Mac sans accès au réseau : le bouton d'état sert à le demander.
  const attente = bureau.besoinAcces() && sync.etat !== 'ok' && sync.etat !== 'encours';
  b.dataset.etat = attente ? 'pret' : sync.etat;
  b.querySelector('span').textContent = attente ? MSG_AUTORISER : sync.message;
  b.title = attente ? MSG_AUTORISER : sync.etat === 'erreur' ? sync.message : 'Synchroniser maintenant';
}

window.addEventListener('hashchange', () => { if (traiterLienJumelage()) return; lireRoute(); window.scrollTo(0, 0); rendre(); });
matchMedia(ECRAN_TELEPHONE).addEventListener('change', rendre); // pliage / dépliage du Fold, rotation
store.onChange(rendre);
sync.onChange(() => { rendreSync(); if (ui.vue === 'reglages') rendre(); });

// ---------- Actions ----------
const ACTIONS = {
  'nouvelle-tache': el => ouvrirTache({ preset: { date: el.dataset.date ?? today() } }),
  'ouvrir-tache': el => ouvrirTache({ id: el.dataset.id, occ: el.dataset.occ || null }),
  'ouvrir-rdv': el => ouvrirRdv(el.dataset.id),
  'basculer-fait': el => basculerFait(el.dataset.id, el.dataset.occ || null),
  'creer-ici': (el, e) => {
    if (e.target !== el) return;
    const min = Number(el.dataset.hmin) * 60 + Math.floor((e.offsetY / 52) * 2) * 30;
    ouvrirTache({ preset: { date: el.dataset.date, debut: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}` } });
  },
  semaine: el => { vPlanning.changerSemaine(Number(el.dataset.delta)); rendre(); },
  'choisir-jour': el => { ui.jour = el.dataset.date; rendre(); },
  'filtre-taches': el => { ui.filtreTaches = el.dataset.f; sauverUi(); history.replaceState(null, '', '#/taches'); rendre(); },
  'filtre-cat': el => { const c = el.dataset.cat; ui.catsTaches = ui.catsTaches.includes(c) ? ui.catsTaches.filter(x => x !== c) : [...ui.catsTaches, c]; sauverUi(); rendre(); },
  'onglet-equipe': el => { ui.ongletEquipe = el.dataset.o; sauverUi(); rendre(); },
  'vue-planning': el => { choisirVue('vuePlanningMobile', el.dataset.v); rendre(); },
  'plage-presence': el => { choisirVue('plagePresence', el.dataset.v); rendre(); },
  'vue-planif': el => { choisirVue('vuePlanif', el.dataset.v); rendre(); },
  'planif-semaine': el => { vPlanifier.changerSemaine(Number(el.dataset.delta)); rendre(); },
  'sem-choisir': el => { vPlanifier.choisirDeplacement({ k: el.dataset.k, id: el.dataset.id }); rendre(); },
  'sem-annuler': () => { vPlanifier.annulerDeplacement(); rendre(); },
  'sem-deposer': el => deposerSemaine(ui.semDeplacer, el.dataset.date),
  presence: el => { vEquipe.deplacerPresence(Number(el.dataset.delta)); rendre(); },
  'nouveau-collab': () => ouvrirCollab(),
  'ouvrir-collab': el => ouvrirCollab({ id: el.dataset.id }),
  'nouvelle-absence': el => ouvrirAbsence({ preset: { ...(el.dataset.collab ? { collab: el.dataset.collab } : {}), ...(el.dataset.date ? { du: el.dataset.date, au: el.dataset.date } : {}) } }),
  'ouvrir-absence': el => ouvrirAbsence({ id: el.dataset.id }),
  'valider-absence': el => { store.patch('absences', el.dataset.id, { statut: 'validee' }); toast('Absence validée'); },
  'planifier-oblig': el => planifierObligation(el.dataset.oblig, el.dataset.collab || null),
  'inbox-ouvrir': el => ouvrirDictee(el.dataset.id),
  'inbox-choisir': el => choisirCandidat(el.dataset.id, el.dataset.collab),
  'inbox-suppr': el => { const it = store.get('inbox', el.dataset.id); store.remove('inbox', el.dataset.id); toast('Dictée supprimée', { action: 'Annuler', onAction: () => store.put('inbox', { ...it, id: el.dataset.id }) }); },
  'memo-en-tache': el => { const m = store.get('memos', el.dataset.id); ouvrirTache({ preset: { titre: m.texte, date: '' }, onSave: () => store.remove('memos', el.dataset.id) }); },
  'suppr-memo': el => store.remove('memos', el.dataset.id),
  'sync-now': () => { if (bureau.besoinAcces()) { autoriserBureau({ store, sync, toast }); return; } if (!sync.config()) { location.hash = '#/reglages'; return; } sync.lancer(); },
  'sync-off': async () => { if (await confirmer('Déconnecter cet appareil de la synchro ? Les données restent sur l’appareil.')) { sync.configurer(null); rendre(); } },
  'cal-copier': async () => { try { await navigator.clipboard.writeText(store.reglages().calendrier?.url ?? ''); toast('Lien copié'); } catch { toast('Copie impossible : sélectionnez le lien à la main.'); } },
  'agenda-effacer': async () => { if (await confirmer('Effacer tous les rendez-vous importés du téléphone ? Ils reviendront au prochain import.')) { effacerAgendaImporte(); toast('Rendez-vous importés effacés'); } },
  'agenda-test': () => {
    const t = $('#agenda-test')?.value ?? '';
    if (!t.trim()) return toast('Collez d’abord un texte d’import.');
    const r = importerAgenda(t);
    toast(`${r.total} rendez-vous importé(s)${r.ignores ? `, ${r.ignores} ligne(s) illisible(s)` : ''}`);
  },
  'ajout-cat': () => { const r = store.reglages(); store.put('reglages', { ...r, id: 'general', categories: [...r.categories, { id: `cat-${Date.now().toString(36)}`, nom: 'Nouvelle catégorie', couleur: '#5F7781', duree: 60, objectifMois: 0, mots: [] }] }); },
  'export-ics': () => exporterIcs(),
  'export-json': () => telecharger(`agence-manager-${today()}.json`, JSON.stringify(store.data, null, 1), 'application/json'),
  'charger-exemple': async () => {
    if (equipe().length && !(await confirmer('Ajouter les données d’exemple à vos données actuelles ?'))) return;
    donneesExemple(store); toast('Exemple chargé'); location.hash = '#/planning';
  },
  'tout-effacer': async () => {
    if (!(await confirmer(sync.config() ? 'Effacer les données de cet appareil ? Celles du dépôt reviendront à la prochaine synchro : déconnectez d’abord la synchro pour repartir de zéro.' : 'Effacer toutes les données de cet appareil ? Exportez une sauvegarde avant.', { ok: 'Effacer', danger: true }))) return;
    store.replace(emptyData(0)); toast('Données effacées');
  },
  'planif-mois': el => { vPlanifier.changerMois(Number(el.dataset.delta)); rendre(); },
  'planif-retirer': el => { vPlanifier.basculerRetire(el.dataset.k); rendre(); },
  'planif-creer': () => {
    const n = vPlanifier.creer();
    toast(`${n} rendez-vous créé(s)`, { action: 'Voir le planning', onAction: () => { location.hash = '#/planning'; } });
  },
  'planif-deplacer': el => {
    const avant = store.get('taches', el.dataset.id);
    // moisRattache : un entretien de décembre reporté en janvier reste celui de décembre (janvier garde le sien à planifier).
    const rattache = el.dataset.rattache && el.dataset.rattache !== el.dataset.date.slice(0, 7) ? el.dataset.rattache : undefined;
    store.patch('taches', el.dataset.id, { ...champsDate(avant, el.dataset.date), debut: el.dataset.debut, fin: el.dataset.fin, moisRattache: rattache });
    toast(`Déplacé au ${fmtJour(el.dataset.date)} à ${fmtHeure(el.dataset.debut)}`, { action: 'Annuler', onAction: () => store.patch('taches', avant.id, { date: avant.date, au: avant.au, debut: avant.debut, fin: avant.fin, moisRattache: avant.moisRattache }) });
  },
  // Moment laissé exprès un jour de back office : plus proposé, tant que sa date ne change pas.
  'planif-garder-bo': el => {
    const t = store.get('taches', el.dataset.id);
    store.patch('taches', t.id, { gardeBO: t.date });
    toast('Date gardée', { action: 'Annuler', onAction: () => store.patch('taches', t.id, { gardeBO: t.gardeBO }) });
  },
  // Occurrence d'une tâche répétée tombée sur une absence : déplacée seule, ou annulée pour cette fois.
  'occ-deplacer': el => {
    const t = store.get('taches', el.dataset.id), occAvant = t.occ;
    const { occ, tache } = deplacerOccurrence(t, el.dataset.occ, el.dataset.date);
    store.patch('taches', t.id, { occ });
    const nid = store.put('taches', tache);
    toast(`« ${t.titre} » du ${fmtJour(el.dataset.occ)} déplacé au ${fmtJour(el.dataset.date)}`, { action: 'Annuler', onAction: () => { store.remove('taches', nid); store.patch('taches', t.id, { occ: occAvant }); } });
  },
  'occ-annuler': el => {
    const t = store.get('taches', el.dataset.id), occAvant = t.occ, d = el.dataset.occ;
    store.patch('taches', t.id, { occ: { ...(t.occ ?? {}), [d]: { ...(t.occ?.[d] ?? {}), annule: true } } });
    toast(`« ${t.titre} » du ${fmtJour(d)} annulé`, { action: 'Annuler', onAction: () => store.patch('taches', t.id, { occ: occAvant }) });
  },
  'planif-abandonner': el => {
    // Long arrêt : le moment du mois est annulé (pas supprimé), avec le motif ; celui du mois suivant reste à planifier.
    const avant = store.get('taches', el.dataset.id);
    const motif = `Abandonné : ${el.dataset.motif}`;
    store.patch('taches', avant.id, { statut: 'annule', nonDu: true, notes: avant.notes ? `${avant.notes}\n${motif}` : motif });
    toast('Moment abandonné', { action: 'Annuler', onAction: () => store.patch('taches', avant.id, { statut: avant.statut, notes: avant.notes, nonDu: avant.nonDu }) });
  },
  'planif-ia': async () => {
    const texte = (ui.consignesBrouillon ?? reglagesPlanif().consignesTexte ?? '').trim();
    if (!texte) return toast('Écrivez d’abord vos consignes.');
    ui.iaEnCours = true; rendre();
    try {
      const collabs = equipe().filter(c => c.actif !== false && c.id !== moi());
      const { regles, rejets } = await interpreterConsignes(texte, { today: today(), mois: ui.moisPlanif, collabs });
      // Les consignes remplacent les précédentes, sauf celles rattachées à un autre mois.
      const autresMois = (reglagesPlanif().regles ?? []).filter(r => r.mois && r.mois !== ui.moisPlanif);
      store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), regles: [...autresMois, ...regles], consignesTexte: texte } });
      ui.consignesBrouillon = undefined; ui.iaRejets = rejets;
      toast(regles.length ? `${regles.length} consigne(s) appliquée(s) : propositions recalculées` : 'Aucune consigne applicable');
    } catch (e) { toast(e.message, { duree: 7000 }); }
    finally { ui.iaEnCours = false; rendre(); }
  },
  'planif-regle-retirer': el => {
    const avant = reglagesPlanif().regles ?? [];
    vPlanifier.preference('regles', avant.filter((_, i) => i !== Number(el.dataset.i)));
    toast('Consigne retirée', { action: 'Annuler', onAction: () => vPlanifier.preference('regles', avant) });
  },
  'planif-regle-toujours': el => {
    const avant = reglagesPlanif().regles ?? [];
    const i = Number(el.dataset.i);
    vPlanifier.preference('regles', avant.map((r, j) => (j === i ? reconduire(r, null) : r)));
    toast('Consigne appliquée tous les mois', { action: 'Annuler', onAction: () => vPlanifier.preference('regles', avant) });
  },
  'planif-reconduire': el => {
    const avant = reglagesPlanif().regles ?? [];
    const { aReconduire } = trierRegles(avant, today());
    const visees = new Set(el.dataset.i !== undefined ? [avant[Number(el.dataset.i)]] : aReconduire);
    const mode = el.dataset.mode, moisCourant = today().slice(0, 7);
    const apres = avant.flatMap(r => !visees.has(r) ? [r] : mode === 'non' ? [] : [reconduire(r, mode === 'mois' ? moisCourant : null)]);
    vPlanifier.preference('regles', apres);
    const n = visees.size;
    toast(mode === 'non' ? `${n} consigne(s) retirée(s)` : `${n} consigne(s) gardée(s)${mode === 'mois' ? ' pour ce mois' : ' pour toujours'}`, { action: 'Annuler', onAction: () => vPlanifier.preference('regles', avant) });
  },
  'planif-regles-effacer': () => {
    const avant = reglagesPlanif();
    store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...avant, regles: [], consignesTexte: '' } });
    ui.consignesBrouillon = undefined; ui.iaRejets = [];
    toast('Consignes retirées', { action: 'Annuler', onAction: () => store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), regles: avant.regles, consignesTexte: avant.consignesTexte } }) });
  },
  'bo-suggestions': () => appliquerSuggestionsBO(),
  'bo-sousvue': el => { vBackoffice.choisirSousVue(el.dataset.v); rendre(); },
  'bo-semaine': el => { vBackoffice.changerSemaine(Number(el.dataset.delta)); rendre(); },
  'bo-aller': el => { vBackoffice.allerA(el.dataset.date); rendre(); },
  'bo-jour': el => ouvrirJourBO(el.dataset.date),
  'bo-ordre-monter': el => { vBackoffice.deplacerOrdre(Number(el.dataset.i), -1); rendre(); },
  'bo-ordre-descendre': el => { vBackoffice.deplacerOrdre(Number(el.dataset.i), 1); rendre(); },
  'bo-ordre-annuler': () => { ui.boOrdre = null; rendre(); },
  'bo-ordre-appliquer': () => {
    const o = ui.boOrdre;
    if (!o) return;
    const depuis = o.applyFrom < today() ? today() : o.applyFrom;
    store.put('boOrdres', { id: depuis, depuis, ordre: o.ids });
    ui.boOrdre = null;
    toast(`Nouvel ordre de passage appliqué à partir du ${fmtJour(depuis)}.`);
  },
  'bo-fixe-annuler': () => { ui.boFixes = null; rendre(); },
  'bo-fixe-appliquer': () => {
    const { from, liste, nouvelle, change } = vBackoffice.brouillonFixes();
    ui.boFixes = null;
    if (!change.length) return rendre();
    ecrireJoursFixes(nouvelle);
    toast(`Jours fixes appliqués à partir du ${fmtJour(from)}`, { action: 'Annuler', onAction: () => ecrireJoursFixes(liste) });
  },
  'saisie-masse': () => ouvrirSaisieMasse(),
  'bo-tache-ajout': () => { const ts = store.list('boTaches'); store.put('boTaches', { nom: 'Nouvelle tâche', desc: '', creneau: 'matin', ordre: Math.max(0, ...ts.map(t => t.ordre ?? 0)) + 1 }); },
  'bo-tache-suppr': el => { const t = store.get('boTaches', el.dataset.id); store.remove('boTaches', el.dataset.id); toast('Tâche supprimée', { action: 'Annuler', onAction: () => store.put('boTaches', t) }); },
  'bo-cal-retirer': el => { const x = store.get('boCalendrier', el.dataset.date); store.remove('boCalendrier', el.dataset.date); toast('Exception retirée', { action: 'Annuler', onAction: () => store.put('boCalendrier', x) }); },
  'bo-imprimer-mois': el => imprimerMois(el.dataset.mois),
  'bo-imprimer-bureaux': el => imprimerBureaux(el.dataset.mois),
  'bo-periode-equite': el => { vBoAnalyses.choisirPeriode('equite', el.dataset.v); rendre(); },
  'bo-periode-activite': el => { vBoAnalyses.choisirPeriode('activite', el.dataset.v); rendre(); },
  'bo-jour-bureaux': el => { vBoAnalyses.choisirJourBureaux(el.dataset.date); rendre(); },
  'jumeler-afficher': () => afficherCodeJumelage(),
  'jumeler-scanner': () => scannerJumelage(),
  capture: () => ouvrirCapture(),
  'bureau-autoriser': () => autoriserBureau({ store, sync, toast }),
  'bureau-installer': () => installerBureau(toast),
  dicter: el => dicter(el.closest('form').querySelector('input[name="texte"]')),
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || !ACTIONS[el.dataset.act]) return;
  if (el.tagName === 'A') e.preventDefault();
  e.stopPropagation();
  ACTIONS[el.dataset.act](el, e);
});

document.addEventListener('input', e => {
  if (e.target.dataset.input === 'recherche-taches') { ui.rechercheTaches = e.target.value; rendre(); }
  if (e.target.dataset.input === 'consignes-ia') ui.consignesBrouillon = e.target.value;
});

document.addEventListener('change', async e => {
  const el = e.target, k = el.dataset.change;
  if (!k) return;
  const r = store.reglages();
  if (k === 'reglage') store.put('reglages', { ...r, id: 'general', [el.dataset.k]: el.dataset.num != null ? Number(el.value) : el.value });
  if (k === 'theme') { try { localStorage.setItem('am:theme', el.value); } catch { /* ignoré */ } appliquerTheme(); }
  if (k === 'cat') {
    const cats = r.categories.map((c, i) => (i === Number(el.dataset.i)
      ? { ...c, [el.dataset.k]: el.dataset.k === 'mots' ? el.value.split(',').map(s => s.trim()).filter(Boolean) : el.dataset.num != null ? Number(el.value) : el.value } : c));
    store.put('reglages', { ...r, id: 'general', categories: cats });
  }
  if (k === 'cal-actif') {
    if (el.checked) {
      store.put('reglages', { ...r, id: 'general', calendrier: { ...(r.calendrier ?? {}), actif: true } });
      toast('Publication du calendrier…'); sync.lancer();
    } else if (await confirmer('Arrêter la publication ? Le lien et ses anciennes versions seront supprimés : les calendriers abonnés ne se mettront plus à jour. Republier créera un nouveau lien.', { ok: 'Supprimer le lien', danger: true })) {
      try { await arreterCalendrier(); toast('Calendrier dépublié, lien supprimé'); } catch (err) { toast(`Lien non supprimé : ${err.message}`, { duree: 7000 }); rendre(); }
    } else rendre();
  }
  if (k === 'planif-date' || k === 'planif-heure') { vPlanifier.modifier(el.dataset.k, k === 'planif-date' ? 'date' : 'debut', el.value); rendre(); }
  if (k === 'planif-act') {
    const acts = new Set(reglagesPlanif().activites);
    el.checked ? acts.add(el.dataset.a) : acts.delete(el.dataset.a);
    vPlanifier.preference('activites', ['de', 'em'].filter(a => acts.has(a)));
  }
  if (k === 'planif-opt') vPlanifier.preference(el.dataset.o, el.type === 'checkbox' ? el.checked : el.type === 'time' ? el.value : Math.max(1, Number(el.value) || 1));
  if (k === 'planif-exclu') {
    const ex = new Set(reglagesPlanif().exclus);
    el.checked ? ex.delete(el.dataset.id) : ex.add(el.dataset.id);
    vPlanifier.preference('exclus', [...ex]);
  }
  if (k === 'bo-actif' || k === 'bo-depot') {
    const b = reglagesBO();
    store.put('reglages', { ...r, id: 'general', backoffice: { ...b, ...(k === 'bo-actif' ? { actif: el.checked } : { depot: el.value.trim().replace(/^https?:\/\/github\.com\//, '') }) } });
    if (k === 'bo-actif' && el.checked) { toast('Lecture du back office…'); sync.lancer().then(() => { if (!Object.keys(reglagesBO().correspondance).length) appliquerSuggestionsBO(); }); }
  }
  if (k === 'bo-corr') {
    const b = reglagesBO();
    const corr = { ...b.correspondance };
    if (el.value) corr[el.dataset.bo] = el.value; else delete corr[el.dataset.bo];
    store.put('reglages', { ...r, id: 'general', backoffice: { ...b, correspondance: corr } });
  }
  if (k === 'bo-journal') saisirJournal(el);
  if (k === 'bo-reglage') {
    const val = el.type === 'checkbox' ? el.checked : el.dataset.num != null ? Number(el.value) || 0 : el.value;
    store.put('reglages', { ...r, id: 'general', backoffice: { ...reglagesBO(), [el.dataset.k]: val } });
  }
  if (k === 'bo-tache') store.patch('boTaches', el.dataset.id, { [el.dataset.k]: el.dataset.num != null ? Number(el.value) || 0 : el.value });
  if (k === 'bo-ordre-depuis' && ui.boOrdre) { ui.boOrdre = { ...ui.boOrdre, applyFrom: el.value || ui.boOrdre.from }; rendre(); }
  if (k === 'bo-fixe-jour') { vBackoffice.choisirFixe(Number(el.dataset.jour), el.value); rendre(); }
  if (k === 'bo-fixe-depuis') { vBackoffice.daterFixes(el.value); rendre(); }
  if (k === 'territoire') store.put('reglages', { ...r, id: 'general', territoire: el.value, usagesFeries: [] });
  if (k === 'usage-ferie') {
    const u = new Set(r.usagesFeries ?? []);
    el.checked ? u.add(el.dataset.u) : u.delete(el.dataset.u);
    store.put('reglages', { ...r, id: 'general', usagesFeries: [...u] });
  }
  if (k === 'cal-noms') store.put('reglages', { ...r, id: 'general', calendrier: { ...(r.calendrier ?? {}), nomsComplets: el.checked } });
  if (k === 'oblig-actif') store.patch('obligations', el.dataset.id, { actif: el.checked });
  if (k === 'oblig-periode') store.patch('obligations', el.dataset.id, { periodeMois: Math.max(1, Number(el.value) || 1) });
  if (k === 'oblig-alerte') store.patch('obligations', el.dataset.id, { alerteJours: Math.max(0, Number(el.value) || 0) });
  if (k === 'import-json') {
    try {
      const data = JSON.parse(await el.files[0].text());
      store.replace(merge(store.data, assainir(data))); toast('Sauvegarde importée et fusionnée');
    } catch { toast('Fichier illisible.'); }
  }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'f-sync') return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  const ancien = sync.config();
  const token = v.token.includes('•') ? ancien?.token : v.token.trim();
  if (!token) return toast('Collez la clé d’accès.');
  const { GitHubSync, nomDepot, nomCompte } = await import('./sync/github.js');
  const cfg = { owner: nomCompte(v.owner), repo: nomDepot(v.repo), token };
  // Le nom corrigé reste visible dans le champ, même si un message d'erreur suit.
  e.target.elements.owner.value = cfg.owner;
  e.target.elements.repo.value = cfg.repo;
  try {
    await new GitHubSync(cfg).verifier();
    sync.configurer(cfg);
    toast('Connexion réussie, synchronisation…');
    await sync.lancer();
  } catch (err) { toast(err.message || 'Échec de la connexion.', { duree: 7000 }); }
});

// ---------- Obligations ----------
function planifierObligation(obligId, collabId) {
  const o = store.get('obligations', obligId);
  const c = collabId ? collab(collabId) : null;
  const r = store.reglages();
  const d = today();
  // Votre présence compte aussi : vos congés écartent les jours proposés.
  const slot = creneauLibre({ depuis: addDays(d, 1), duree: o.duree ?? 60, collabs: [...(c ? [c.id] : []), ...(moi() ? [moi()] : [])], insts: insts(d, addDays(d, 45), { avecAgenda: true }),
    absencesSur, estOuvre, heureDebut: r.heureDebut, heureFin: r.heureFin });
  ouvrirTache({ preset: { titre: c ? `${o.titre} — ${c.prenom}` : o.titre, cat: o.cat, oblig: o.id, collabs: c ? [c.id] : [], date: slot?.date ?? '', debut: slot?.debut ?? '', fin: slot?.fin ?? '' } });
  if (slot) toast(`Créneau proposé : ${fmtJour(slot.date)} à ${fmtHeure(slot.debut)}`);
}

// ---------- Outil back office ----------
function appliquerSuggestionsBO() {
  const b = reglagesBO();
  const sugg = proposerCorrespondances(boEquipe(), equipe());
  const corr = { ...b.correspondance };
  let n = 0;
  for (const s of sugg) if (s.amId && !corr[s.boId]) { corr[s.boId] = s.amId; n++; }
  store.put('reglages', { ...store.reglages(), id: 'general', backoffice: { ...b, correspondance: corr } });
  const aVerifier = sugg.filter(s => s.certitude === 'probable').length;
  toast(`${n} correspondance(s) proposée(s)${aVerifier ? `, dont ${aVerifier} à vérifier` : ''}`);
}

// ---------- Rendez-vous de l'agenda du téléphone ----------
// Modifiables quand ils viennent d'AM Agenda (Android) et que le téléphone l'autorise ; sinon en lecture seule.
function ouvrirRdv(id) {
  const r = store.get('agenda', id);
  if (!r) return;
  const tel = !!r.ref, lu = tel ? telephone()?.lu : store.get('reglages', 'agendaIphone')?.dernierImport;
  const quand = r.journee ? `${fmtJour(r.date)}${r.jusqu ? ` → ${fmtJour(r.jusqu)}` : ''} · journée` : `${fmtJour(r.date)} · ${fmtHeure(r.debut)}${r.fin ? `–${fmtHeure(r.fin)}` : ''}`;
  const origine = `<div class="small muted">Calendrier « ${esc(r.calendrier || '?')} » du téléphone${lu ? ` · lu le ${esc(new Date(lu).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}` : ''}</div>`;
  const corps = r.modifiable ? `<form class="dlg-body" id="f-rdv" autocomplete="off">${origine}
      <div class="fields">
        <label class="field f-6"><span>Titre</span><input type="text" name="titre" value="${esc(r.titre)}" required maxlength="300"></label>
        <label class="field f-2"><span>Date</span><input type="date" name="date" value="${esc(r.date)}" required></label>
        <label class="field f-2"><span>Début <span class="faint">(vide = journée)</span></span><input type="time" name="debut" value="${esc(r.debut)}"></label>
        <label class="field f-2"><span>Fin</span><input type="time" name="fin" value="${esc(r.fin)}"></label>
      </div>
      <p class="small muted" style="margin:0">Changé dans le téléphone à son prochain passage.${r.ref.includes('@') ? ' Rendez-vous répété : seule cette date change.' : ''}</p></form>`
    : `<div class="dlg-body"><div><b>${esc(quand)}</b></div>${origine}
      <p class="small muted" style="margin:0">${tel ? 'À modifier dans l’agenda du téléphone : ce rendez-vous a des invités, se répète sans être rattaché à un compte, ou son calendrier est en lecture seule.' : 'Pour le modifier, changez-le dans l’agenda du téléphone : il sera mis à jour au prochain import.'}</p></div>`;
  ouvrirDialogue(`
    <div class="dlg-head"><h2>📅 ${esc(r.titre)}</h2><button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    ${corps}
    <div class="dlg-foot">${r.modifiable ? '<button class="btn danger" data-suppr>Supprimer</button>' : ''}<span class="spacer"></span>
      <button class="btn" data-copier>Créer une tâche liée</button>
      ${r.modifiable ? '<button class="btn primary" type="submit" form="f-rdv">Enregistrer</button>' : '<button class="btn primary" data-close>Fermer</button>'}</div>`, {
    onMount: (dlg, fermer) => {
      dlg.querySelector('[data-copier]').onclick = () => {
        fermer();
        setTimeout(() => ouvrirTache({ preset: { titre: `Préparer : ${r.titre}`, date: r.date, debut: '', fin: '' } }), 0);
      };
      dlg.querySelector('[data-suppr]')?.addEventListener('click', async () => {
        fermer();
        if (!(await confirmer(`Supprimer « ${r.titre} » de l’agenda du téléphone ?`, { ok: 'Supprimer', danger: true }))) return;
        changerRdv(id, 'supprimer');
        toast('Rendez-vous supprimé, le téléphone suivra');
      });
      dlg.querySelector('#f-rdv')?.addEventListener('submit', e => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.target));
        const titre = v.titre.trim();
        if (!titre || !v.date) return toast('Le titre et la date sont obligatoires.');
        if (v.debut && v.fin && toMin(v.fin) <= toMin(v.debut)) return toast('La fin doit être après le début.');
        const fin = !v.debut ? '' : v.fin || toHHMM(Math.min(toMin(v.debut) + 60, 23 * 60 + 59));
        const c = {};
        if (titre !== r.titre) c.t = titre;
        if (v.date !== r.date || v.debut !== (r.debut || '') || fin !== (r.fin || '')) {
          // Journée sur plusieurs jours : garde sa durée.
          Object.assign(c, { d: v.date, h: v.debut, f: fin, ...(r.jusqu && !v.debut ? { x: addDays(v.date, diffDays(r.date, r.jusqu)) } : {}) });
        }
        fermer();
        if (!Object.keys(c).length) return;
        changerRdv(id, 'modifier', c);
        toast('Rendez-vous modifié, le téléphone suivra');
      });
    },
  });
}

// ---------- Dictées à valider ----------
function ouvrirDictee(id) {
  const it = store.get('inbox', id);
  const a = it.analyse ?? {};
  const retirer = () => store.remove('inbox', id);
  if (a.action === 'absence') return ouvrirAbsence({ preset: { collab: a.collab ?? undefined, type: a.type, du: a.du, au: a.au, portionDebut: a.portionDebut, portionFin: a.portionFin }, onSave: retirer });
  if (a.action === 'memo') { store.put('memos', { texte: a.texte, date: today() }); return retirer(); }
  ouvrirTache({ preset: { titre: a.titre ?? it.texte, cat: a.cat, date: a.date ?? '', debut: a.debut ?? '', fin: a.fin ?? '', collabs: a.collabs ?? [] }, onSave: retirer });
}

function choisirCandidat(id, collabId) {
  const it = store.get('inbox', id);
  const a = { ...it.analyse };
  if (a.action === 'absence') a.collab = collabId; else a.collabs = [...new Set([...(a.collabs ?? []), collabId])];
  a.candidats = [];
  a.raisons = (a.raisons ?? []).filter(r => !r.startsWith('plusieurs'));
  a.ok = !a.raisons.length;
  if (a.ok) {
    store.remove('inbox', id);
    appliquerAnalyse(it.texte, a, { source: it.source });
    toast(a.action === 'absence' ? 'Absence ajoutée' : `Ajouté : ${a.titre}`);
  } else store.put('inbox', { ...it, id, analyse: a });
}

// ---------- Saisie en langage naturel ----------
function resumer(a) {
  if (a.action === 'memo') return `→ Mémo : ${esc(a.texte)}`;
  const raisons = a.raisons?.length ? `<div style="color:var(--warn);margin-top:4px">À valider : ${esc(a.raisons.join(', '))}</div>` : '';
  if (a.action === 'absence') {
    return `→ <b>Absence</b> · ${esc(a.collab ? nomCollab(a.collab) : '?')} · ${esc(typeAbsence(a.type).nom)}${a.du ? ` · ${esc(fmtJour(a.du))}${a.au !== a.du ? ` → ${esc(fmtJour(a.au))}` : ''}` : ''}${a.portionDebut !== 'journee' ? ` (${a.portionDebut === 'matin' ? 'matin' : 'après-midi'})` : ''}${raisons}`;
  }
  const cs = a.date ? conflitsDe({ ...a, key: '__apercu', statut: 'afaire' }) : [];
  const alerte = cs.length ? `<div style="color:var(--danger);margin-top:4px">⚠ ${esc(cs.map(c => c.texte).join(' · '))}</div>` : '';
  return `${alerte}→ <b>${esc(a.titre)}</b> · <span class="dot" style="--c:${esc(cat(a.cat).couleur)};display:inline-block"></span> ${esc(cat(a.cat).nom)}${a.catDevinee ? ' <span class="faint">(par défaut)</span>' : ''}
    · ${a.date ? esc(fmtJour(a.date)) : 'sans date'}${a.debut ? ` · ${esc(fmtHeure(a.debut))}–${esc(fmtHeure(a.fin))}` : ''}${a.collabs?.length ? ` · ${esc(a.collabs.map(id => nomCollab(id)).join(', '))}` : ''}${raisons}`;
}

function brancherCapture(form, apres) {
  const input = form.querySelector('input[name="texte"]');
  const preview = form.querySelector('.preview');
  const maj = () => {
    const t = input.value.trim();
    preview.hidden = t.length < 3;
    if (!preview.hidden) preview.innerHTML = resumer(analyser(t, contexteAnalyse()));
  };
  input.addEventListener('input', maj);
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) preview.hidden = true; }, 200));
  input.addEventListener('focus', maj);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const t = input.value.trim();
    if (!t) return;
    const a = analyser(t, contexteAnalyse());
    const res = appliquerAnalyse(t, a);
    input.value = ''; preview.hidden = true;
    apres?.();
    if (res.col === 'inbox') toast(`À valider : ${a.raisons.join(', ') || 'phrase non comprise'}`, { action: 'Voir', onAction: () => { location.hash = '#/avalider'; } });
    else {
      const label = res.col === 'taches' ? `Ajouté : ${a.titre}${a.date ? `, ${fmtJour(a.date)}` : ''}${a.debut ? ` ${fmtHeure(a.debut)}` : ''}` : res.col === 'absences' ? 'Absence ajoutée' : 'Mémo ajouté';
      toast(label, { action: 'Annuler', onAction: () => store.remove(res.col, res.id) });
    }
  });
  input.dispatchEvent(new Event('input'));
}

function ouvrirCapture() {
  ouvrirDialogue(`
    <div class="dlg-head"><h2>Ajouter</h2><button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <form class="dlg-body" id="capture-dlg" autocomplete="off" style="position:relative">
      <div class="row" style="flex-wrap:nowrap">
        <input type="text" name="texte" placeholder="« Coaching Marc jeudi 10h »" autofocus enterkeyhint="done" aria-label="Phrase à ajouter">
        <button class="btn icon" type="button" data-act="dicter" aria-label="Dicter"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
      </div>
      <div class="preview" hidden style="position:static"></div>
      <div class="row"><button class="btn primary" type="submit">Ajouter</button><span class="spacer"></span>
        <button class="btn small ghost" type="button" data-close data-act="nouvelle-tache" data-date="${today()}">Formulaire complet</button></div>
      <p class="tiny faint" style="margin:0">Astuce : sur iPhone, le micro du clavier permet aussi de dicter.</p>
    </form>`, { onMount: (dlg, fermer) => brancherCapture(dlg.querySelector('#capture-dlg'), fermer) });
}

function dicter(input) {
  if (bureau.dictee) { dicterBureau(input); return; }
  // Dans l'app Mac, la reconnaissance du navigateur ne marche pas : la dictée du Mac écrit dans le champ.
  const SR = bureau.artefact ? null : globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR && bureau.artefact) { input.focus(); toast('Pour dicter, appuyez deux fois sur la touche fn (🌐) : la dictée du Mac écrit dans le champ.', { duree: 6000 }); return; }
  if (!SR) { input.focus(); toast('Utilisez le micro du clavier pour dicter.'); return; }
  const rec = new SR();
  rec.lang = 'fr-FR'; rec.interimResults = true; rec.maxAlternatives = 1;
  rec.onresult = ev => { input.value = [...ev.results].map(r => r[0].transcript).join(' '); input.dispatchEvent(new Event('input')); };
  rec.onerror = ev => toast(ev.error === 'not-allowed' ? 'Micro non autorisé.' : 'Dictée interrompue.');
  rec.onend = () => input.focus();
  rec.start();
  toast('Parlez…', { duree: 2500 });
}

// ---------- Export calendrier ----------
function exporterIcs() {
  const d = today(), fin = addDays(d, 56);
  const ics = buildIcs({
    insts: insts(d, fin), equipe: equipe(), categorie: cat, nomsComplets: $('#ics-noms')?.checked,
    absences: absences().filter(a => a.du <= fin && finAbsence(a) >= d), fin, rappelMinutes: store.reglages().rappelMinutes, fuseau: fuseau(),
  });
  telecharger(`agence-manager-${d}.ics`, ics, 'text/calendar');
}

// ---------- Célébrations ----------
// Seulement quand une action de l'utilisateur fait franchir un objectif du mois : jamais au chargement,
// au réveil, au retour du réseau, sur une synchro ni sur un changement de réglage.
let objectifsAvant = null, derniereAction = 0, rebaser = true;
const fetes = new Set();
['pointerup', 'keydown', 'submit'].forEach(t => document.addEventListener(t, () => { derniereAction = performance.now(); }, true));
const rebase = () => { rebaser = true; };
window.addEventListener('online', rebase);
window.addEventListener('pageshow', rebase);
document.addEventListener('visibilitychange', () => { if (!document.hidden) rebase(); });
store.onChange(() => { if (sync.enCours) rebase(); });
function verifierObjectifs() {
  const d = today(), mois = d.slice(0, 7);
  const debut = `${mois}-01`, fin = addDays(addDays(debut, 31).slice(0, 8) + '01', -1);
  const etat = new Map(etatObjectifs(categories(), insts(debut, fin)).map(o => [o.id, o]));
  const avant = objectifsAvant;
  objectifsAvant = etat;
  if (rebaser || document.hidden || performance.now() - derniereAction > 2500) { rebaser = false; return; }
  const msgs = [];
  for (const id of franchis(avant, etat)) {
    const cle = `${mois}|${id}`;
    if (fetes.has(cle)) continue;
    fetes.add(cle);
    const o = etat.get(id);
    msgs.push(`Objectif du mois atteint : ${o.nom} (${o.fait}/${o.obj})`);
  }
  if (msgs.length) celebrer(msgs);
}

// ---------- Synchro automatique ----------
let syncTimer;
const planifierSync = (delai = 2000) => { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync.lancer(), delai); };
// Saisie pendant une synchro : avant la fusion elle est rattrapée par reconcilier (ctx.js), après la fusion
// elle demande une nouvelle synchro. Les écritures de la synchro elle-même ne relancent rien.
store.onChange(() => {
  if (!sync.config()) return;
  if (!sync.enCours) planifierSync();
  else if (sync.fusionnee) sync.relancer = true;
});
stockage.signaler = () => toast(sync.config()
  ? 'Stockage plein : vos dernières modifications ne sont pas enregistrées sur cet appareil. Synchronisez-les maintenant.'
  : 'Stockage plein : vos dernières modifications ne sont pas enregistrées sur cet appareil. Exportez vos données (Réglages).',
{ duree: 15000, action: sync.config() ? 'Synchroniser' : 'Exporter', onAction: () => (sync.config() ? sync.lancer() : ACTIONS['export-json']()) });
sync.telephoneLu = ({ changements, erreur }) => {
  if (erreur) toast(`Le téléphone n’a pas pu modifier un rendez-vous : ${erreur}`, { duree: 8000 });
  else if (changements) toast(`${changements} changement(s) reçu(s) du calendrier du téléphone`);
};
sync.agendaImporte = r => toast(`Agenda iPhone : ${r.total} rendez-vous à jour${r.supprimes ? `, ${r.supprimes} retiré(s)` : ''}`);
sync.nouvellesDictees = n => toast(`${n} dictée(s) reçue(s) de la montre`, { action: 'Voir', onAction: () => { location.hash = store.list('inbox').length ? '#/avalider' : '#/planning'; } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { rendre(); planifierSync(300); } });
window.addEventListener('online', () => planifierSync(300));
setInterval(() => { if (document.visibilityState === 'visible') sync.lancer(); }, 60000);

// ---------- Planifier, vue semaine : déplacer un moment d'un jour à l'autre ----------
function deposerSemaine(cible, date) {
  if (!cible || !date) return;
  const r = vPlanifier.deplacer(cible, date);
  rendre();
  if (r.message) toast(r.message, { duree: r.message.includes('Attention') ? 7000 : 4000, ...(r.annuler ? { action: 'Annuler', onAction: () => { r.annuler(); rendre(); } } : {}) });
}
// Glisser-déposer (Mac) : même effet que ⇄ puis « Déplacer ici ».
let glisse = null;
document.addEventListener('dragstart', e => {
  const el = e.target.closest?.('[data-drag]');
  if (!el) return;
  glisse = { k: el.dataset.k, id: el.dataset.id };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', el.dataset.k || el.dataset.id);
});
document.addEventListener('dragover', e => {
  const jour = glisse && e.target.closest?.('.sem-jour[data-date]');
  if (!jour) return;
  e.preventDefault();
  document.querySelectorAll('.sem-jour.survol').forEach(x => x !== jour && x.classList.remove('survol'));
  jour.classList.add('survol');
});
document.addEventListener('drop', e => {
  const jour = glisse && e.target.closest?.('.sem-jour[data-date]');
  if (!jour) return;
  e.preventDefault();
  const cible = glisse; glisse = null;
  deposerSemaine(cible, jour.dataset.date);
});
document.addEventListener('dragend', () => { glisse = null; document.querySelectorAll('.sem-jour.survol').forEach(x => x.classList.remove('survol')); });

// ---------- Planning : glisser une plage pour la déplacer, ou la déposer sur une autre pour les échanger (Mac) ----------
let plage = null;
const PLAGE = el => ({ id: el.dataset.id, occ: el.dataset.occ || '', date: el.dataset.date, debut: el.dataset.debut });
const cibleDrop = e => {
  const ev = e.target.closest?.('.ev[data-drag-plan]');
  // Le bloc saisi survole souvent sa propre position : on vise alors la colonne.
  if (ev && !(ev.dataset.id === plage?.id && (ev.dataset.occ ?? '') === (plage?.occ ?? ''))) return { ev };
  const col = e.target.closest?.('.daycol[data-date]');
  if (col) return { col };
  const jour = e.target.closest?.('.week-allday [data-jour-date]');
  return jour ? { jour } : null;
};
function appliquerPlan(plan, texte, ids) {
  const avant = Object.keys(plan.patchs).map(id => store.get('taches', id));
  let nouveaux = [];
  store.lot(() => {
    for (const [id, champs] of Object.entries(plan.patchs)) store.patch('taches', id, champs);
    nouveaux = plan.nouvelles.map(t => store.put('taches', t));
  });
  const alertes = [...new Set([...ids, ...nouveaux].flatMap(id => { const t = store.get('taches', id); return t?.date && !t.rec?.freq ? conflitsDe(t).map(c => c.texte) : []; }))];
  toast(alertes.length ? `${texte} · Attention : ${alertes.join(', ')}` : texte, { duree: alertes.length ? 7000 : 4000, action: 'Annuler', onAction: () => store.lot(() => {
    for (const t of avant) { const { id, _t, _tf, ...champs } = t; store.put('taches', { id, ...champs }); }
    for (const id of nouveaux) store.remove('taches', id);
  }) });
}
document.addEventListener('dragstart', e => {
  const el = e.target.closest?.('[data-drag-plan]');
  if (!el) return;
  plage = { ...PLAGE(el), prise: e.clientY - el.getBoundingClientRect().top };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', el.dataset.id);
});
document.addEventListener('dragover', e => {
  const c = plage && cibleDrop(e);
  if (!c) return;
  e.preventDefault();
  const el = c.ev ?? c.col ?? c.jour;
  document.querySelectorAll('.survol-plage').forEach(x => x !== el && x.classList.remove('survol-plage'));
  el.classList.add('survol-plage');
});
document.addEventListener('drop', e => {
  const c = plage && cibleDrop(e);
  if (!c) return;
  e.preventDefault();
  const src = plage; plage = null;
  document.querySelectorAll('.survol-plage').forEach(x => x.classList.remove('survol-plage'));
  const carte = new Map(store.list('taches').map(t => [t.id, t]));
  if (c.ev) {
    const dst = PLAGE(c.ev);
    const plan = planEchange(carte, src, dst);
    if (plan) appliquerPlan(plan, `Échangé avec « ${store.get('taches', dst.id)?.titre ?? ''} »`, [src.id, dst.id]);
    return;
  }
  const date = (c.col ?? c.jour).dataset.date ?? c.jour.dataset.jourDate;
  const debut = c.col ? heureDepuisY(e.clientY - c.col.getBoundingClientRect().top - src.prise, Number(c.col.dataset.hmin)) : '';
  const plan = planDeplacement(carte, src, { date, debut });
  if (plan) appliquerPlan(plan, debut ? `Déplacé au ${fmtJour(date)} à ${fmtHeure(debut)}` : `Déplacé au ${fmtJour(date)} (journée)`, [src.id]);
});
document.addEventListener('dragend', () => { plage = null; document.querySelectorAll('.survol-plage').forEach(x => x.classList.remove('survol-plage')); });

// ---------- Démarrage ----------
// App Mac (artefact Claude installé) : réseau, menus, Dock ; rien sur le site web.
initBureau({ store, sync, toast, actions: {
  nouvelleTache: () => ouvrirTache({ preset: { date: today() } }),
  synchroniser: () => ACTIONS['sync-now'](),
} });
bureau.onChange(() => rendre());
initIA();
ia.onChange(() => rendre());
// Consignes datées dont la dernière date est passée : retirées sans question.
function nettoyerConsignes() {
  const p = reglagesPlanif();
  const { retirees } = trierRegles(p.regles, today());
  if (retirees.length) store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...p, regles: (p.regles ?? []).filter(r => !retirees.includes(r)) } });
}
nettoyerConsignes();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') nettoyerConsignes(); });
traiterLienJumelage();
lireRoute();
brancherCapture($('#capture-top'));
document.addEventListener('keydown', e => {
  if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !$('#dlg').open) { e.preventDefault(); ouvrirTache({ preset: { date: today() } }); }
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#capture-top input').focus(); }
});
rendre();
if (sync.config()) planifierSync(200);
// Hors ligne uniquement en production (HTTPS) : en local, le cache masquerait les modifications.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !bureau.artefact) {
  // Nouvelle version installée : recharger une fois pour l'utiliser tout de suite.
  const avaitUneVersion = !!navigator.serviceWorker.controller;
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!avaitUneVersion || recharge || $('#dlg').open) return;
    recharge = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
