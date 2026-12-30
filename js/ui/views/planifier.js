// Écran « Planifier le mois » : doubles écoutes et entretiens mensuels proposés en début de mois
// selon la présence de chacun, à ajuster puis créer en un clic ; et moments à replanifier après une absence.

import { esc, ICONES } from '../dom.js';
import { ui, store, nomCollab, reglagesPlanif, collab, moi, absences, today, taches } from '../ctx.js';
import { boDispo, repriseFaiteUI } from '../bo.js';
import { propositions, replanifications, occurrencesADeplacer, moisParDefaut, collabsAPlanifier, dependances } from '../planif.js';
import { ACTIVITES } from '../../core/planificateur.js';
import { champsDate } from '../../core/agenda.js';
import { fmtJour, fmtHeure, fmtMois, toMin, toHHMM, addDays, mondayOf, isoWeek, fmtCourt, dow, nomJour } from '../../core/dates.js';
import { vide, majuscule } from './commun.js';
import { ia } from '../ia.js';
import { decrireRegle, portee, trierRegles } from '../../core/consignes.js';
import { finAbsence, prochaineOccurrence } from '../../core/equipe.js';
import { libelleRepetition } from '../../core/saisieAbsences.js';

export const titre = () => 'Planifier';

const cle = (c, a) => `${c}:${a}`;
const MIDI = 13 * 60;
const etatUi = () => {
  ui.moisPlanif ??= moisParDefaut();
  ui.planifEdits ??= {};
  ui.planifRetires ??= {};
  return ui;
};

// Propositions du mois, avec les ajustements faits à la main et leurs alertes.
export function propositionsAjustees() {
  const u = etatUi();
  const deps = dependances();
  const liste = propositions(u.moisPlanif).map(p => {
    const e = u.planifEdits[cle(p.collab, p.activite)];
    const q = e ? { ...p, ...e, statut: e.date ? 'propose' : p.statut, modifie: true } : { ...p };
    q.retire = !!u.planifRetires[cle(p.collab, p.activite)];
    return q;
  });
  for (const q of liste) {
    q.alertes = q.statut === 'propose' && q.date && !q.retire
      ? alertesMoment({ collab: q.collab, date: q.date, debut: q.debut, fin: q.fin, modifie: q.modifie },
        deps, liste.filter(x => x !== q && !x.retire && x.statut === 'propose' && x.date === q.date))
      : [];
  }
  return liste;
}

// Contrôles d'un moment placé à la main (proposition ajustée ou rendez-vous déplacé) :
// absences du collaborateur et les vôtres, back office, jour non ouvré, chevauchements.
export function alertesMoment({ collab, date, debut, fin, modifie = true, tacheId = null }, deps = dependances(), autres = []) {
  const out = [];
  const s = toMin(debut), f = toMin(fin) ?? s + 60;
  const touche = portion => portion === 'journee' || (portion === 'matin' && s < MIDI) || (portion === 'apresmidi' && f > MIDI);
  if (touche(deps.absence(collab, date))) out.push('absent(e) à cette heure');
  if (touche(deps.absenceManager(date))) out.push('vous êtes absent(e)');
  if (modifie && touche(deps.service(collab, date))) out.push('de back office');
  if (!deps.estOuvre(date)) out.push('jour non ouvré');
  if (modifie) {
    // Votre agenda (tâches, rendez-vous de l'iPhone), sans le moment lui-même.
    const propre = tacheId ? taches().find(t => t.id === tacheId) : null;
    const occupe = deps.occupe(date).filter(([a, b]) => !(propre && propre.date === date && a === toMin(propre.debut) && b === (toMin(propre.fin) ?? a + 60)));
    if (occupe.some(([a, b]) => s < b && a < f)) out.push('chevauche votre agenda');
    else if (autres.some(x => s < toMin(x.fin) && toMin(x.debut) < f)) out.push('chevauche un autre moment proposé');
  }
  return out;
}

