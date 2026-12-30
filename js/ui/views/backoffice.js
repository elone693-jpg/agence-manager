// Écran « Back office » : qui est de back office chaque jour, bureaux, équité, activité.
// Visible seulement une fois les données de l'ancien outil reprises (boActif).

import { esc, ICONES } from '../dom.js';
import { ui, today, nomCollab, choisirVue, semaineParDefaut, reglagesBO, bo } from '../ctx.js';
import { ancienOutilModifie } from '../../core/migrationBO.js';
import { boActif, planBO, entreeBO } from '../bo.js';
import { addDays, dow, fmtCourt, isoWeek, mondayOf, nomJour } from '../../core/dates.js';
import { calculerRotation, dutyIds, fixeLe } from '../../core/rotation.js';
import { ordreBrouillon, prochainsTours, consequences, poserJourFixe, premierJour } from '../../core/boActions.js';
import { listeConsequences } from '../formsBO.js';
import { joursARisque } from '../../core/bureaux.js';
import { majuscule } from './commun.js';

export const titre = () => 'Back office';

ui.boSousVue = ui.vues?.boSousVue ?? 'planning';
ui.boSemaine = semaineParDefaut(today());
ui.boOrdre = null; // brouillon de l'ordre de passage : { from, ids, applyFrom }
ui.boFixes = null; // brouillon des jours fixes : { from, jours: { 0..4: id | '' } }

// Sous-vues : Planning ici ; Bureaux, Équité et Activité ajoutées par boAnalyses.js.
export const SOUS_VUES = { planning: { nom: 'Planning', render: () => renderPlanning() } };
export const choisirSousVue = v => { if (SOUS_VUES[v]) choisirVue('boSousVue', v); };
export const changerSemaine = delta => { ui.boSemaine = delta ? addDays(ui.boSemaine, delta) : semaineParDefaut(today()); ui.boOrdre = null; ui.boFixes = null; };
export const allerA = date => { ui.boSemaine = mondayOf(date); choisirVue('boSousVue', 'planning'); };

export const noms = ids => ids.map(id => nomCollab(id, true)).join(', ');

export function render() {
  if (!boActif()) {
    return `<section class="card"><header><h2>Back office</h2></header>
      <p style="margin:0">Les écrans du back office apparaîtront après la synchro avec l’appareil où la reprise du back office a été faite.</p></section>`;
  }
  const v = SOUS_VUES[ui.boSousVue] ? ui.boSousVue : 'planning';
  const onglets = `<div class="seg" role="group" aria-label="Back office" style="margin-bottom:12px">${Object.entries(SOUS_VUES)
    .map(([k, s]) => `<button data-act="bo-sousvue" data-v="${k}" aria-pressed="${k === v}">${esc(s.nom)}</button>`).join('')}</div>`;
  const ancien = ancienOutilModifie(reglagesBO(), bo.cache?.sha)
    ? '<div class="alert warn bo-ancien-modifie" style="margin-bottom:12px">L’ancien outil back office a changé depuis la reprise : ces changements ne sont pas lus ici. Saisissez absences et échanges dans AgenceManager.</div>' : '';
  return ancien + onglets + SOUS_VUES[v].render();
}

// Barre de semaine commune au Planning et aux Bureaux.
export function barreSemaine(extra = '') {
  const l = ui.boSemaine;
  return `<div class="plan-bar">
    <button class="btn icon" data-act="bo-semaine" data-delta="-7" aria-label="Semaine précédente">${ICONES.gauche}</button>
    <button class="btn" data-act="bo-semaine" data-delta="0">Cette semaine</button>
    <button class="btn icon" data-act="bo-semaine" data-delta="7" aria-label="Semaine suivante">${ICONES.droite}</button>
    <h2>${esc(fmtCourt(l))} – ${esc(fmtCourt(addDays(l, 4)))} <span class="pill">S${isoWeek(l)}</span></h2>
    <span class="spacer"></span>${extra}</div>`;
}

