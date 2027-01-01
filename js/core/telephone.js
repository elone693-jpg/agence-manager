// Agenda du téléphone Android dans les deux sens, avec l'app AM Agenda (android/).
//
// Deux issues du dépôt privé servent de boîtes aux lettres, chacune écrite par un seul côté :
//   « Agenda » (ouverte), écrite par le téléphone : « #AGENDA » puis « #TEL {json} »
//       { v, dev, canal, h, du, au, rdv: [rendez-vous des autres calendriers], ops: [changements faits
//         dans le calendrier AgenceManager], fait: [ordres exécutés] }
//   « AgenceManager vers téléphone » (fermée), écrite ici : « #CANAL » puis { v, dev, recu, vu, tz, du, au, ev, cmd }
//       ev : tâches à afficher ; cmd : ordres sur les rendez-vous du téléphone ; recu, vu : accusés de réception.
// Le téléphone n'a donc besoin que du droit Issues : sa clé ne peut pas lire donnees.json.
// Rien n'est perdu si un message est lu deux fois ou remplacé : changements et ordres sont renvoyés
// jusqu'à leur accusé, et les appliquer deux fois donne le même résultat.

import { isISO, addDays, toMin, toHHMM } from './dates.js';
import { instances, joursTache, auAStocker } from './agenda.js';
import { deplacerOccurrence } from './recurrentes.js';
import { planDeplacement } from './glisser.js';
import { basculeGroupe } from './groupe.js';

export const TITRE_CANAL = 'AgenceManager vers téléphone';
export const estCanal = titre => String(titre ?? '').trim() === TITRE_CANAL;
export const LIMITE_CORPS = 60000; // une issue accepte 65 536 caractères
const JOURS_PASSES = 14, JOURS_REPETEES = 90, JOURS_SIMPLES = 365;
const MARQUE_TEL = '#TEL ';

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEV = /^[a-z0-9]{6,20}$/;
const REF = /^\d{1,19}(@\d{1,19})?$/;
const heure = v => (typeof v === 'string' && HEURE.test(v) ? v : '');
const titre = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '');
const entier = v => Number.isSafeInteger(v) && v >= 0;
const objet = v => v && typeof v === 'object' && !Array.isArray(v);

// Un champ absent reste absent : une modification n'envoie que ce qui a changé.
function lireChamps(c) {
  if (!objet(c)) return null;
  const out = {};
  if ('t' in c) out.t = titre(c.t) || '(sans titre)';
  if ('d' in c) {
    if (!isISO(c.d)) return null;
    out.d = c.d; out.h = heure(c.h); out.f = out.h ? heure(c.f) : '';
    if (out.f && out.f <= out.h) out.f = '';
    if (isISO(c.x) && c.x > c.d) out.x = c.x;
  }
  if ('s' in c) out.s = !!c.s;
  if (typeof c.n === 'string' && c.n.trim()) out.n = c.n.trim().slice(0, 5000);
  if (objet(c.r) && ['hebdo', '2sem', 'mensuel'].includes(c.r.freq)) out.r = { freq: c.r.freq, ...(isISO(c.r.jusqu) ? { jusqu: c.r.jusqu } : {}) };
  return out;
}

// Message du téléphone, contrôlé champ par champ ; null si ce n'en est pas un.
export function lireTelephone(texte) {
  const ligne = String(texte ?? '').split(/\r?\n/).find(l => l.startsWith(MARQUE_TEL));
  if (!ligne) return null;
  let m;
  try { m = JSON.parse(ligne.slice(MARQUE_TEL.length)); } catch { return null; }
  if (!objet(m) || m.v !== 1 || !DEV.test(m.dev ?? '') || !entier(m.canal) || !m.canal || typeof m.h !== 'string' || !isISO(m.du) || !isISO(m.au)) return null;
  const rdv = (Array.isArray(m.rdv) ? m.rdv : []).flatMap(r => {
    const c = objet(r) && REF.test(r.r ?? '') ? lireChamps({ t: r.t, d: r.d, x: r.x, h: r.h, f: r.f }) : null;
    return c ? [{ id: `rdv-${r.r}`, ref: r.r, modifiable: r.m === 1, calendrier: titre(r.c), titre: c.t, date: c.d, debut: c.h, fin: c.f, journee: !c.h, ...(c.x && !c.h ? { jusqu: c.x } : {}) }] : [];
  });
  const ops = (Array.isArray(m.ops) ? m.ops : []).flatMap(o => {
    if (!objet(o) || !entier(o.n) || !entier(o.t)) return [];
    if (o.type === 'supprimer') return typeof o.k === 'string' ? [{ n: o.n, t: o.t, type: 'supprimer', k: o.k }] : [];
    const c = lireChamps(o.c);
    if (!c) return [];
    if (o.type === 'creer') return c.d ? [{ n: o.n, t: o.t, type: 'creer', c }] : [];
    return o.type === 'modifier' && typeof o.k === 'string' ? [{ n: o.n, t: o.t, type: 'modifier', k: o.k, c }] : [];
  }).sort((a, b) => a.n - b.n);
  const fait = (Array.isArray(m.fait) ? m.fait : []).filter(f => objet(f) && typeof f.id === 'string').map(f => ({ id: f.id, erreur: f.e ? titre(f.e) : '' }));
  return { dev: m.dev, canal: m.canal, h: m.h.slice(0, 80), du: m.du, au: m.au, rdv, ops, fait };
}

