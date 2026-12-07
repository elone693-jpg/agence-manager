// Lecture des données de l'outil « Rotation back office » (dépôt privé rotation-back-office-donnees).
// Format : { app: 'rotation-back-office', data: { equipe, absences, ... } }
//   equipe/<id>   : { nom, actif, ... }            (souvent le prénom seul)
//   absences/<id> : { collab, du, au ('' = sans fin), type, portion ('journee'|'matin'|'apresmidi'), rec? }
//   rec : { freq: 'hebdo', jours: [0-4], tous: 1|2 } ou { freq: 'mensuel', rang: 1-5, jour: 0-4 }

import { addDays, dow, mondayOf, diffDays } from './dates.js';

export const TYPES_BO = { conge: 'conges', rtt: 'rtt', maladie: 'maladie', formation: 'formation', tempspartiel: 'tempspartiel', autre: 'autre' };

export const donneesBO = payload => (payload?.app === 'rotation-back-office' ? payload.data ?? {} : payload?.data ?? payload ?? {});

// Même règle que l'outil back office (recMatch).
export function recurrenceValide(r, du, d) {
  const wd = dow(d);
  if (r.freq === 'mensuel') {
    if (wd !== Number(r.jour)) return false;
    if (Number(r.rang) === 5) return addDays(d, 7).slice(5, 7) !== d.slice(5, 7);
    return Math.ceil(Number(d.slice(8)) / 7) === Number(r.rang);
  }
  if (!(r.jours ?? []).map(Number).includes(wd)) return false;
  const n = Math.max(1, Number(r.tous) || 1);
  return n === 1 || Math.round(diffDays(mondayOf(du), mondayOf(d)) / 7) % n === 0;
}

// Jours d'absence sur [from, to] : [{ source, boId, date, portion, type }]
export function joursAbsenceBO(payload, from, to) {
  const out = [];
  for (const [source, a] of Object.entries(donneesBO(payload).absences ?? {})) {
    if (!a?.collab || !a.du || a._del) continue;
    const fin = a.au && a.au < to ? a.au : to;
    for (let d = a.du > from ? a.du : from; d <= fin; d = addDays(d, 1)) {
      if (a.rec && !recurrenceValide(a.rec, a.du, d)) continue;
      out.push({ source, boId: a.collab, date: d, portion: a.portion || 'journee', type: TYPES_BO[a.type] ?? 'autre' });
    }
  }
  return out;
}

// Jours d'absence → absences au format d'AgenceManager (lecture seule, source 'bo').
// Les jours consécutifs d'une même absence sont regroupés ; une demi-journée sur plusieurs jours reste jour par jour.
export function absencesPourAM(jours, correspondance) {
  const tri = [...jours].sort((a, b) => (a.source + a.date).localeCompare(b.source + b.date));
  const out = [];
  for (const j of tri) {
    const collab = correspondance[j.boId];
    if (!collab) continue;
    const prec = out.at(-1);
    if (prec && prec._src === j.source && j.portion === 'journee' && prec.portionFin === 'journee' && addDays(prec.au, 1) === j.date) { prec.au = j.date; continue; }
    out.push({ id: `bo:${j.source}:${j.date}`, _src: j.source, collab, du: j.date, au: j.date, portionDebut: j.portion, portionFin: j.portion,
      type: j.type, statut: 'validee', source: 'bo', note: 'Saisie dans le back office' });
  }
  return out.map(({ _src, ...a }) => a);
}

// Résultat du moteur de rotation → qui est de back office : { date: { matin: [boId], apresmidi: [boId] } }
export function servicesBO(jours) {
  const out = {};
  for (const [d, j] of Object.entries(jours ?? {})) if (!j.ferie) out[d] = { matin: j.matin ?? [], apresmidi: j.apresmidi ?? [] };
  return out;
}

// Portion de service back office d'un collaborateur AgenceManager ce jour-là : 'journee' | 'matin' | 'apresmidi' | null
export function serviceDe(services, correspondance, amId, date) {
  const s = services?.[date];
  if (!s) return null;
  const ids = Object.entries(correspondance).filter(([, a]) => a === amId).map(([b]) => b);
  const m = ids.some(b => s.matin.includes(b)), a = ids.some(b => s.apresmidi.includes(b));
  return m && a ? 'journee' : m ? 'matin' : a ? 'apresmidi' : null;
}

// ---------- Correspondance des collaborateurs ----------
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s-]/g, ' ').trim();
const mots = s => norm(s).split(/[\s-]+/).filter(Boolean);

// Similarité de Jaro-Winkler (0 à 1), pour les petites différences d'orthographe (Mireille / Mirielle).
export function similarite(a, b) {
  if (a === b) return 1;
  const md = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const ma = new Array(a.length).fill(false), mb = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - md); j < Math.min(b.length, i + md + 1); j++) {
      if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = true; m++; break; }
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) if (ma[i]) { while (!mb[k]) k++; if (a[i] !== b[k]) t++; k++; }
  const jaro = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let p = 0; while (p < 4 && a[p] === b[p]) p++;
  return jaro + p * 0.1 * (1 - jaro);
}

// Propose une correspondance back office → AgenceManager.
// certitude : 'sure' (nom identique ou prénom unique identique), 'probable' (orthographe voisine), 'aucune'.
export function proposerCorrespondances(equipeBO, equipeAM) {
  const am = equipeAM.map(c => ({ id: c.id, prenom: mots(c.prenom), tout: mots(`${c.prenom} ${c.nom}`) }));
  const pris = new Set(), res = [];
  const bo = Object.entries(equipeBO).map(([id, c]) => ({ id, nom: c.nom ?? '', m: mots(c.nom) })).filter(c => c.m.length);
  // 1. Nom complet identique, puis tous les mots du back office présents côté AgenceManager.
  for (const c of bo) {
    const exact = am.filter(a => !pris.has(a.id) && a.tout.join(' ') === c.m.join(' '));
    const inclus = am.filter(a => !pris.has(a.id) && c.m.every(w => a.tout.includes(w)));
    const choix = exact.length === 1 ? exact[0] : inclus.length === 1 ? inclus[0] : null;
    if (choix) { pris.add(choix.id); res.push({ boId: c.id, nomBO: c.nom, amId: choix.id, certitude: 'sure' }); }
  }
  // 2. Prénom à l'orthographe voisine.
  for (const c of bo) {
    if (res.some(r => r.boId === c.id)) continue;
    const cands = am.filter(a => !pris.has(a.id)).map(a => ({ a, s: Math.max(...a.prenom.map(p => similarite(c.m[0], p))) })).filter(x => x.s >= 0.88).sort((x, y) => y.s - x.s);
    if (cands.length && (cands.length === 1 || cands[0].s - cands[1].s > 0.03)) {
      pris.add(cands[0].a.id);
      res.push({ boId: c.id, nomBO: c.nom, amId: cands[0].a.id, certitude: 'probable' });
    } else res.push({ boId: c.id, nomBO: c.nom, amId: null, certitude: 'aucune' });
  }
  return bo.map(c => res.find(r => r.boId === c.id));
}