export function render() {
  const u = etatUi();
  const p = reglagesPlanif();
  const mois = u.moisPlanif;
  const props = propositionsAjustees();
  const aCreer = props.filter(x => x.statut === 'propose' && x.date && !x.retire);
  const repl = replanifications();
  const reps = occurrencesADeplacer();
  const collabs = collabsAPlanifier();
  const exclus = new Set(p.exclus);
  const tous = store.list('equipe').filter(c => c.actif !== false);

  const cellule = (c, actId) => {
    const x = props.find(y => y.collab === c.id && y.activite === actId);
    if (!x) return '<td></td>';
    const k = cle(c.id, actId);
    if (x.statut === 'deja') {
      return `<td><a href="#" class="small" data-act="ouvrir-tache" data-id="${esc(x.tacheId)}" data-occ="">✓ Prévu ${esc(fmtJour(x.date))}${x.debut ? ` · ${esc(fmtHeure(x.debut))}` : ''}</a></td>`;
    }
    const notes = [...(x.notes ?? []).map(n => `<span class="pill ${/Absent|aucun|Hors/.test(n) ? 'warn' : ''}">${esc(n)}</span>`),
      ...x.alertes.map(a => `<span class="pill danger">${esc(majuscule(a))}</span>`)].join(' ');
    return `<td class="${x.retire ? 'retire' : ''}">
      <div class="row" style="gap:6px;flex-wrap:nowrap">
        <input type="date" value="${esc(x.date)}" data-change="planif-date" data-k="${esc(k)}" aria-label="Date ${esc(ACTIVITES[actId].titre)} ${esc(c.prenom)}" style="min-height:34px;padding:4px 8px;max-width:150px">
        <input type="time" value="${esc(x.debut)}" step="300" data-change="planif-heure" data-k="${esc(k)}" aria-label="Heure ${esc(ACTIVITES[actId].titre)} ${esc(c.prenom)}" style="min-height:34px;padding:4px 8px;max-width:104px">
        <button class="btn icon ghost small" data-act="planif-retirer" data-k="${esc(k)}" title="${x.retire ? 'Remettre' : 'Ne pas créer'}" aria-label="${x.retire ? 'Remettre' : 'Ne pas créer'}">${x.retire ? '↺' : '✕'}</button>
      </div>
      ${x.statut === 'impossible' && !x.date ? '<div class="small" style="color:var(--danger);margin-top:4px">Aucun créneau libre : choisissez une date</div>' : ''}
      ${notes ? `<div class="chips" style="margin-top:4px">${notes}</div>` : x.date ? `<div class="tiny faint" style="margin-top:4px">${esc(fmtJour(x.date))}${x.dansFenetre ? ' · début de mois' : ''}${x.modifie ? ' · modifié' : ''}</div>` : ''}
    </td>`;
  };

  const enSemaine = u.vuePlanif === 'semaine';
  const lundi = enSemaine ? semaineCourante() : null;
  const bascule = `<div class="seg" role="group" aria-label="Affichage">${[['mois', 'Mois'], ['semaine', 'Semaine']].map(([v, n]) => `<button data-act="vue-planif" data-v="${v}" aria-pressed="${(u.vuePlanif ?? 'mois') === v}">${n}</button>`).join('')}</div>`;
  return `
  <div class="plan-bar">
    ${enSemaine ? `<button class="btn icon" data-act="planif-semaine" data-delta="-7" aria-label="Semaine précédente">${ICONES.gauche}</button>
    <h2 style="min-width:150px;text-align:center">${esc(fmtCourt(lundi))} – ${esc(fmtCourt(addDays(lundi, 4)))} <span class="pill">S${isoWeek(lundi)}</span></h2>
    <button class="btn icon" data-act="planif-semaine" data-delta="7" aria-label="Semaine suivante">${ICONES.droite}</button>`
    : `<button class="btn icon" data-act="planif-mois" data-delta="-1" aria-label="Mois précédent">${ICONES.gauche}</button>
    <h2 style="min-width:150px;text-align:center">${esc(majuscule(fmtMois(`${mois}-01`)))}</h2>
    <button class="btn icon" data-act="planif-mois" data-delta="1" aria-label="Mois suivant">${ICONES.droite}</button>`}
    ${bascule}
    <span class="spacer"></span>
    ${aCreer.length ? `<button class="btn primary" data-act="planif-creer">Créer ${aCreer.length} rendez-vous</button>` : props.length ? '<span class="pill ok">Tout est planifié</span>' : ''}
  </div>

  ${repl.length ? `<section class="card" style="margin-bottom:16px;border-color:var(--warn)">
    <header><h2>À replanifier <span class="pill warn">${repl.length}</span></h2><span class="small muted">Une absence ou un tour de back office tombe sur un moment prévu</span></header>
    <div class="list">${repl.map(r => `<div class="item" style="cursor:default;flex-wrap:wrap">
      <div class="what" style="min-width:200px"><div class="title">${esc(r.tache.titre)}</div>
        <div class="meta">Prévu ${esc(fmtJour(r.tache.date))} · ${esc(fmtHeure(r.tache.debut))} — ${esc(nomCollab(r.tache.collab, true))} ${esc(r.raison)}</div></div>
      ${r.proposition ? `<button class="btn small primary" data-act="planif-deplacer" data-id="${esc(r.tache.id)}" data-date="${esc(r.proposition.date)}" data-debut="${esc(r.proposition.debut)}" data-fin="${esc(r.proposition.fin)}" data-rattache="${esc(r.proposition.moisRattache)}">Déplacer au ${esc(fmtJour(r.proposition.date))} · ${esc(fmtHeure(r.proposition.debut))}</button>`
        : r.abandon
          ? `<span class="pill">${esc(r.raisonAbandon)}</span><button class="btn small primary" data-act="planif-abandonner" data-id="${esc(r.tache.id)}" data-motif="${esc(r.raisonAbandon)}">Abandonner ce moment</button>`
          : '<span class="pill danger">Aucune date libre ce mois-ci ni début du mois suivant</span>'}
      ${r.motif === 'bo' ? `<button class="btn small" data-act="planif-garder-bo" data-id="${esc(r.tache.id)}">Garder cette date</button>` : ''}
      ${r.proposition?.moisSuivant ? `<span class="pill warn">Reporté en ${esc(fmtMois(r.proposition.date))}, compte pour ${esc(fmtMois(r.proposition.moisRattache))}</span>` : ''}
      <button class="btn small" data-act="ouvrir-tache" data-id="${esc(r.tache.id)}" data-occ="">Ouvrir</button>
    </div>`).join('')}</div>
  </section>` : ''}

  ${reps.length ? `<section class="card" style="margin-bottom:16px;border-color:var(--warn)">
    <header><h2>Tâches répétées sur une absence <span class="pill warn">${reps.length}</span></h2><span class="small muted">Seule l’occurrence concernée bouge ; la série reste inchangée</span></header>
    <div class="list">${reps.map(r => {
      const qui = (r.tache.collabs ?? []).map(c => nomCollab(c, true)).join(', ');
      const attrs = `data-id="${esc(r.tache.id)}" data-occ="${esc(r.date)}"`;
      return `<div class="item" style="cursor:default;flex-wrap:wrap">
      <div class="what" style="min-width:200px"><div class="title">${ICONES.repete.replace('<svg', '<svg style="width:12px;height:12px;vertical-align:-1px"')} ${esc(r.tache.titre)}</div>
        <div class="meta">${esc(fmtJour(r.date))}${r.tache.debut ? ` · ${esc(fmtHeure(r.tache.debut))}` : ''}${qui ? ` — ${esc(qui)}` : ''} : ${esc(r.raison)}</div></div>
      ${r.proposition
        ? `<button class="btn small primary" data-act="occ-deplacer" ${attrs} data-date="${esc(r.proposition.date)}">Déplacer au ${esc(fmtJour(r.proposition.date))}${r.tache.debut ? ` · ${esc(fmtHeure(r.tache.debut))}` : ''}</button>`
        : `<span class="pill danger">Aucune date libre entre le ${esc(fmtCourt(r.bornes[0]))} et le ${esc(fmtCourt(r.bornes[1]))}</span>`}
      <button class="btn small${r.proposition ? '' : ' primary'}" data-act="occ-annuler" ${attrs}>Annuler cette fois</button>
      <button class="btn small ghost" data-act="ouvrir-tache" ${attrs}>Ouvrir</button>
    </div>`; }).join('')}</div>
  </section>` : ''}

  ${enSemaine ? vueSemaine(lundi, props, collabs) : ''}
  <section class="card" style="margin-bottom:16px">
    <div class="row" style="gap:16px;align-items:flex-end">
      <label class="check"><input type="checkbox" data-change="planif-act" data-a="de" ${p.activites.includes('de') ? 'checked' : ''}> Doubles écoutes</label>
      <label class="check"><input type="checkbox" data-change="planif-act" data-a="em" ${p.activites.includes('em') ? 'checked' : ''}> Entretiens mensuels</label>
      <label class="field" style="width:170px"><span>Début de mois (jours ouvrés)</span><input type="number" min="1" max="23" value="${esc(p.fenetre)}" data-change="planif-opt" data-o="fenetre" data-num></label>
      <label class="field" style="width:150px"><span>Heure des entretiens</span><input type="time" step="300" value="${esc(p.heureEM ?? '')}" data-change="planif-opt" data-o="heureEM"></label>
      <label class="field" style="width:150px" title="Absence continue à partir de laquelle un moment manqué est abandonné au lieu d’être reporté au mois suivant"><span>Long arrêt (jours)</span><input type="number" min="1" max="365" value="${esc(p.seuilLongArret ?? 15)}" data-change="planif-opt" data-o="seuilLongArret" data-num></label>
      <label class="field" style="width:120px"><span>Max. par jour</span><input type="number" min="1" max="8" value="${esc(p.maxParJour)}" data-change="planif-opt" data-o="maxParJour" data-num></label>
      <label class="check" ${boDispo() ? '' : 'title="Les jours de back office apparaîtront après la synchro avec l’appareil où la reprise du back office a été faite"'}><input type="checkbox" data-change="planif-opt" data-o="eviterBO" ${p.eviterBO ? 'checked' : ''} ${boDispo() ? '' : 'disabled'}> Éviter les jours de back office</label>
    </div>
    ${vosAbsences()}
    ${blocConsignes(p)}
    <p class="small muted" style="margin:10px 0 0">${repriseFaiteUI()
      ? 'Présences prises en compte : absences et jours de back office d’AgenceManager, votre agenda (tâches et rendez-vous de l’iPhone).'
      : 'Présences prises en compte : absences saisies dans AgenceManager et votre agenda. Les jours de back office apparaîtront après la synchro avec l’appareil où la reprise du back office a été faite.'}</p>
  </section>

  <section class="card"${enSemaine ? ' hidden' : ''}>
    ${collabs.length && p.activites.length ? `<div class="presence"><table class="planif">
      <thead><tr><th>Collaborateur</th>${p.activites.map(a => `<th>${esc(ACTIVITES[a].titre)}</th>`).join('')}</tr></thead>
      <tbody>${collabs.map(c => `<tr><td><b>${esc(c.prenom)} ${esc(c.nom ?? '')}</b><div class="tiny faint">${esc(c.poste || '')}</div></td>${p.activites.map(a => cellule(c, a)).join('')}</tr>`).join('')}</tbody>
    </table></div>` : vide(collabs.length ? 'Cochez au moins un type de moment.' : 'Aucun collaborateur à planifier.')}
    <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Collaborateurs concernés</summary>
      <div class="chips" style="margin-top:8px">${tous.map(c => `<label class="chip" style="cursor:pointer"><input type="checkbox" data-change="planif-exclu" data-id="${esc(c.id)}" ${exclus.has(c.id) ? '' : 'checked'} style="accent-color:var(--accent)"> ${esc(c.prenom)} ${esc(c.nom ?? '')}</label>`).join('')}</div>
    </details>
    <p class="tiny faint" style="margin:10px 0 0">Ordre de préférence : début de mois sans back office, puis reste du mois, puis jours de back office en dernier recours ; jamais pendant une absence ni sur un de vos rendez-vous. Les entretiens mensuels commencent tous à l’heure indiquée${p.heureEM ? ` (${esc(fmtHeure(p.heureEM))})` : ''} : un seul par jour, et un jour où cette heure est prise est sauté. Si une absence tombe ensuite sur un moment prévu, il est proposé à la date libre la plus proche, avant ou après, dans le même mois, ou à défaut en début de mois suivant (il compte alors toujours pour son mois d’origine). En cas de long arrêt maladie ou maternité (${esc(String(p.seuilLongArret ?? 15))} jours ou plus, prolongations comprises ; les congés payés ne comptent pas), il n’est pas reporté : l’outil propose de l’abandonner. La double écoute et l’entretien d’une même personne sont placés des jours différents quand c’est possible.</p>
  </section>`;
}

