import { esc } from '../dom.js';
import { store, today, insts, taches, equipe, equipeActive, absences, nomCollab, cat, estOuvre, categories } from '../ctx.js';
import { etatObjectifs, avancementMois } from '../../core/objectifs.js';
import { Stage } from '../stage.js';
import { ligneInst, vide, majuscule } from './commun.js';
import { replanifications, occurrencesADeplacer, propositions, moisParDefaut } from '../planif.js';
import { addDays, fmtLong, fmtJour, mondayOf, range, fmtMois } from '../../core/dates.js';
import { aPlanifier, enRetard } from '../../core/agenda.js';
import { absencesLe, finAbsence, presence, prochaineOccurrence, typeAbsence } from '../../core/equipe.js';
import { echeancier, ETATS } from '../../core/obligations.js';
import { carteBO } from './carteBO.js';

export const titre = () => {
  const h = new Date().getHours();
  const prenom = store.reglages().prenom;
  return `${h < 18 ? 'Bonjour' : 'Bonsoir'}${prenom ? `, ${prenom}` : ''}`;
};

export function render() {
  const d = today();
  if (!equipe().length && !taches().length) return accueil();

  const jour = insts(d, d, { avecAgenda: true });
  const retard = enRetard(taches(), d);
  const aplan = aPlanifier(taches());
  const inbox = store.list('inbox').length;
  const aReplanifier = replanifications().length + occurrencesADeplacer().length;
  const moisPlanif = moisParDefaut();
  const aPlanifierMois = propositions(moisPlanif).filter(p => p.statut !== 'deja').length;
  const obligs = echeancier({ obligations: store.list('obligations'), taches: taches(), equipe: equipe(), today: d })
    .filter(r => r.etat === 'retard' || r.etat === 'aplanifier');
  const seuil = store.reglages().seuilPresents ?? 0;
  const joursBas = range(d, addDays(d, 20)).filter(estOuvre)
    .map(x => ({ x, ...presence(equipe(), absences(), x) })).filter(p => p.effectif && p.presents < seuil);
  const absJour = absencesLe(absences(), d).filter(a => a.statut !== 'refusee');
  const finSem = addDays(mondayOf(d), 6);
  // Une absence répétée n'apparaît que si elle tombe encore cette semaine, à la date de cette occurrence.
  const absSemaine = absences().filter(a => a.statut !== 'refusee' && a.du <= finSem && finAbsence(a) >= d && !absJour.some(x => x.id === a.id))
    .map(a => { if (!a.rec) return a; const o = prochaineOccurrence(a, addDays(d, 1), finSem); return o && { ...a, du: o, au: o }; })
    .filter(Boolean).sort((a, b) => a.du.localeCompare(b.du));
  const demain = insts(addDays(d, 1), addDays(d, 1), { avecAgenda: true }).filter(i => i.statut !== 'annule');

  const debutMois = d.slice(0, 8) + '01', finMois = addDays(addDays(debutMois, 31).slice(0, 8) + '01', -1);
  const objectifs = etatObjectifs(categories(), insts(debutMois, finMois));
  const aDate = avancementMois(range(debutMois, finMois), d, estOuvre);
  const presentsJour = presence(equipe(), absences(), d);
  const memos = store.list('memos').sort((a, b) => (b._t ?? 0) - (a._t ?? 0)).slice(0, 6);

  return `
  <p class="vue-titre">${esc(majuscule(fmtLong(d)))}</p>
  ${tuiles({ jour, retard, inbox, obligs, absJour, presentsJour })}
  <div class="grid cols-3">
    <section class="card span-2">
      <header><h2>Agenda du jour</h2><button class="btn small" data-act="nouvelle-tache" data-date="${d}">+ Ajouter</button></header>
      <div class="list">${jour.length ? jour.map(i => ligneInst(i)).join('') : vide('Rien de prévu aujourd’hui.')}</div>
      ${demain.length ? `<div class="group-title">Demain</div><div class="list">${demain.slice(0, 4).map(i => ligneInst(i)).join('')}${demain.length > 4 ? `<a class="small" href="#/planning">+ ${demain.length - 4} autre(s)</a>` : ''}</div>` : ''}
    </section>

    <section class="card">
      <header><h2>À traiter</h2></header>
      <div class="stack">
        ${ligneAlerte('#/planifier', aReplanifier, 'moment(s) à replanifier', 'danger')}
        ${ligneAlerte('#/planifier', aPlanifierMois, `double(s) écoute(s) / entretien(s) à planifier en ${fmtMois(`${moisPlanif}-01`).split(' ')[0]}`, 'warn')}
        ${ligneAlerte('#/avalider', inbox, 'dictée(s) à valider', 'accent')}
        ${ligneAlerte('#/taches?f=retard', retard.length, 'tâche(s) en retard', 'danger')}
        ${ligneAlerte('#/obligations', obligs.filter(o => o.etat === 'retard').length, 'obligation(s) en retard', 'danger')}
        ${ligneAlerte('#/obligations', obligs.filter(o => o.etat === 'aplanifier').length, 'obligation(s) à planifier', 'warn')}
        ${ligneAlerte('#/taches?f=aplanifier', aplan.length, 'tâche(s) sans date', 'warn')}
        ${ligneAlerte('#/equipe', joursBas.length, `jour(s) sous ${seuil} présents (3 sem.)`, 'danger')}
        ${!inbox && !aReplanifier && !aPlanifierMois && !retard.length && !obligs.length && !aplan.length && !joursBas.length ? vide('Tout est à jour.') : ''}
      </div>
    </section>

    <section class="card">
      <header><h2>Obligations</h2><a class="small" href="#/obligations">Tout voir</a></header>
      <div class="list">${obligs.slice(0, 5).map(r => `
        <div class="item" style="cursor:default">
          <div class="what"><div class="title">${esc(r.libelle)}</div><div class="meta">Échéance ${esc(fmtJour(r.echeance))}</div></div>
          <span class="pill ${r.etat === 'retard' ? 'danger' : 'warn'}">${ETATS[r.etat].nom}</span>
          <button class="btn small" data-act="planifier-oblig" data-oblig="${esc(r.obligation.id)}" data-collab="${esc(r.collab?.id ?? '')}">Planifier</button>
        </div>`).join('') || vide('Aucune échéance proche.')}</div>
    </section>

    ${carteBO(d)}

    ${carteObjectifs(objectifs, aDate)}

    <section class="card">
      <header><h2>Absences</h2><button class="btn small" data-act="nouvelle-absence">+ Absence</button></header>
      ${absJour.length ? `<div class="group-title" style="margin-top:0">Aujourd’hui</div>${absJour.map(a => ligneAbs(a)).join('')}` : '<p class="small muted" style="margin:0">Toute l’équipe est là aujourd’hui.</p>'}
      ${absSemaine.length ? `<div class="group-title">Cette semaine</div>${absSemaine.map(a => ligneAbs(a, true)).join('')}` : ''}
      ${joursBas.length ? `<div class="alert danger" style="margin-top:10px">Effectif bas : ${joursBas.slice(0, 4).map(j => `${fmtJour(j.x)} (${j.presents}/${j.effectif})`).join(', ')}</div>` : ''}
    </section>


    ${memos.length ? `<section class="card span-2"><header><h2>Mémos</h2></header>
      <div class="list">${memos.map(m => `<div class="item" style="cursor:default"><div class="what"><div class="title" style="white-space:normal">${esc(m.texte)}</div><div class="meta">${esc(fmtJour(m.date))}</div></div>
        <button class="btn small ghost" data-act="memo-en-tache" data-id="${esc(m.id)}">En tâche</button>
        <button class="btn small ghost" data-act="suppr-memo" data-id="${esc(m.id)}" aria-label="Supprimer le mémo">✕</button></div>`).join('')}</div></section>` : ''}
  </div>`;
}

