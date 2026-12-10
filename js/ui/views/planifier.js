// Écran « Planifier le mois » : doubles écoutes et entretiens mensuels proposés en début de mois
// selon la présence de chacun, à ajuster puis créer en un clic ; et moments à replanifier après une absence.

import { esc, ICONES } from '../dom.js';
import { ui, store, nomCollab, boRelie, bo, reglagesPlanif, collab, moi, absences, today } from '../ctx.js';
import { propositions, replanifications, moisParDefaut, collabsAPlanifier, dependances } from '../planif.js';
import { ACTIVITES } from '../../core/planificateur.js';
import { fmtJour, fmtHeure, fmtMois, toMin, toHHMM } from '../../core/dates.js';
import { vide, majuscule } from './commun.js';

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
  return propositions(u.moisPlanif).map(p => {
    const e = u.planifEdits[cle(p.collab, p.activite)];
    const q = e ? { ...p, ...e, statut: e.date ? 'propose' : p.statut, modifie: true } : { ...p };
    q.retire = !!u.planifRetires[cle(p.collab, p.activite)];
    q.alertes = [];
    if (q.statut === 'propose' && q.date) {
      const s = toMin(q.debut), f = toMin(q.fin);
      const touche = portion => portion === 'journee' || (portion === 'matin' && s < MIDI) || (portion === 'apresmidi' && f > MIDI);
      if (touche(deps.absence(q.collab, q.date))) q.alertes.push('absent(e) à cette heure');
      if (touche(deps.service(q.collab, q.date)) && q.modifie) q.alertes.push('de back office');
      if (!deps.estOuvre(q.date)) q.alertes.push('jour non ouvré');
    }
    return q;
  });
}