// ---------- Consignes (Claude) ----------
function blocConsignes(p) {
  const u = etatUi();
  const regles = p.regles ?? [];
  const nom = id => nomCollab(id, true);
  const dispo = ia.etat === 'pret';
  // Les indices renvoient au tableau complet des consignes enregistrées.
  const tri = trierRegles(regles, today());
  const avecIndice = liste => liste.map(r => ({ r, i: regles.indexOf(r) }));
  const actives = avecIndice(tri.actives), terminees = avecIndice(tri.aReconduire);
  const moisCourant = fmtMois(`${today().slice(0, 7)}-01`);
  const moisTermines = [...new Set(tri.aReconduire.map(r => fmtMois(`${r.mois}-01`)))].join(' et ');
  const texte = u.consignesBrouillon ?? p.consignesTexte ?? '';
  return `<div class="consignes" style="margin-top:14px">
    <label class="field"><span>Consignes en français ${dispo ? '' : '<span class="tiny faint">· à écrire depuis l’app Mac</span>'}</span>
      <textarea rows="2" data-input="consignes-ia" placeholder="Ex. : pas de double écoute le vendredi ; Léa plutôt en fin de semaine ; rien la semaine du 21 ; entretiens avant 17 h" ${dispo ? '' : 'disabled'}>${esc(texte)}</textarea></label>
    <div class="row" style="margin-top:8px;gap:8px">
      <button class="btn small primary" data-act="planif-ia" ${dispo && !u.iaEnCours ? '' : 'disabled'} title="${dispo ? 'Claude traduit vos consignes en règles ; le planificateur les applique' : ia.etat === 'attente' ? 'Connexion à Claude…' : 'Disponible dans l’app Mac AgenceManager'}">${u.iaEnCours ? 'Claude lit vos consignes…' : 'Appliquer avec Claude'}</button>
      ${regles.length ? '<button class="btn small ghost" data-act="planif-regles-effacer">Retirer toutes les consignes</button>' : ''}
    </div>
    ${actives.length ? `<div class="chips" style="margin-top:8px">${actives.map(({ r, i }) => `<span class="chip">${esc(decrireRegle(r, nom))}${r.au ? "" : ` <span class="tiny faint">· ${esc(portee(r))}</span>`}${!r.mois ? '' : `<button class="btn ghost small" data-act="planif-regle-toujours" data-i="${i}" title="Appliquer cette consigne tous les mois">Toujours</button>`}<button class="btn icon ghost small" data-act="planif-regle-retirer" data-i="${i}" aria-label="Retirer cette consigne" title="Retirer">✕</button></span>`).join('')}</div>` : ''}
    ${terminees.length ? `<div class="alert info" style="margin-top:10px"><div class="row" style="gap:8px;justify-content:space-between"><b>Consignes de ${esc(moisTermines)} terminées : les garder ?</b>
      <span class="row" style="gap:6px"><button class="btn small" data-act="planif-reconduire" data-mode="mois">Toutes pour ${esc(moisCourant)}</button><button class="btn small ghost" data-act="planif-reconduire" data-mode="non">Ne rien garder</button></span></div>
      ${terminees.map(({ r, i }) => `<div class="row small" style="gap:6px;margin-top:6px"><span style="flex:1">${esc(decrireRegle(r, nom))}</span>
        <button class="btn small" data-act="planif-reconduire" data-mode="mois" data-i="${i}">Garder pour ${esc(moisCourant)}</button>
        <button class="btn small ghost" data-act="planif-reconduire" data-mode="toujours" data-i="${i}">Garder toujours</button>
        <button class="btn small ghost" data-act="planif-reconduire" data-mode="non" data-i="${i}">Ne pas garder</button></div>`).join('')}</div>` : ''}
    ${u.iaRejets?.length ? `<div class="chips" style="margin-top:6px">${u.iaRejets.map(t => `<span class="pill warn">${esc(t)}</span>`).join('')}</div>` : ''}
  </div>`;
}