// Tuiles chiffres (charte) : la principale en aplat turquoise ; les chiffres défilent quand ils changent.
function tuiles({ jour, retard, inbox, obligs, absJour, presentsJour }) {
  const faits = jour.filter(i => i.statut === 'fait').length;
  const nRetardOblig = obligs.filter(o => o.etat === 'retard').length;
  const absents = absJour.filter(a => typeAbsence(a.type).absent).length;
  const t = (k, href, label, val, sous, cls = '') => `<a class="kpi${cls}${!val && !cls.includes('main') ? ' zero' : ''}" href="${href}"><span class="kl">${label}</span><b data-cu="${k}">${val}</b>${sous}</a>`;
  return `<section class="kpis" aria-label="Chiffres du jour"><div class="kgrid">
    ${t('jour', '#/planning', 'À l’agenda aujourd’hui', jour.length, `<small>${faits ? `${faits} terminé${faits > 1 ? 's' : ''}` : 'rien de terminé'}</small>`, ' main')}
    ${t('retard', '#/taches?f=retard', 'Tâches en retard', retard.length, `<small class="${retard.length ? 'down' : ''}">${retard.length ? 'à reprendre' : 'aucun retard'}</small>`)}
    ${t('inbox', '#/avalider', 'Dictées à valider', inbox, `<small>${inbox ? 'à confirmer' : 'rien en attente'}</small>`)}
    ${t('oblig', '#/obligations', 'Obligations à traiter', obligs.length, `<small class="${nRetardOblig ? 'down' : ''}">${nRetardOblig ? `dont ${nRetardOblig} en retard` : 'aucune en retard'}</small>`)}
    ${t('abs', '#/equipe', 'Absents aujourd’hui', absents, `<small>${presentsJour.effectif ? `${String(presentsJour.presents).replace('.', ',')} présent(s) sur ${presentsJour.effectif}` : 'équipe à saisir'}</small>`)}
  </div></section>`;
}