export function render() {
  const u = etatUi();
  const p = reglagesPlanif();
  const mois = u.moisPlanif;
  const props = propositionsAjustees();
  const aCreer = props.filter(x => x.statut === 'propose' && x.date && !x.retire);
  const repl = replanifications();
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
        <input type="date" value="${esc(x.date)}" data-change="planif-date" data-k="${k}" aria-label="Date ${esc(ACTIVITES[actId].titre)} ${esc(c.prenom)}" style="min-height:34px;padding:4px 8px;max-width:150px">
        <input type="time" value="${esc(x.debut)}" step="300" data-change="planif-heure" data-k="${k}" aria-label="Heure ${esc(ACTIVITES[actId].titre)} ${esc(c.prenom)}" style="min-height:34px;padding:4px 8px;max-width:104px">
        <button class="btn icon ghost small" data-act="planif-retirer" data-k="${k}" title="${x.retire ? 'Remettre' : 'Ne pas créer'}" aria-label="${x.retire ? 'Remettre' : 'Ne pas créer'}">${x.retire ? '↺' : '✕'}</button>
      </div>
      ${x.statut === 'impossible' && !x.date ? '<div class="small" style="color:var(--danger);margin-top:4px">Aucun créneau libre : choisissez une date</div>' : ''}
      ${notes ? `<div class="chips" style="margin-top:4px">${notes}</div>` : x.date ? `<div class="tiny faint" style="margin-top:4px">${esc(fmtJour(x.date))}${x.dansFenetre ? ' · début de mois' : ''}${x.modifie ? ' · modifié' : ''}</div>` : ''}
    </td>`;
  };

  return `
  <div class="plan-bar">
    <button class="btn icon" data-act="planif-mois" data-delta="-1" aria-label="Mois précédent">${ICONES.gauche}</button>
    <h2 style="min-width:150px;text-align:center">${esc(majuscule(fmtMois(`${mois}-01`)))}</h2>
    <button class="btn icon" data-act="planif-mois" data-delta="1" aria-label="Mois suivant">${ICONES.droite}</button>
    <span class="spacer"></span>
    ${aCreer.length ? `<button class="btn primary" data-act="planif-creer">Créer ${aCreer.length} rendez-vous</button>` : props.length ? '<span class="pill ok">Tout est planifié</span>' : ''}
  </div>

  ${repl.length ? `<section class="card" style="margin-bottom:16px;border-color:var(--warn)">
    <header><h2>À replanifier <span class="pill warn">${repl.length}</span></h2><span class="small muted">Une absence tombe sur un moment prévu</span></header>
    <div class="list">${repl.map(r => `<div class="item" style="cursor:default;flex-wrap:wrap">
      <div class="what" style="min-width:200px"><div class="title">${esc(r.tache.titre)}</div>
        <div class="meta">Prévu ${esc(fmtJour(r.tache.date))} · ${esc(fmtHeure(r.tache.debut))} — ${esc(nomCollab(r.tache.collab, true))} ${esc(r.raison)}</div></div>
      ${r.proposition ? `<button class="btn small primary" data-act="planif-deplacer" data-id="${esc(r.tache.id)}" data-date="${r.proposition.date}" data-debut="${r.proposition.debut}" data-fin="${r.proposition.fin}" data-rattache="${r.proposition.moisRattache}">Déplacer au ${esc(fmtJour(r.proposition.date))} · ${esc(fmtHeure(r.proposition.debut))}</button>`
        : r.abandon
          ? `<span class="pill">${esc(r.raisonAbandon)}</span><button class="btn small primary" data-act="planif-abandonner" data-id="${esc(r.tache.id)}" data-motif="${esc(r.raisonAbandon)}">Abandonner ce moment</button>`
          : '<span class="pill danger">Aucune date libre ce mois-ci ni début du mois suivant</span>'}
      ${r.proposition?.moisSuivant ? `<span class="pill warn">Reporté en ${esc(fmtMois(r.proposition.date))}, compte pour ${esc(fmtMois(r.proposition.moisRattache))}</span>` : ''}
      <button class="btn small" data-act="ouvrir-tache" data-id="${esc(r.tache.id)}" data-occ="">Ouvrir</button>
    </div>`).join('')}</div>
  </section>` : ''}

  <section class="card" style="margin-bottom:16px">
    <div class="row" style="gap:16px;align-items:flex-end">
      <label class="check"><input type="checkbox" data-change="planif-act" data-a="de" ${p.activites.includes('de') ? 'checked' : ''}> Doubles écoutes</label>
      <label class="check"><input type="checkbox" data-change="planif-act" data-a="em" ${p.activites.includes('em') ? 'checked' : ''}> Entretiens mensuels</label>
      <label class="field" style="width:170px"><span>Début de mois (jours ouvrés)</span><input type="number" min="1" max="23" value="${p.fenetre}" data-change="planif-opt" data-o="fenetre" data-num></label>
      <label class="field" style="width:150px"><span>Heure des entretiens</span><input type="time" step="300" value="${esc(p.heureEM ?? '')}" data-change="planif-opt" data-o="heureEM"></label>
      <label class="field" style="width:150px" title="Absence continue à partir de laquelle un moment manqué est abandonné au lieu d’être reporté au mois suivant"><span>Long arrêt (jours)</span><input type="number" min="1" max="365" value="${p.seuilLongArret ?? 15}" data-change="planif-opt" data-o="seuilLongArret" data-num></label>
      <label class="field" style="width:120px"><span>Max. par jour</span><input type="number" min="1" max="8" value="${p.maxParJour}" data-change="planif-opt" data-o="maxParJour" data-num></label>
      <label class="check" ${boRelie() ? '' : 'title="Reliez d’abord l’outil back office dans Réglages"'}><input type="checkbox" data-change="planif-opt" data-o="eviterBO" ${p.eviterBO ? 'checked' : ''} ${boRelie() ? '' : 'disabled'}> Éviter les jours de back office</label>
    </div>
    ${vosAbsences()}
    <p class="small muted" style="margin:10px 0 0">${boRelie()
      ? `Présences prises en compte : absences d’AgenceManager et du back office, jours de back office de chacun, votre agenda (tâches et rendez-vous de l’iPhone). ${esc(bo.message || '')}`
      : 'Présences prises en compte : absences saisies dans AgenceManager et votre agenda. <a href="#/reglages">Reliez l’outil back office</a> pour ajouter ses absences et les jours de back office.'}</p>
  </section>

  <section class="card">
    ${collabs.length && p.activites.length ? `<div class="presence"><table class="planif">
      <thead><tr><th>Collaborateur</th>${p.activites.map(a => `<th>${esc(ACTIVITES[a].titre)}</th>`).join('')}</tr></thead>
      <tbody>${collabs.map(c => `<tr><td><b>${esc(c.prenom)} ${esc(c.nom ?? '')}</b><div class="tiny faint">${esc(c.poste || '')}</div></td>${p.activites.map(a => cellule(c, a)).join('')}</tr>`).join('')}</tbody>
    </table></div>` : vide(collabs.length ? 'Cochez au moins un type de moment.' : 'Aucun collaborateur à planifier.')}
    <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Collaborateurs concernés</summary>
      <div class="chips" style="margin-top:8px">${tous.map(c => `<label class="chip" style="cursor:pointer"><input type="checkbox" data-change="planif-exclu" data-id="${c.id}" ${exclus.has(c.id) ? '' : 'checked'} style="accent-color:var(--accent)"> ${esc(c.prenom)} ${esc(c.nom ?? '')}</label>`).join('')}</div>
    </details>
    <p class="tiny faint" style="margin:10px 0 0">Ordre de préférence : début de mois sans back office, puis reste du mois, puis jours de back office en dernier recours ; jamais pendant une absence ni sur un de vos rendez-vous. Les entretiens mensuels commencent tous à l’heure indiquée${p.heureEM ? ` (${esc(fmtHeure(p.heureEM))})` : ''} : un seul par jour, et un jour où cette heure est prise est sauté. Si une absence tombe ensuite sur un moment prévu, il est proposé à la date libre la plus proche, avant ou après, dans le même mois, ou à défaut en début de mois suivant (il compte alors toujours pour son mois d’origine). En cas de long arrêt maladie ou maternité (${esc(String(p.seuilLongArret ?? 15))} jours ou plus, prolongations comprises ; les congés payés ne comptent pas), il n’est pas reporté : l’outil propose de l’abandonner. La double écoute et l’entretien d’une même personne sont placés des jours différents quand c’est possible.</p>
  </section>`;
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
  const a = absences().filter(x => x.collab === m && x.statut !== 'refusee' && (x.au || x.du) >= today()).sort((x, y) => x.du.localeCompare(y.du));
  return `<div class="row small" style="margin-top:12px;gap:8px">
    <b>Vos congés :</b>
    ${a.length ? a.map(x => `<button class="chip" data-act="ouvrir-absence" data-id="${esc(x.id)}">${esc(fmtJour(x.du))}${x.au && x.au !== x.du ? ` → ${esc(fmtJour(x.au))}` : ''}${x.statut === 'demandee' ? ' · demandé' : ''}</button>`).join('') : '<span class="muted">aucun à venir</span>'}
    <button class="btn small" data-act="nouvelle-absence" data-collab="${esc(m)}">+ Ajouter un congé</button>
  </div>`;
}