// ---------- Vue semaine ----------
// Lundi affiché : dans le mois planifié (semaine en cours si c'est le mois courant, sinon sa première semaine).
function semaineCourante() {
  const u = etatUi();
  const jeudi = l => addDays(l, 3).slice(0, 7);
  if (!u.semainePlanif || jeudi(u.semainePlanif) !== u.moisPlanif) {
    const auj = today();
    // Le week-end, on montre la semaine qui vient (comme le Planning).
    const ref = dow(auj) >= 5 ? addDays(mondayOf(auj), 7) : mondayOf(auj);
    u.semainePlanif = ref.startsWith(u.moisPlanif) || addDays(ref, 3).startsWith(u.moisPlanif) ? ref : mondayOf(addDays(`${u.moisPlanif}-01`, 3));
    if (jeudi(u.semainePlanif) !== u.moisPlanif) u.semainePlanif = addDays(u.semainePlanif, 7);
  }
  return u.semainePlanif;
}

// Du lundi au vendredi : moments déjà créés, moments proposés (pas encore créés), absences et back office du jour.
function vueSemaine(lundi, props, collabs) {
  const u = etatUi();
  const deps = dependances();
  const jours = Array.from({ length: 5 }, (_, i) => addDays(lundi, i));
  const OBLIG = Object.fromEntries(Object.values(ACTIVITES).map(a => [a.oblig, a]));
  // Une semaine à cheval sur deux mois : les propositions de l'autre mois sont montrées telles quelles (non déplaçables).
  const autres = [...new Set(jours.map(x => x.slice(0, 7)))].filter(m => m !== u.moisPlanif).flatMap(m => propositions(m))
    .map(q => ({ ...q, horsMois: true, alertes: [] }));
  const proposes = [...props.filter(x => !x.retire), ...autres].filter(x => x.statut === 'propose' && x.date);
  const prenom = id => nomCollab(id, true);
  const portion = v => (v === 'matin' ? ' (mat.)' : v === 'apresmidi' ? ' (ap.-m.)' : '');
  const sel = u.semDeplacer;
  const estSel = i => sel && ((sel.k && sel.k === i.k) || (sel.id && sel.id === i.id));
  const dateSel = sel ? (sel.k ? props.find(q => cle(q.collab, q.activite) === sel.k)?.date : taches().find(t => t.id === sel.id)?.date) : null;

  const ligne = i => {
    const cible = i.k ? `data-k="${esc(i.k)}"` : i.id ? `data-id="${esc(i.id)}"` : '';
    const mobile = i.k || (i.id && !i.fait);
    return `<div class="sem-ev${i.propose ? ' propose' : ''}${i.fait ? ' done' : ''}${estSel(i) ? ' choisi' : ''}${i.alertes?.length ? ' alerte' : ''}" style="--c:var(--acc)"
      ${mobile ? `draggable="true" data-drag="1" ${cible}` : ''}>
      <span class="sem-h">${i.h ? esc(fmtHeure(i.h)) : '–'}</span>
      <span class="sem-t">${i.id ? `<a href="#" data-act="ouvrir-tache" data-id="${esc(i.id)}" data-occ="">${esc(i.titre)}</a>` : esc(i.titre)}<small> · ${esc(i.qui)}${i.propose ? (i.horsMois ? ' · proposé (autre mois)' : ' · proposé') : ''}</small></span>
      ${i.alertes?.length ? `<span class="chips">${i.alertes.map(a => `<span class="pill danger">${esc(majuscule(a))}</span>`).join('')}</span>` : ''}
      ${mobile ? `<button class="btn icon ghost small sem-bouger" data-act="sem-choisir" ${cible} aria-label="Déplacer ${esc(i.titre)} ${esc(i.qui)}" title="${estSel(i) ? 'Annuler le déplacement' : 'Déplacer vers un autre jour'}">${estSel(i) ? '✕' : '⇄'}</button>` : ''}
    </div>`;
  };

  const jour = x => {
    const crees = taches().filter(t => OBLIG[t.oblig] && t.statut !== 'annule' && t.date === x)
      .map(t => ({ h: t.debut ?? '', titre: OBLIG[t.oblig].titre, qui: (t.collabs ?? []).map(prenom).join(', '), id: t.id, fait: t.statut === 'fait' }));
    const props = proposes.filter(q => q.date === x).map(q => ({ h: q.debut, titre: ACTIVITES[q.activite].titre, qui: prenom(q.collab), propose: true,
      k: q.horsMois ? null : cle(q.collab, q.activite), horsMois: q.horsMois, alertes: q.alertes }));
    const items = [...crees, ...props].sort((a, b) => toMin(a.h || '00:00') - toMin(b.h || '00:00'));
    const abs = collabs.map(c => [c, deps.absence(c.id, x)]).filter(([, v]) => v).map(([c, v]) => esc(c.prenom) + portion(v));
    const vous = deps.absenceManager(x);
    const enBO = collabs.filter(c => deps.service(c.id, x)).map(c => esc(c.prenom));
    const ferie = !deps.estOuvre(x);
    const depot = sel && dateSel !== x;
    return `<section class="card sem-jour${x === today() ? ' today' : ''}${depot ? ' depot' : ''}" data-date="${x}">
      <header class="row"><b>${esc(majuscule(nomJour(dow(x))))} ${esc(fmtCourt(x))}</b>${ferie ? '<span class="pill danger">non ouvré</span>' : ''}</header>
      ${vous ? `<div class="abs-line low">Vous : absent(e)${portion(vous)}</div>` : ''}
      ${abs.length ? `<div class="abs-line">Absents : ${abs.join(', ')}</div>` : ''}
      ${enBO.length ? `<div class="tiny muted" style="margin:2px 0"><span class="bo-tag">BO</span> ${enBO.join(', ')}</div>` : ''}
      ${items.length ? items.map(ligne).join('') : '<div class="tiny faint">Aucun moment</div>'}
      ${depot ? `<button class="btn small primary sem-ici" data-act="sem-deposer" data-date="${x}">Déplacer ici</button>` : ''}
    </section>`;
  };
  return `<div class="sem-grille" style="margin-bottom:16px">${jours.map(jour).join('')}</div>
  <p class="tiny faint" style="margin:-6px 0 16px">${sel
    ? 'Choisissez le jour : « Déplacer ici ». L’heure est conservée. <a href="#" data-act="sem-annuler">Annuler</a>'
    : 'Trait plein : rendez-vous créé. Pointillés : proposé, pas encore créé (« Créer » en haut). Pour changer de jour : ⇄ puis « Déplacer ici », ou glissez le moment (Mac).'}</p>`;
}