function renderPlanning() {
  const l = ui.boSemaine, d = today();
  const plan = planBO(l, addDays(l, 4));
  const jours = Array.from({ length: 5 }, (_, i) => addDays(l, i));
  const jour = x => {
    const P = plan[x];
    const ent = `<header class="row"><b>${esc(majuscule(nomJour(dow(x)).slice(0, 3)))}. ${esc(fmtCourt(x))}</b>${P.manual ? '<span class="pill accent bo-manuel" title="Choix manuel">manuel</span>' : ''}<span class="spacer"></span>
      <button class="btn small ghost" data-act="bo-jour" data-date="${x}" aria-label="Changer le ${esc(fmtCourt(x))}">Changer</button></header>`;
    if (P.ferie) return `<section class="card sem-jour bo-ferie${x === d ? ' today' : ''}" data-date="${x}">${ent}<span class="pill danger">${esc(P.ferie)}</span></section>`;
    const qui = P.relais
      ? `Matin : ${esc(noms(P.matin) || 'personne')}<br>Après-midi : ${esc(noms(P.apresmidi) || 'personne')}`
      : esc(noms(dutyIds(P)) || 'personne');
    const manque = P.short.matin || P.short.apresmidi;
    const abs = P.absents.map(a => nomCollab(a.id, true) + (a.p === 'matin' ? ' (mat.)' : a.p === 'apresmidi' ? ' (ap.-m.)' : '')).join(', ');
    return `<section class="card sem-jour${x === d ? ' today' : ''}" data-date="${x}">${ent}
      <div class="bo-qui${manque ? ' bo-manque' : ''}">${qui}${P.fixe && !P.manual && dutyIds(P).includes(P.fixe) ? ' <span class="pill bo-fixe">jour fixe</span>' : ''}</div>
      ${P.doublure.length ? `<div class="tiny muted">avec ${esc(noms(P.doublure))} en doublure</div>` : ''}
      ${P.fixe && !P.manual && P.absents.some(a => a.id === P.fixe) ? `<div class="tiny muted">Jour fixe de ${esc(nomCollab(P.fixe, true))}, absent(e)</div>` : ''}
      ${manque ? '<div class="tiny bo-alerte">Back office non couvert</div>' : ''}
      ${abs ? `<div class="abs-line">Absents : ${esc(abs)}</div>` : ''}</section>`;
  };
  const pdf = `<button class="btn" data-act="bo-imprimer-mois" data-mois="${addDays(l, 2).slice(0, 7)}">PDF du mois</button>`;
  return `${barreSemaine(pdf)}
    <div class="sem-grille bo-grille" style="margin-bottom:16px">${jours.map(jour).join('')}</div>
    <div class="bo-panneaux">${panneauOrdre()}${panneauFixes()}${panneauRisques()}</div>`;
}

// Premier jour ouvré non fermé à partir de la semaine affichée (ou d'aujourd'hui).
function debutOrdre() {
  let x = ui.boSemaine > today() ? ui.boSemaine : today();
  const e = entreeBO();
  for (let i = 0; i < 30 && (dow(x) > 4 || e.ferie(x)); i++) x = addDays(x, 1);
  return x;
}

export function ordreDeBase() {
  const F = debutOrdre(), e = entreeBO(), C = Object.fromEntries(e.equipe.map(c => [c.id, c]));
  const plan = planBO(F, addDays(F, 62));
  return { F, plan, ids: (plan[F]?.queue ?? []).filter(id => C[id]?.actif && (!C[id].fin || C[id].fin >= F)) };
}

export function deplacerOrdre(i, delta) {
  const { F, ids } = ordreDeBase();
  const liste = [...(ui.boOrdre?.from === F ? ui.boOrdre.ids : ids)];
  const j = i + delta;
  if (j < 0 || j >= liste.length) return;
  [liste[i], liste[j]] = [liste[j], liste[i]];
  ui.boOrdre = { from: F, ids: liste, applyFrom: ui.boOrdre?.applyFrom ?? F };
}