// Objectifs du mois : scène 3D (anneau + colonnes) chargée à la demande, version à plat dessous, barres avec repère « à date ».
// Libellé court sous les colonnes 3D : « Double écoute / Coaching » → « Double écoute », « Entretiens collaborateurs » → « Entretiens ».
const nomCourt = n => { const s = String(n).split(/\s+[\/&]\s+/)[0].trim(); return s.length > 14 ? s.split(/\s+/)[0] : s; };
let derniereScene = null;
function carteObjectifs(objectifs, aDate) {
  derniereScene = null;
  if (!objectifs.length) return `<section class="card"><header><h2>Objectifs du mois</h2></header>${vide('Définissez des objectifs dans Réglages.')}</section>`;
  const fait = objectifs.reduce((s, o) => s + o.fait, 0), total = objectifs.reduce((s, o) => s + o.obj, 0);
  const pct = Math.round((fait / total) * 100);
  const deja3d = Stage.stats().ok === true;
  derniereScene = { pct, fait, total, aDate, cols: objectifs.map(o => ({ l: nomCourt(o.nom), c: o.couleur, val: o.fait, obj: o.obj })) };
  return `<section class="card span-2" id="carte-objectifs">
    <header><h2>Objectifs du mois</h2><span class="ct"><span data-cu="obj-fait">${fait}</span> / ${esc(total)} · ${pct} %</span></header>
    <div class="objslot${deja3d ? ' has3d' : ''}" id="objslot" role="img" aria-label="${esc(`Objectifs du mois : ${fait} réalisés sur ${total}, soit ${pct} %`)}">
      <div class="obj2d"><div class="e2ring" style="--pc:${Math.min(100, pct)}"><div><b>${pct} %</b><small>${fait} / ${esc(total)} réalisés</small></div></div>
        <p>${aDate === null ? '' : `À date, <b>${Math.round(aDate * 100)} %</b> des jours ouvrés du mois sont passés.`}</p></div>
    </div>
    <div class="pgs">${objectifs.map(o => {
      const attendu = aDate === null ? null : Math.round(o.obj * aDate);
      const ok = o.fait >= o.obj;
      return `<div class="pg" style="--c:${esc(o.couleur)}">
        <span class="sl"><i class="sq"></i><span>${esc(o.nom)}</span></span>
        <div class="ptrack"><span style="width:${Math.min(100, Math.round((o.fait / o.obj) * 100))}%"></span>${aDate === null ? '' : `<i class="mark" style="left:${(aDate * 100).toFixed(1)}%" title="Attendu à date : ${attendu}"></i>`}</div>
        <b><span data-cu="obj-${esc(o.id)}">${esc(o.fait)}</span> / ${esc(o.obj)}</b>
        <small class="${ok ? 'up' : ''}">${ok ? 'Objectif atteint' : `${attendu === null ? '' : `À date : ${attendu} attendu${attendu > 1 ? 's' : ''} · `}reste ${esc(o.obj - o.fait)}`}</small>
      </div>`;
    }).join('')}</div>
  </section>`;
}

