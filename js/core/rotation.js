// Rotation du back office : qui est « de back office » chaque jour ouvré.
// Traduction fidèle du moteur de l'ancien outil « Rotation back office » (fonction compute de son index.html),
// vérifiée jour par jour contre lui (tests/rotation-conformite.test.mjs). On reproduit, on n'améliore pas.
//
// Chaque jour, la première personne de la file présente toute la journée prend le back office puis repasse
// en fin de file ; une absente garde sa place. Si personne n'est là toute la journée : relais matin / après-midi.
// Ajustements d'un jour : échange (le titulaire reprend le prochain tour du remplaçant) ou décalage (la suite glisse).
// Règles souples : jours à éviter, pas deux tours de suite, pas deux lundis de suite, pas le lundi après le vendredi.
// Ajout propre à AgenceManager : jours fixes (« tous les mercredis, c'est X »). Sans jour fixe, rien ne diffère de l'ancien moteur.

import { addDays, dow, mondayOf, feries } from './dates.js';
import { absencesLe } from './equipe.js';

// Calendrier du back office : fériés de métropole (l'agence travaille les fériés locaux), corrigés à la main
// par décision de la direction : exceptions = { 'AAAA-MM-JJ': { etat: 'ferme' | 'ouvert', motif } }.
export function ferieBO(date, { feries: avecFeries = true, exceptions = {} } = {}) {
  const ex = exceptions[date];
  if (ex?.etat === 'ferme') return ex.motif || 'Fermé';
  if (ex?.etat === 'ouvert' || !avecFeries) return '';
  return feries(Number(date.slice(0, 4)), { territoire: 'metropole', usages: [] })[date] || '';
}

export const dutyIds = jour => [...new Set([...jour.matin, ...jour.apresmidi])];

// Portion de back office d'une personne un jour du plan : 'journee' | 'matin' | 'apresmidi' | null (férié compris).
export function portionService(jour, id) {
  if (!jour || jour.ferie) return null;
  const m = jour.matin.includes(id), a = jour.apresmidi.includes(id);
  return m && a ? 'journee' : m ? 'matin' : a ? 'apresmidi' : null;
}

export const enRotation = (c, d) => !!c.actif && (!c.debut || c.debut <= d) && (!c.fin || c.fin >= d);
export const enDoublure = (c, d) => !!(c?.doublure?.tuteur && c.doublure.jusqu && d <= c.doublure.jusqu);

// Jours fixes : [{ jour: 0..4, collab: id | '', depuis }]. Règle en vigueur à la date d pour chaque jour de semaine :
// la dernière commencée ; '' = la rotation décide.
export function fixesAu(joursFixes, d) {
  const out = { 0: '', 1: '', 2: '', 3: '', 4: '' }, debut = {};
  for (const f of joursFixes ?? []) {
    if (f.depuis <= d && (debut[f.jour] === undefined || f.depuis >= debut[f.jour])) { out[f.jour] = f.collab || ''; debut[f.jour] = f.depuis; }
  }
  return out;
}
export const fixeLe = (joursFixes, d) => fixesAu(joursFixes, d)[dow(d)] ?? '';

function celluleDe(affectations, d) {
  const c = affectations?.[mondayOf(d)]?.cells?.[d];
  if (!c) return null;
  if (Array.isArray(c)) return { ids: c, mode: 'decale' };
  return { ids: c.ids || [], mode: c.mode || 'decale' };
}

/**
 * @param equipe       [{ id, actif, debut, fin, ordre, eviter, doublure }] dans l'ordre de file
 * @param absenceDe    (collabId, date, 'matin'|'apresmidi') → absence | null
 * @param ferie        date → nom du jour non travaillé, ou ''
 * @param affectations { lundi: { cells: { date: { ids, mode } } } }
 * @param ordres       { cle: { depuis, ordre: [ids] } }
 * @param reglages     { debut, parJour, pasDeSuite, lundiLundi, vendrediLundi, joursFixes }
 * @returns            { date: jour } de from à to (jours ouvrés et fériés, sans week-ends)
 */
