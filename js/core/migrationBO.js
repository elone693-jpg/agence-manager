// Reprise des données de l'ancien outil « Rotation back office » dans AgenceManager (étape 3 de la fusion).
// Pur : calcule le plan de reprise, le dédoublonnage des absences et la comparaison ancien / nouveau moteur.
// L'écriture et l'annulation reçoivent le Store en paramètre.

import { convertirBO } from './conversionBO.js';
import { absencesLe, finAbsence, typeAbsence } from './equipe.js';
import { addDays, dow } from './dates.js';
import { dutyIds, entreeRotation } from './rotation.js';

export const ORIGINE = 'bo-migration';
const HORIZON_JOURS = 730; // une absence sans fin est comparée sur deux ans

// Correspondance nettoyée : une valeur vide veut dire « créer une fiche ».
const nettoyer = correspondance => Object.fromEntries(Object.entries(correspondance ?? {}).filter(([, v]) => v));
export const versAM = correspondance => { const c = nettoyer(correspondance); return id => c[id] ?? `bo-${id}`; };

// Jours ouvrés où l'absence s'applique, avec sa portion, bornés à deux ans.
function joursDe(a) {
  const out = [], fin = finAbsence(a) < addDays(a.du, HORIZON_JOURS) ? finAbsence(a) : addDays(a.du, HORIZON_JOURS);
  for (let d = a.du; d <= fin; d = addDays(d, 1)) {
    if (dow(d) > 4) continue;
    const x = absencesLe([a], d)[0];
    if (x) out.push([d, x.portion]);
  }
  return out;
}

const compte = am => typeAbsence(am.type).absent && (am.statut ?? 'validee') === 'validee';

// L'absence AgenceManager couvre-t-elle chaque jour et créneau de celle du back office ?
export function couvre(am, bo) {
  if (am.collab !== bo.collab || !compte(am)) return false;
  return joursDe(bo).every(([d, p]) => absencesLe([am], d, { inclureDemandees: false })
    .some(x => x.portion === 'journee' || x.portion === p));
}

// Un jour ouvré commun, même personne, absence AgenceManager non refusée et qui compte comme absence.
function chevauche(am, bo) {
  if (am.collab !== bo.collab || am.statut === 'refusee' || !typeAbsence(am.type).absent) return false;
  return joursDe(bo).some(([d]) => absencesLe([am], d).length > 0);
}

/**
 * Plan de reprise : données converties, doublons marqués, rapport pour l'aperçu.
 * @returns { collabs, absences, boTaches, boAffectations, boOrdres, boJournal, reglagesBO, rapport }
 */
export function planReprise(payload, { correspondance = {}, collabsAM = [], absencesAM = [], moi = null } = {}) {
  const corr = nettoyer(correspondance);
  const conv = convertirBO(payload, { correspondance: corr, collabsAM });
  const doublons = [], chevauchements = [];
  const absences = conv.absences.map(bo => {
    const am = absencesAM.find(x => couvre(x, bo));
    if (am) { doublons.push({ bo: bo.id, am: am.id }); return { ...bo, doublon: am.id }; }
    for (const x of absencesAM) if (chevauche(x, bo)) chevauchements.push({ bo: bo.id, am: x.id });
    return bo;
  });
  const parAM = {};
  for (const [boId, amId] of Object.entries(corr)) (parAM[amId] ??= []).push(boId);
  const rapport = {
    crees: conv.rapport.crees,
    associes: Object.entries(corr).map(([boId, amId]) => ({ boId, amId })),
    conflits: Object.entries(parAM).filter(([, l]) => l.length > 1).map(([amId, boIds]) => ({ amId, boIds })),
    moi: moi ? Object.entries(corr).filter(([, amId]) => amId === moi).map(([boId]) => boId) : [],
    doublons, chevauchements,
  };
  const { rapport: _r, ...reste } = conv;
  return { ...reste, absences, rapport };
}

// Arguments du moteur sur les données telles qu'elles seront après « Appliquer ».
export function entreeDeReprise(plan, { collabsAM = [], absencesAM = [], moi = null, coupure = '' } = {}) {
  const ids = new Set(plan.collabs.map(c => c.id));
  return entreeRotation({
    collabs: [...collabsAM.filter(c => !ids.has(c.id)), ...plan.collabs],
    absences: [...absencesAM, ...plan.absences],
    boAffectations: plan.boAffectations, boOrdres: plan.boOrdres, boCalendrier: {},
    reglagesBO: plan.reglagesBO, moi, coupure,
  });
}

/**
 * Ancien moteur (ids du back office, traduits par vers) contre nouveau, jour par jour et créneau par créneau.
 * @returns { identiques, diffs: [{ date, passe, ancien, nouveau, cause }] }
 */
export function comparer(ancien, nouveau, { vers, aujourdhui }) {
  let identiques = 0;
  const diffs = [];
  for (const d of Object.keys(ancien).sort()) {
    const a = ancien[d], n = nouveau[d];
    const att = { ferie: a.ferie || '', matin: a.matin.map(vers), apresmidi: a.apresmidi.map(vers) };
    const obt = n ? { ferie: n.ferie || '', matin: [...n.matin], apresmidi: [...n.apresmidi] } : null;
    if (obt && !!att.ferie === !!obt.ferie && JSON.stringify(att.matin) === JSON.stringify(obt.matin)
      && JSON.stringify(att.apresmidi) === JSON.stringify(obt.apresmidi)) { identiques++; continue; }
    let cause = 'Cause inconnue';
    if (obt && !!att.ferie !== !!obt.ferie) cause = 'Jour férié ou fermé';
    else if (n && dutyIds(att).some(id => n.absents.some(x => x.id === id))) cause = 'Absence saisie dans AgenceManager';
    else if (diffs.length) cause = 'Suite d’un écart précédent';
    diffs.push({ date: d, passe: d < aujourdhui, ancien: att, nouveau: obt, cause });
  }
  return { identiques, diffs };
}