function panneauOrdre() {
  const { F, plan, ids: base } = ordreDeBase(), e = entreeBO(), to = addDays(F, 62);
  const dr = ui.boOrdre?.from === F ? ui.boOrdre : null;
  const liste = dr ? dr.ids : base, modifie = !!dr && dr.ids.join() !== base.join();
  const applyFrom = dr?.applyFrom ?? F;
  const p2 = modifie ? calculerRotation({ ...e, ordres: ordreBrouillon(e.ordres, liste, applyFrom), from: F, to }) : plan;
  const nxt = prochainsTours(p2), prev = modifie ? prochainsTours(plan) : nxt;
  const fmt = x => (x ? (x === today() ? 'Aujourd’hui' : `${nomJour(dow(x)).slice(0, 3)}. ${fmtCourt(x)}`) : '–');
  const C = Object.fromEntries(e.equipe.map(c => [c.id, c]));
  const jourFixe = id => [0, 1, 2, 3, 4].filter(j => fixeLe(e.reglages.joursFixes, premierJour(j, F)) === id).map(j => nomJour(j).slice(0, 3).toLowerCase()).join(', ');
  const lignes = liste.map((id, i) => {
    const c = C[id], ab = e.absenceDe(id, F, 'matin') || e.absenceDe(id, F, 'apresmidi');
    const note = c?.debut && c.debut > F ? `<span class="pill">Arrive le ${esc(fmtCourt(c.debut))}</span>` : ab ? '<span class="pill warn">Absent</span>' : '';
    const change = modifie && prev[id] !== nxt[id];
    return `<li class="row${change ? ' bo-change' : ''}"><span class="pill">${i + 1}</span><b>${esc(nomCollab(id))}</b>${note}${jourFixe(id) ? `<span class="pill">Fixe : ${esc(jourFixe(id))}</span>` : ''}<span class="spacer"></span>
      <span class="small">${change ? `<s>${esc(fmt(prev[id]))}</s> ` : ''}${esc(fmt(nxt[id]))}</span>
      <button class="btn small icon ghost" data-act="bo-ordre-monter" data-i="${i}" aria-label="Avancer ${esc(nomCollab(id))}" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="btn small icon ghost" data-act="bo-ordre-descendre" data-i="${i}" aria-label="Reculer ${esc(nomCollab(id))}" ${i === liste.length - 1 ? 'disabled' : ''}>↓</button></li>`;
  }).join('');
  return `<section class="card"><header><h2>Ordre de passage</h2></header>
    <p class="tiny muted" style="margin:0 0 8px">File au ${esc(nomJour(dow(F)))} ${esc(fmtCourt(F))} et prochain tour de chacun.</p>
    <ol class="stack bo-ordre" style="list-style:none;padding:0;margin:0">${lignes || '<li class="muted">Personne dans la rotation.</li>'}</ol>
    ${modifie ? `<div class="row" style="margin-top:10px;flex-wrap:wrap"><label class="field"><span>Appliquer le nouvel ordre à partir du</span>
        <input type="date" data-change="bo-ordre-depuis" value="${esc(applyFrom)}" min="${esc(today())}"></label><span class="spacer"></span>
        <button class="btn" data-act="bo-ordre-annuler">Annuler</button><button class="btn primary" data-act="bo-ordre-appliquer">Appliquer cet ordre</button></div>
      <p class="tiny faint" style="margin:6px 0 0">Dates barrées : tours actuels ; à côté : les nouveaux. Les jours passés ne changent pas.</p>` : ''}
  </section>`;
}

// Jours fixes : la semaine type, réglée d'un coup, avec les conséquences avant d'appliquer.
export function brouillonFixes() {
  const from = ui.boFixes?.from ?? debutOrdre(), liste = reglagesBO().joursFixes ?? [];
  const actuel = Object.fromEntries([0, 1, 2, 3, 4].map(j => [j, fixeLe(liste, premierJour(j, from))]));
  const voulu = { ...actuel, ...(ui.boFixes?.jours ?? {}) };
  const change = Object.keys(voulu).filter(j => voulu[j] !== actuel[j]);
  const nouvelle = change.reduce((l, j) => poserJourFixe(l, premierJour(Number(j), from), voulu[j]), liste);
  return { from, liste, voulu, change, nouvelle };
}
export const choisirFixe = (jour, id) => { const b = brouillonFixes(); ui.boFixes = { from: b.from, jours: { ...(ui.boFixes?.jours ?? {}), [jour]: id } }; };
export const daterFixes = date => { ui.boFixes = { jours: {}, ...(ui.boFixes ?? {}), from: date && date >= today() ? date : today() }; };