// ---------- Déplacer depuis la semaine ----------
export function choisirDeplacement(cible) {
  const u = etatUi();
  const meme = u.semDeplacer && ((cible.k && u.semDeplacer.k === cible.k) || (cible.id && u.semDeplacer.id === cible.id));
  u.semDeplacer = meme ? null : (cible.k ? { k: cible.k } : { id: cible.id });
}
export function annulerDeplacement() { etatUi().semDeplacer = null; }

// Déplace une proposition (ajustement avant création) ou un rendez-vous créé vers ce jour, même heure.
// → { message, annuler } : le message liste les alertes éventuelles ; annuler remet comme avant.
export function deplacer(cible, date) {
  const u = etatUi();
  u.semDeplacer = null;
  if (cible.k) {
    const avant = u.planifEdits[cible.k] ? { ...u.planifEdits[cible.k] } : undefined;
    modifier(cible.k, 'date', date);
    const q = propositionsAjustees().find(p => cle(p.collab, p.activite) === cible.k);
    return { message: resume(`Proposition déplacée au ${fmtJour(date)}`, q?.alertes),
      annuler: () => { if (avant) u.planifEdits[cible.k] = avant; else delete u.planifEdits[cible.k]; } };
  }
  const t = taches().find(x => x.id === cible.id);
  if (!t || t.date === date) return { message: '' };
  const alertes = alertesMoment({ collab: t.collabs?.[0], date, debut: t.debut, fin: t.fin, tacheId: t.id });
  // Un moment changé de mois compte toujours pour son mois d'origine (comme une replanification).
  const rattache = t.moisRattache ?? (date.slice(0, 7) !== t.date.slice(0, 7) ? t.date.slice(0, 7) : undefined);
  const avant = { date: t.date, au: t.au, moisRattache: t.moisRattache };
  // champsDate : un rendez-vous sur plusieurs jours garde son nombre de jours.
  store.patch('taches', t.id, { ...champsDate(t, date), moisRattache: rattache && rattache !== date.slice(0, 7) ? rattache : undefined });
  return { message: resume(`Rendez-vous déplacé au ${fmtJour(date)}`, alertes), annuler: () => store.patch('taches', t.id, avant) };
}
const resume = (texte, alertes) => (alertes?.length ? `${texte} · Attention : ${alertes.join(', ')}` : texte);