// Après chaque rendu : pose la scène 3D dans l'emplacement (le moteur est chargé une seule fois).
export function apresRendu() {
  const slot = document.getElementById('objslot');
  const sc = derniereScene;
  if (!slot || !sc) { Stage.mount(null); return; }
  Stage.ready().then(ok => {
    if (document.getElementById('objslot') !== slot) return;
    if (!ok) { slot.classList.remove('has3d'); return; } // version à plat
    Stage.mount(slot); Stage.objectifs(sc, `objectifs|${today().slice(0, 7)}`);
  });
}

function ligneAlerte(href, n, texte, ton) {
  if (!n) return '';
  return `<a class="item" href="${href}" style="text-decoration:none;color:inherit"><span class="pill ${ton}" style="min-width:30px;justify-content:center">${n}</span><span class="what">${esc(texte)}</span><span class="faint">›</span></a>`;
}

function ligneAbs(a, avecDates = false) {
  const t = typeAbsence(a.type);
  const p = a.portion && a.portion !== 'journee' ? (a.portion === 'matin' ? ' (matin)' : ' (après-midi)') : '';
  return `<div class="item" data-act="ouvrir-absence" data-id="${esc(a.id)}">
    <span class="dot" style="--c:${esc(t.couleur)}"></span>
    <div class="what"><div class="title">${esc(nomCollab(a.collab))}${esc(p)}</div>
    <div class="meta">${esc(t.absent ? 'Absent(e)' : t.nom)}${avecDates ? ` · ${esc(fmtJour(a.du))}${a.au && a.au !== a.du ? ` → ${esc(fmtJour(a.au))}` : ''}` : ''}${a.statut === 'demandee' ? ' · demandée' : ''}</div></div></div>`;
}

function accueil() {
  return `<section class="card" style="max-width:640px">
    <h2 style="font-size:20px;margin-bottom:8px">Bienvenue 👋</h2>
    <p class="muted" style="margin-top:0">Trois étapes pour démarrer :</p>
    <ol class="steps">
      <li><b>Ajoutez votre équipe</b> : prénoms, noms et dates d’entrée (pour les échéances d’entretiens).</li>
      <li><b>Saisissez ou dictez</b> vos rendez-vous : « Double écoute avec Marc mardi 14 h ».</li>
      <li><b>Activez la synchro</b> dans Réglages pour retrouver tout sur l’iPhone et dicter depuis l’Apple Watch.</li>
    </ol>
    <div class="row" style="margin-top:14px">
      <button class="btn primary" data-act="nouveau-collab">Ajouter un collaborateur</button>
      <button class="btn" data-act="charger-exemple">Essayer avec un exemple</button>
    </div>
    <p class="small muted" style="margin:16px 0 0">Déjà utilisé sur votre Mac ? <a href="#" data-act="jumeler-scanner">Scanner le code de jumelage</a> pour retrouver vos données ici.</p>
  </section>`;
}