function panneauFixes() {
  const e = entreeBO(), { from, liste, voulu, change, nouvelle } = brouillonFixes();
  const equipe = e.equipe.filter(c => c.actif && (!c.fin || c.fin >= from));
  const lignes = [0, 1, 2, 3, 4].map(j => {
    const d0 = premierJour(j, from), suite = liste.filter(f => f.jour === j && f.depuis > d0).sort((a, b) => a.depuis.localeCompare(b.depuis))[0];
    const connus = equipe.some(c => c.id === voulu[j]) || !voulu[j] ? equipe : [...equipe, { id: voulu[j] }];
    return `<li class="row${change.includes(String(j)) ? ' bo-change' : ''}"><label class="row" style="flex:1;gap:8px"><b style="min-width:84px">${esc(majuscule(nomJour(j)))}</b>
      <select data-change="bo-fixe-jour" data-jour="${j}" style="flex:1;min-width:0"><option value="">Rotation</option>${connus.map(c =>
        `<option value="${esc(c.id)}" ${c.id === voulu[j] ? 'selected' : ''}>${esc(nomCollab(c.id))}</option>`).join('')}</select></label>
      ${suite && !change.includes(String(j)) ? `<span class="tiny muted">puis ${esc(suite.collab ? nomCollab(suite.collab, true) : 'rotation')} dès le ${esc(fmtCourt(suite.depuis))}</span>` : ''}</li>`;
  }).join('');
  return `<section class="card" id="bo-jours-fixes"><header><h2>Jours fixes</h2></header>
    <p class="tiny muted" style="margin:0 0 8px">Donnez son jour à quelqu’un : toutes les semaines suivantes changent d’un coup. En cas d’absence, la rotation remplace.</p>
    <ol class="stack bo-ordre" style="list-style:none;padding:0;margin:0">${lignes}</ol>
    ${change.length ? `<div style="margin-top:10px">${listeConsequences(consequences(e, { date: from, apres: { reglages: { ...e.reglages, joursFixes: nouvelle } } }), 'Aucun changement dans les 4 prochaines semaines.')}</div>
      <div class="row" style="margin-top:10px;flex-wrap:wrap"><label class="field"><span>À partir du</span>
        <input type="date" data-change="bo-fixe-depuis" value="${esc(from)}" min="${esc(today())}"></label><span class="spacer"></span>
        <button class="btn" data-act="bo-fixe-annuler">Annuler</button><button class="btn primary" data-act="bo-fixe-appliquer">Appliquer les jours fixes</button></div>` : ''}
  </section>`;
}

function panneauRisques() {
  const d = today(), e = entreeBO();
  const r = joursARisque(planBO(d, addDays(d, 91)), e.equipe, { seuil: reglagesBO().seuil });
  const ligne = x => `<li><a href="#/backoffice" data-act="bo-aller" data-date="${esc(x.d)}">${esc(majuscule(nomJour(dow(x.d)).slice(0, 3)))}. ${esc(fmtCourt(x.d))}</a>
    <span class="pill ${x.level === 'crit' ? 'danger' : 'warn'}">${x.level === 'crit' ? 'Back office non couvert' : `${String(x.eff).replace('.', ',')} présent(s) sur ${esc(x.seuil)} attendus`}</span></li>`;
  return `<section class="card"><header><h2>Jours à risque (3 mois)</h2></header>
    ${r.length ? `<ul class="stack" style="list-style:none;padding:0;margin:0">${r.slice(0, 15).map(ligne).join('')}</ul>${r.length > 15 ? `<p class="tiny faint">et ${r.length - 15} autre(s)</p>` : ''}`
      : '<p class="muted" style="margin:0">Aucun jour sous le seuil d’effectif ni sans back office.</p>'}</section>`;
}