const COLLECTIONS_BO = ['boTaches', 'boAffectations', 'boOrdres', 'boJournal', 'boCalendrier'];
const MARQUES = ['migreLe', 'coupure', 'source', 'migration'];
const backoffice = store => store.reglages().backoffice ?? {};
const meme = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Une vraie reprise a eu lieu (les données d'exemple posent migreLe: 'exemple' sans migration).
export const repriseFaite = b => !!b?.migration;
// L'ancien outil a changé depuis la reprise : ses nouvelles saisies ne sont plus lues par AgenceManager.
export const ancienOutilModifie = (b, sha) => !!(b?.migration && b.source?.sha && sha && sha !== b.source.sha);
// put plutôt que patch : écrit aussi quand les réglages n'ont encore jamais été enregistrés.
const ecrireBackoffice = (store, b) => store.put('reglages', { ...store.reglages(), id: 'general', backoffice: b });

/**
 * Écrit le plan en une fois. Les fiches déjà présentes gardent leurs champs et reçoivent `bo` ;
 * tout le reste porte origine 'bo-migration'. Les réglages remplacés sont gardés pour l'annulation.
 */
export function ecrireReprise(store, plan, { quand, coupure, source = null }) {
  const b = backoffice(store);
  if (repriseFaite(b)) throw new Error('Reprise déjà faite');
  const fiches = plan.collabs.filter(c => store.get('equipe', c.id)).map(c => c.id);
  let t = 0;
  const ecrire = (col, obj) => { const id = store.put(col, obj); t = Math.max(t, store.data[col][id]._t); };
  store.lot(() => {
    for (const c of plan.collabs) {
      const cur = store.get('equipe', c.id);
      ecrire('equipe', cur ? { ...cur, bo: c.bo } : { ...c, origine: ORIGINE });
    }
    for (const a of plan.absences) ecrire('absences', { ...a, origine: ORIGINE });
    const parCle = { boTaches: plan.boTaches, boAffectations: plan.boAffectations, boOrdres: plan.boOrdres, boJournal: plan.boJournal };
    for (const [col, v] of Object.entries(parCle)) for (const [id, x] of Object.entries(v ?? {})) ecrire(col, { ...x, id, origine: ORIGINE });
    // Les marques d'avant (migreLe: 'exemple' des données d'exemple) sont remises à l'annulation.
    const cles = [...Object.keys(plan.reglagesBO ?? {}), 'migreLe', 'coupure', 'source'];
    const avant = Object.fromEntries(cles.filter(k => k in b).map(k => [k, b[k]]));
    const absents = cles.filter(k => !(k in b));
    // Ce qui a été écrit dans les fiches existantes et les réglages : une modification ensuite bloque l'annulation.
    const ecrits = { bo: Object.fromEntries(fiches.map(id => [id, store.get('equipe', id).bo])), reglages: plan.reglagesBO ?? {} };
    ecrireBackoffice(store, { ...b, ...plan.reglagesBO, migreLe: quand, coupure, source, migration: { t, fiches, avant, absents, ecrits } });
  });
}

const vientDeReprise = (id, v) => v.origine === ORIGINE || id.startsWith('bo-');

// Annulable tant que rien de ce que la reprise a écrit (ni le back office fusionné) n'a été modifié depuis.
export function repriseAnnulable(store) {
  const m = backoffice(store).migration;
  if (!m) return { ok: false, raison: 'Aucune reprise à annuler.' };
  const modifie = [...COLLECTIONS_BO.map(c => [c, () => true]), ['equipe', vientDeReprise], ['absences', vientDeReprise]]
    .some(([col, garde]) => Object.entries(store.data[col] ?? {}).some(([id, v]) => v._t > m.t && garde(id, v)));
  const b = backoffice(store), e = m.ecrits ?? { bo: {}, reglages: {} };
  const ficheModifiee = Object.entries(e.bo).some(([id, bo]) => !meme(store.get('equipe', id)?.bo, bo));
  const reglageModifie = Object.entries(e.reglages).some(([k, v]) => !meme(b[k], v));
  return modifie || ficheModifiee || reglageModifie
    ? { ok: false, raison: 'Des données du back office ont été modifiées depuis la reprise : l’annulation les perdrait.' }
    : { ok: true };
}

// Retire ce que la reprise a écrit et remet les réglages d'avant, sans toucher au reste du store.
export function annulerReprise(store) {
  const r = repriseAnnulable(store);
  if (!r.ok) throw new Error(r.raison);
  const b = backoffice(store), m = b.migration;
  store.lot(() => {
    for (const col of ['equipe', 'absences', ...COLLECTIONS_BO]) for (const x of store.list(col)) if (x.origine === ORIGINE) store.remove(col, x.id);
    for (const id of m.fiches) { const cur = store.get('equipe', id); if (cur) { const { bo, ...reste } = cur; store.put('equipe', reste); } }
    const nb = Object.fromEntries(Object.entries(b).filter(([k]) => !MARQUES.includes(k) && !m.absents.includes(k)));
    ecrireBackoffice(store, { ...nb, ...m.avant });
  });
}