export function calculerRotation({ from, to, equipe, absenceDe, ferie, affectations = {}, ordres = {}, reglages: R = {} }) {
  const need = Math.max(1, +R.parJour || 1);
  let d = mondayOf(R.debut && R.debut < from ? R.debut : from);
  const team = equipe, ids = new Set(team.map(c => c.id)), C = Object.fromEntries(team.map(c => [c.id, c]));
  let queue = team.map(c => c.id);
  const rebases = Object.entries(ordres || {})
    .map(([k, v]) => ({ d: v.depuis || k, ordre: (v.ordre || []).filter(id => ids.has(id)) }))
    .sort((a, b) => a.d.localeCompare(b.d));
  let ri = 0, lastDoers = [];
  const sub = {}, out = {}, doersBy = {};
  const toEnd = id => { queue = queue.filter(x => x !== id); queue.push(id); };

  for (; d <= to; d = addDays(d, 1)) {
    let rebased = false;
    while (ri < rebases.length && rebases[ri].d <= d) {
      const o = rebases[ri].ordre;
      queue = [...o, ...queue.filter(x => !o.includes(x))];
      ri++; rebased = true;
    }
    if (dow(d) > 4) continue;
    const fer = ferie(d);
    const day = { iso: d, ferie: fer, matin: [], apresmidi: [], short: { matin: 0, apresmidi: 0 }, manual: false, relais: false,
      absents: [], present: [], queue: [...queue], subFor: {}, swapWith: [], doublure: [], evite: [], fixe: '' };
    if (!fer) {
      const absM = {}, absA = {};
      for (const c of team) {
        if (!enRotation(c, d)) continue;
        const m = absenceDe(c.id, d, 'matin'), a = absenceDe(c.id, d, 'apresmidi');
        if (m) absM[c.id] = m;
        if (a) absA[c.id] = a;
        if (m && a) day.absents.push({ id: c.id, a: m, p: 'journee' });
        else if (m) day.absents.push({ id: c.id, a: m, p: 'matin' });
        else if (a) day.absents.push({ id: c.id, a, p: 'apresmidi' });
        if (!m || !a) day.present.push(c.id);
      }
      const full = id => C[id] && enRotation(C[id], d) && !enDoublure(C[id], d) && !absM[id] && !absA[id];
      const wd = dow(d);
      const regleLundi = id => wd === 0 && ((R.lundiLundi !== false && (doersBy[addDays(d, -7)] || []).includes(id))
        || (R.vendrediLundi !== false && (doersBy[addDays(d, -3)] || []).includes(id)));
      // Jour fixe : la personne prévue ce jour de semaine passe d'abord. Les autres jours, elle n'est prise qu'après
      // les personnes sans jour fixe, et pas la veille de son jour si on peut l'éviter.
      const fixes = fixesAu(R.joursFixes, d), avecFixe = new Set(Object.values(fixes).filter(Boolean));
      day.fixe = C[fixes[wd]] && enRotation(C[fixes[wd]], d) ? fixes[wd] : '';
      const veille = id => (wd === 4 ? R.vendrediLundi !== false && fixes[0] === id : R.pasDeSuite !== false && fixes[wd + 1] === id);
      const avoid = id => (C[id].eviter || []).includes(wd) || (R.pasDeSuite !== false && lastDoers.includes(id)) || regleLundi(id) || veille(id);
      const holders = () => {
        const tenu = day.fixe && full(day.fixe) ? [day.fixe] : [];
        const el = queue.filter(id => full(id) && !tenu.includes(id)), ok = el.filter(id => !avoid(id));
        const pick = [...tenu, ...ok.filter(id => !avecFixe.has(id)), ...ok.filter(id => avecFixe.has(id)), ...el.filter(avoid)].slice(0, need);
        day.evite = el.filter(id => avoid(id) && !pick.includes(id) && queue.indexOf(id) < queue.indexOf(pick[pick.length - 1] ?? id));
        return pick;
      };
      const ov = celluleDe(affectations, d);
      if (ov) {
        day.manual = ov.mode;
        const sel = ov.ids.filter(id => ids.has(id));
        day.matin = sel.filter(id => !absM[id]);
        day.apresmidi = sel.filter(id => !absA[id]);
        if (ov.mode === 'echange') {
          // les titulaires du tour passent en fin de file et reprendront le prochain tour des remplaçants
          const h = holders();
          h.forEach(toEnd);
          const xs = sel.filter(x => !h.includes(x)), as = h.filter(a => !sel.includes(a));
          xs.forEach((x, i) => { if (as[i]) { sub[x] = as[i]; day.swapWith.push(as[i]); } });
        } else sel.forEach(toEnd); // décalage : les choisis passent en fin de file, les autres avancent d'un jour
      } else {
        const h = holders(), doers = [];
        for (const x of h) {
          const s = sub[x];
          if (s && full(s) && !h.includes(s) && !doers.includes(s)) { doers.push(s); day.subFor[s] = x; delete sub[x]; }
          else doers.push(x);
        }
        h.forEach(toEnd);
        day.matin = [...doers];
        day.apresmidi = [...doers];
        if (doers.length < need) {
          const fill = (slot, abs) => {
            const extra = queue.filter(id => C[id] && enRotation(C[id], d) && !enDoublure(C[id], d) && !abs[id] && !day[slot].includes(id)).slice(0, need - day[slot].length);
            if (extra.length) { day.relais = true; day[slot].push(...extra); extra.forEach(toEnd); }
          };
          fill('matin', absM);
          fill('apresmidi', absA);
        }
      }
      day.short.matin = Math.max(0, need - day.matin.length);
      day.short.apresmidi = Math.max(0, need - day.apresmidi.length);
      const doers = dutyIds(day);
      day.doublure = team.filter(c => enDoublure(c, d) && doers.includes(c.doublure.tuteur) && !absM[c.id] && !absA[c.id]).map(c => c.id);
      lastDoers = doers;
      doersBy[d] = doers;
    } else lastDoers = [];
    day.rebased = rebased;
    if (d >= from) out[d] = day;
  }
  return out;
}

