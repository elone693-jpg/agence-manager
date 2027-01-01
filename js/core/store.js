// Données : { col: { id: { ...champs, _t: horodatage, _del?: true } } }
// Chaque élément porte sa date de modification (_t) : à la fusion, la plus récente gagne,
// et les suppressions (_del) se propagent aux autres appareils.

import { DEFAUT_CATEGORIES, DEFAUT_OBLIGATIONS, DEFAUT_REGLAGES } from './defaults.js';

export const COLLECTIONS = ['equipe', 'taches', 'absences', 'obligations', 'inbox', 'memos', 'reglages', 'agenda',
  'boTaches', 'boAffectations', 'boOrdres', 'boCalendrier', 'boJournal', 'telOrdres'];
// Collections fusionnées champ par champ (et non élément entier) : un seul élément y regroupe des
// réglages modifiés indépendamment sur le Mac et l'iPhone. _tf : { chemin: horodatage } ; le chemin
// descend d'un niveau dans les objets (« planif.heureEM »), pas dans les tableaux (« planif.regles »).
const PAR_CHAMP = new Set(['reglages', 'taches', 'absences', 'equipe']);
const PURGE_SUPPRESSIONS_JOURS = 90;

// Clés qui atteindraient Object.prototype pendant une fusion : jamais lues dans des données reçues.
const CLES_INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);
const cheminSur = ch => !ch.split('.').some(k => CLES_INTERDITES.has(k));