export function changerSemaine(delta) {
  const u = etatUi();
  u.semainePlanif = addDays(semaineCourante(), delta);
  const mois = addDays(u.semainePlanif, 3).slice(0, 7);
  if (mois !== u.moisPlanif) { u.moisPlanif = mois; u.planifEdits = {}; u.planifRetires = {}; }
}

// ---------- Actions ----------
export function changerMois(delta) {
  const u = etatUi();
  const [y, m] = u.moisPlanif.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  u.moisPlanif = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  u.planifEdits = {}; u.planifRetires = {};
}

export function modifier(k, champ, valeur) {
  const u = etatUi();
  const courant = propositionsAjustees().find(p => cle(p.collab, p.activite) === k);
  const e = { date: courant?.date ?? '', debut: courant?.debut || (k.endsWith(':em') && reglagesPlanif().heureEM) || '09:00', fin: courant?.fin || '', ...(u.planifEdits[k] ?? {}) };
  const actId = k.split(':')[1];
  const duree = (toMin(e.fin) - toMin(e.debut)) > 0 ? toMin(e.fin) - toMin(e.debut) : (dependances().durees[actId] ?? ACTIVITES[actId].duree);
  if (champ === 'date') e.date = valeur;
  if (champ === 'debut') e.debut = valeur || '09:00';
  e.fin = toHHMM(Math.min(toMin(e.debut) + duree, 23 * 60 + 55));
  u.planifEdits[k] = e;
}