/**
 * Arguments du moteur (sans from/to) à partir des données d'AgenceManager.
 * Équipe : fiches ayant une section « bo », sauf le manager, dans l'ordre bo.ordre puis prénom.
 * Absences : types qui comptent comme absence (télétravail exclu), validées seulement (ni demandées ni refusées).
 * coupure (date de la reprise) : avant, seules les absences venues du back office comptent (le passé reste celui de
 * l'ancien outil) ; à partir d'elle, les absences du back office masquées comme doublons ne comptent plus.
 */
export function entreeRotation({ collabs = [], absences = [], boAffectations = {}, boOrdres = {}, boCalendrier = {}, reglagesBO = {}, moi = null, coupure = '' }) {
  const equipe = collabs.filter(c => c.bo && c.id !== moi)
    .sort((a, b) => (a.bo.ordre ?? 99) - (b.bo.ordre ?? 99) || String(a.prenom ?? '').localeCompare(String(b.prenom ?? '')))
    .map(c => ({ id: c.id, actif: c.actif !== false && c.bo.rotation !== false, debut: c.bo.debut ?? '', fin: c.bo.fin ?? '',
      ordre: c.bo.ordre, eviter: c.bo.eviter ?? [], doublure: c.bo.doublure }));
  const parCollab = {};
  for (const a of absences) (parCollab[a.collab] ??= []).push(a);
  const compte = (a, d) => (coupure && d < coupure ? a.origine === 'bo-migration' : !a.doublon);
  const absenceDe = (id, d, creneau) => absencesLe((parCollab[id] ?? []).filter(a => compte(a, d)), d, { inclureDemandees: false })
    .find(a => a.absent && (a.portion === 'journee' || a.portion === creneau)) ?? null;
  const exceptions = boCalendrier, avecFeries = reglagesBO.feries !== false;
  return { equipe, absenceDe, ferie: d => ferieBO(d, { feries: avecFeries, exceptions }), affectations: boAffectations, ordres: boOrdres, reglages: reglagesBO };
}