// Données venues de l'extérieur (dépôt, sauvegarde importée, copie du Mac) : objet de collections attendu,
// clés dangereuses retirées à tous les niveaux, identifiants limités (ils finissent dans des attributs HTML).
const ID_SUR = /^[^<>"'`&\s]{1,200}$/;
const objet = v => v && typeof v === 'object' && !Array.isArray(v);
function nettoyer(v, profondeur = 0) {
  if (profondeur > 20) return null;
  if (Array.isArray(v)) return v.map(x => nettoyer(x, profondeur + 1));
  if (!objet(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) if (cheminSur(k)) out[k] = nettoyer(x, profondeur + 1);
  return out;
}
export function assainir(data) {
  if (!objet(data)) throw new Error('Fichier de données illisible.');
  const out = {};
  for (const [col, elements] of Object.entries(data)) {
    if (!cheminSur(col) || !objet(elements)) continue;
    out[col] = {};
    for (const [id, el] of Object.entries(elements)) if (cheminSur(id) && ID_SUR.test(id) && objet(el)) out[col][id] = nettoyer(el);
  }
  return out;
}

export const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

export function emptyData(now = Date.now()) {
  const data = Object.fromEntries(COLLECTIONS.map(c => [c, {}]));
  data.reglages.general = { ...DEFAUT_REGLAGES, categories: DEFAUT_CATEGORIES, _t: now };
  for (const o of DEFAUT_OBLIGATIONS) data.obligations[o.id] = { ...o, _t: now };
  return data;
}

export class Store {
  constructor(data, clock = () => Date.now()) {
    this.clock = clock;
    // Valeurs par défaut datées de 0 : à la première synchro, les vrais réglages des autres appareils l'emportent.
    this.data = data ?? emptyData(0);
    for (const c of COLLECTIONS) this.data[c] ??= {};
    this.listeners = new Set();
  }

  get(col, id) { const v = this.data[col][id]; return v && !v._del ? { id, ...v } : null; }
  list(col) { return Object.entries(this.data[col]).filter(([, v]) => !v._del).map(([id, v]) => ({ id, ...v })); }

  // quand : date réelle d'un changement fait ailleurs (calendrier du téléphone) ; maintenant par défaut.
  put(col, obj, quand = this.clock()) {
    const id = obj.id ?? uid();
    const { id: _ignore, ...rest } = obj;
    // _t strictement croissant : deux écritures dans la même milliseconde restent ordonnées.
    const ancien = this.data[col][id];
    const t = Math.max(quand, (ancien?._t ?? 0) + 1);
    const { _tf: _a, _t: _b, _tfT: _c, ...champs } = rest;
    this.data[col][id] = PAR_CHAMP.has(col) ? { ...champs, _t: t, _tf: datesParChamp(ancien, champs, t), _tfT: t } : { ...rest, _t: t };
    this.emit();
    return id;
  }

  patch(col, id, fields) {
    const cur = this.get(col, id);
    if (!cur) return null;
    return this.put(col, { ...cur, ...fields, id });
  }

  // Date de dernière modification d'un champ.
  dateChamp(col, id, champ) {
    const el = this.data[col][id];
    if (!el || !tfValide(el)) return el?._t ?? 0;
    const dates = Object.entries(el._tf).filter(([ch]) => ch === champ || ch.startsWith(`${champ}.`)).map(([, t]) => t);
    return dates.length ? Math.max(...dates) : 0;
  }

  remove(col, id, quand = this.clock()) {
    const prev = this.data[col][id]?._t ?? 0;
    this.data[col][id] = { _del: true, _t: Math.max(quand, prev + 1) };
    this.emit();
  }

  reglages() { return this.get('reglages', 'general') ?? emptyData().reglages.general; }
  categories() { return this.reglages().categories ?? DEFAUT_CATEGORIES; }
  categorie(id) { return this.categories().find(c => c.id === id) ?? { id, nom: id, couleur: '#8a8f98', duree: 60 }; }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { if (this.suspendu) { this.enAttente = true; return; } for (const fn of this.listeners) fn(); }
  // Plusieurs écritures, une seule émission (reprise du back office : des centaines d'éléments).
  lot(fn) {
    const deja = this.suspendu;
    this.suspendu = true;
    try { return fn(); } finally {
      if (!deja) { this.suspendu = false; this.enAttente = false; this.emit(); }
    }
  }

  replace(data) { this.data = data; for (const c of COLLECTIONS) this.data[c] ??= {}; this.emit(); }
}

// Fusion élément par élément : la version la plus récente gagne.
export function merge(a, b, now = Date.now()) {
  const out = {};
  for (const c of new Set([...COLLECTIONS, ...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    if (!cheminSur(c)) continue;
    const A = a?.[c] ?? {}, B = b?.[c] ?? {};
    out[c] = {};
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
      if (!cheminSur(id)) continue;
      const x = A[id], y = B[id];
      const win = PAR_CHAMP.has(c) && x && y && !x._del && !y._del ? fusionChamps(x, y)
        : !x ? y : !y ? x : (y._t > x._t ? y : x);
      if (win._del && now - win._t > PURGE_SUPPRESSIONS_JOURS * 86400000) continue;
      out[c][id] = win;
    }
  }
  return out;
}

// ---------- Fusion champ par champ ----------
const objetSimple = v => v && typeof v === 'object' && !Array.isArray(v);
function chemins(el) {
  const out = {};
  for (const [k, v] of Object.entries(el ?? {})) {
    if (k === '_t' || k === '_tf' || k === '_tfT' || k === '_del') continue;
    if (objetSimple(v) && Object.keys(v).length) for (const [k2, v2] of Object.entries(v)) out[`${k}.${k2}`] = v2;
    else out[k] = v;
  }
  return out;
}
// _tfT = _t au moment où _tf a été calculé. Un appareil resté en 1.20.0 réécrit tâches, absences et équipe
// en recopiant _tf tel quel avec un _t neuf : ces dates par champ sont alors périmées et ignorées.
const tfValide = el => el?._tf && (el._tfT === undefined || el._tfT === el._t);
const dateDe = (el, ch) => (tfValide(el) ? el._tf[ch] : undefined) ?? el?._t ?? 0;

// Date de chaque champ après une écriture : inchangé = date d'avant, modifié ou retiré = maintenant.
function datesParChamp(ancien, champs, t) {
  const avant = ancien && !ancien._del ? chemins(ancien) : {};
  const apres = chemins(champs);
  const tf = {};
  for (const ch of new Set([...Object.keys(avant), ...Object.keys(apres), ...Object.keys(tfValide(ancien) ? ancien._tf : {})])) {
    const memeValeur = ch in avant === ch in apres && stable(avant[ch]) === stable(apres[ch]);
    tf[ch] = memeValeur ? dateDe(ancien, ch) : t;
  }
  return tf;
}

function fusionChamps(x, y) {
  if (stable(x) === stable(y)) return x; // fusion(a, a) = a : pas d'aller-retour inutile entre appareils
  const cx = chemins(x), cy = chemins(y);
  const plat = {}, tf = {};
  for (const ch of new Set([...Object.keys(cx), ...Object.keys(cy), ...Object.keys(tfValide(x) ? x._tf : {}), ...Object.keys(tfValide(y) ? y._tf : {})])) {
    if (!cheminSur(ch)) continue;
    const tx = dateDe(x, ch), ty = dateDe(y, ch);
    // À égalité de date, on départage par la valeur pour que fusion(a, b) = fusion(b, a).
    const prendY = ty > tx || (ty === tx && stable(cy[ch]) > stable(cx[ch]));
    const [src, t] = prendY ? [cy, ty] : [cx, tx];
    tf[ch] = t;
    if (ch in src) plat[ch] = src[ch];
  }
  const out = {};
  for (const [ch, v] of Object.entries(plat)) {
    const i = ch.indexOf('.');
    if (i < 0) out[ch] = v;
    else (out[ch.slice(0, i)] = objetSimple(out[ch.slice(0, i)]) ? out[ch.slice(0, i)] : {})[ch.slice(i + 1)] = v;
  }
  const t = Math.max(x._t ?? 0, y._t ?? 0);
  return { ...out, _t: t, _tf: tf, _tfT: t };
}

// Égalité indépendante de l'ordre des clés (évite les allers-retours inutiles entre appareils).
export function sameData(a, b) { return stable(a) === stable(b); }
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