export function basculerRetire(k) {
  const u = etatUi();
  u.planifRetires[k] = !u.planifRetires[k];
}

// Crée les rendez-vous retenus ; renvoie leur nombre.
export function creer() {
  const props = propositionsAjustees().filter(x => x.statut === 'propose' && x.date && !x.retire);
  for (const x of props) {
    const a = ACTIVITES[x.activite];
    const c = collab(x.collab);
    store.put('taches', { titre: `${a.titre} — ${c?.prenom ?? ''}`.trim(), cat: a.cat, oblig: a.oblig, collabs: [x.collab],
      date: x.date, debut: x.debut, fin: x.fin, statut: 'afaire', prio: 'normale', notes: '', source: 'planificateur' });
  }
  const u = etatUi();
  u.planifEdits = {}; u.planifRetires = {};
  return props.length;
}

export function preference(champ, valeur) {
  store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), [champ]: valeur } });
}

// Vos congés à venir : les moments ne sont jamais placés dessus.
function vosAbsences() {
  const m = moi();
  if (!m) return '<div class="alert info" style="margin-top:10px">Indiquez votre fiche dans <a href="#/reglages">Réglages → Profil</a> pour que vos congés soient pris en compte.</div>';
  // Absence répétée : sa prochaine occurrence dans l'année, avec le rythme.
  const a = absences().filter(x => x.collab === m && x.statut !== 'refusee' && finAbsence(x) >= today())
    .map(x => { if (!x.rec) return x; const o = prochaineOccurrence(x, today(), addDays(today(), 366)); return o && { ...x, du: o, au: o, lib: libelleRepetition(x.rec) }; })
    .filter(Boolean).sort((x, y) => x.du.localeCompare(y.du));
  return `<div class="row small" style="margin-top:12px;gap:8px">
    <b>Vos congés :</b>
    ${a.length ? a.map(x => `<button class="chip" data-act="ouvrir-absence" data-id="${esc(x.id)}">${esc(fmtJour(x.du))}${x.au && x.au !== x.du ? ` → ${esc(fmtJour(x.au))}` : ''}${x.lib ? ` · ${esc(x.lib)}` : ''}${x.statut === 'demandee' ? ' · demandé' : ''}</button>`).join('') : '<span class="muted">aucun à venir</span>'}
    <button class="btn small" data-act="nouvelle-absence" data-collab="${esc(m)}">+ Ajouter un congé</button>
  </div>`;
}