// « id », « id@jour » (occurrence d'une série) ou « id#jour » (jour suivant d'une tâche sur plusieurs jours).
function lireCle(k) {
  const m = /^(.+)([@#])(\d{4}-\d{2}-\d{2})$/.exec(k);
  return m ? { id: m[1], occ: m[2] === '@' ? m[3] : '', bloc: m[2] === '#' ? m[3] : '' } : { id: k, occ: '', bloc: '' };
}

const estModifie = (store, id, champs) => {
  const t = store.get('taches', id);
  return Object.keys(champs).some(k => JSON.stringify(t[k] ?? null) !== JSON.stringify(champs[k] ?? null));
};

/**
 * Applique les changements faits dans le calendrier du téléphone. Chaque champ garde l'heure du changement :
 * s'il a été modifié depuis dans AgenceManager, c'est AgenceManager qui l'emporte (fusion habituelle du store).
 * @param analyse  titre → { cat, collabs } pour une tâche créée sur le téléphone
 * @returns nombre de changements appliqués
 */
export function appliquerOps(store, { dev, ops }, recu, { aujourdhui, analyse = () => ({}) }) {
  let nb = 0;
  const ecrire = (id, champs, t) => {
    const cur = store.get('taches', id);
    const gardes = Object.fromEntries(Object.entries(champs).filter(([k]) => store.dateChamp('taches', id, k) <= t));
    if (!Object.keys(gardes).length || !estModifie(store, id, gardes)) return;
    const suite = { ...cur, ...gardes, id };
    for (const k of Object.keys(suite)) if (suite[k] === undefined) delete suite[k];
    store.put('taches', suite, t);
    nb++;
  };
  for (const o of ops) {
    if (o.n <= recu) continue;
    // Identifiant fixe : deux appareils qui lisent le même message créent la même tâche, pas deux.
    const nid = `tel-${dev}-${o.n}`;
    if (o.type === 'creer') {
      if (store.data.taches[nid]) continue;
      const { t, d, x, h, f, s, n, r } = o.c, { cat, collabs } = analyse(t);
      const au = !r && x ? auAStocker({ date: d, au: x }) : undefined;
      store.put('taches', { id: nid, titre: t, cat: cat ?? 'admin', date: d, debut: h, fin: f, collabs: collabs ?? [], statut: s && !r ? 'fait' : 'afaire', prio: 'normale',
        notes: n ?? '', source: 'telephone', ...(au ? { au } : {}), ...(r ? { rec: r } : {}), ...(s && !r ? { faitLe: aujourdhui } : {}) }, o.t);
      nb++;
      continue;
    }
    const { id, occ, bloc } = lireCle(o.k);
    const t = store.get('taches', id);
    if (!t) continue;
    const serie = !!t.rec?.freq;
    if (serie !== !!occ) continue; // la tâche est devenue (ou n'est plus) répétée depuis : le téléphone recevra la nouvelle version
    if (o.type === 'supprimer') {
      if (occ) ecrire(id, { occ: { ...(t.occ ?? {}), [occ]: { ...(t.occ?.[occ] ?? {}), annule: true } } }, Math.max(o.t, store.dateChamp('taches', id, 'occ')));
      else if (bloc) ecrire(id, { au: auAStocker({ date: t.date, au: joursTache(t).filter(j => j < bloc).at(-1) }) }, o.t);
      else if (t._t <= o.t) { store.remove('taches', id, o.t); nb++; }
      continue;
    }
    const c = o.c;
    if (occ) {
      if (t.occ?.[occ]?.annule) continue;
      const etat = c.s === undefined ? (t.occ?.[occ]?.statut ?? 'afaire') : c.s ? 'fait' : 'afaire';
      if (c.d && (c.d !== occ || c.h !== (t.debut || '') || c.f !== (t.fin || ''))) {
        // Seule cette occurrence bouge : détachée de la série, comme au glisser-déposer.
        const { occ: occs, tache } = deplacerOccurrence(t, occ, c.d);
        if (!store.data.taches[nid]) store.put('taches', { ...tache, id: nid, debut: c.h, fin: c.f, statut: etat, ...(c.t ? { titre: c.t } : {}) }, o.t);
        store.put('taches', { ...t, occ: occs, id }, o.t);
        nb++;
      } else {
        if (c.t) ecrire(id, { titre: c.t }, o.t);
        if (c.s !== undefined) ecrire(id, { occ: { ...(t.occ ?? {}), [occ]: { ...(t.occ?.[occ] ?? {}), statut: etat } } }, Math.max(o.t, store.dateChamp('taches', id, 'occ')));
      }
      continue;
    }
    const champs = {};
    if (c.t) champs.titre = c.t;
    if (c.d) {
      Object.assign(champs, planDeplacement(new Map([[id, t]]), { id, date: bloc || t.date }, { date: c.d, debut: c.h })?.patchs[id] ?? {});
      if (c.f !== (champs.fin ?? t.fin ?? '')) champs.fin = c.f;
      const seul = joursTache(t).length < 2;
      if (seul && c.x && !c.r) champs.au = auAStocker({ date: champs.date ?? t.date, au: c.x });
      if (c.r && seul) { champs.rec = c.r; champs.au = undefined; }
    }
    if (c.s !== undefined && c.s !== (t.statut === 'fait')) Object.assign(champs, basculeGroupe(t, aujourdhui));
    ecrire(id, champs, o.t);
  }
  return nb;
}

// Rendez-vous du téléphone : l'instantané remplace ceux de sa période. Un ordre pas encore exécuté garde la
// priorité, sinon la modification faite ici disparaîtrait de l'écran jusqu'au passage du téléphone.
export function planRdv(existants, { rdv, du, au }, commandes) {
  const voulus = new Map(rdv.map(r => [r.id, r]));
  for (const k of commandes) {
    const id = `rdv-${k.ref}`, r = voulus.get(id);
    if (!r) continue;
    if (k.type === 'supprimer') voulus.delete(id); else voulus.set(id, avecChamps(r, k.c));
  }
  const sig = r => JSON.stringify([r.titre, r.date, r.debut, r.fin, r.jusqu ?? '', !!r.journee, r.calendrier, r.ref ?? '', !!r.modifiable]);
  const avant = new Map(existants.map(e => [e.id, e]));
  return {
    ecrire: [...voulus.values()].filter(r => !avant.has(r.id) || sig(avant.get(r.id)) !== sig(r)),
    supprimer: existants.filter(e => !voulus.has(e.id) && (e.jusqu ?? e.date) >= du && e.date <= au).map(e => e.id),
  };
}

// Champs { t, d, x, h, f } d'un ordre appliqués à un rendez-vous affiché.
export function avecChamps(r, c) {
  const { jusqu: _j, ...base } = r;
  const d = c.d ?? r.date, h = c.h ?? r.debut, x = 'd' in c ? c.x : r.jusqu;
  return { ...base, titre: c.t ?? r.titre, date: d, debut: h, fin: c.f ?? r.fin, journee: !h, ...(x && x > d && !h ? { jusqu: x } : {}) };
}

// Ordre à envoyer au téléphone. Un ordre en attente pour le même rendez-vous est repris dans le nouveau.
export function nouvelOrdre(commandes, ref, type, c = {}) {
  const avant = commandes.filter(k => k.ref === ref);
  return { ordre: { ref, type, c: type === 'supprimer' ? {} : Object.assign({}, ...avant.filter(k => k.type === 'modifier').map(k => k.c), c) }, remplace: avant.map(k => k.id) };
}

// Corps de l'issue lue par le téléphone : identique tant que rien ne change (comparé avant chaque envoi).
export function contenuCanal({ taches, commandes, tel, tz, aujourdhui }) {
  const du = addDays(aujourdhui, -JOURS_PASSES);
  let au = addDays(aujourdhui, JOURS_SIMPLES);
  const liste = [
    ...instances(taches.filter(t => !t.rec?.freq), du, au),
    ...instances(taches.filter(t => t.rec?.freq), du, addDays(aujourdhui, JOURS_REPETEES)),
  ].filter(i => i.statut !== 'annule').sort((a, b) => (a.date + a.key).localeCompare(b.date + b.key));
  const cmd = commandes.map(k => ({ id: k.id, r: k.ref, type: k.type, c: k.c ?? {} })).sort((a, b) => a.id.localeCompare(b.id));
  const ecrire = ev => `#CANAL\n${JSON.stringify({ v: 1, dev: tel.dev, recu: tel.recu ?? 0, vu: tel.vu ?? '', tz, du, au, ev, cmd })}`;
  let taille = ecrire([]).length;
  const ev = [];
  for (const i of liste) {
    const f = i.debut ? (i.fin && i.fin > i.debut ? i.fin : toHHMM(Math.min(toMin(i.debut) + 60, 23 * 60 + 59))) : '';
    // Ni notes, ni participants : une app du téléphone autorisée à lire l'agenda les verrait.
    const e = { k: i.key, t: titre(i.tache.titre) || '(sans titre)', d: i.date, ...(i.debut ? { h: i.debut, f } : {}), ...(i.statut === 'fait' ? { s: 1 } : {}) };
    taille += JSON.stringify(e).length + 1;
    if (taille > LIMITE_CORPS) {
      // Trop long : la période annoncée s'arrête à la veille, le téléphone garde le reste tel quel.
      au = addDays(i.date, -1);
      return ecrire(ev.filter(x => x.d <= au));
    }
    ev.push(e);
  }
  return ecrire(ev);
}
