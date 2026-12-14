// Saisie des absences : formulaire (répétition, sans fin) et saisie en masse d'une liste collée
// (port de parseBulk de l'ancien outil back office, avec les types et la fiche d'AgenceManager).

import { addDays } from './dates.js';
import { finAbsence } from './equipe.js';

// v : champs du formulaire. Renvoie l'absence à enregistrer (sans id) ou { erreur }.
export function absenceDuFormulaire(v) {
  const { repete = 'non', jours = [], rang, jourMois, sansFin, ...a } = v;
  const out = { ...a, rec: undefined, sansFin: undefined };
  if (repete !== 'non') {
    if (repete === 'mensuel') out.rec = { freq: 'mensuel', rang: Number(rang), jour: Number(jourMois) };
    else {
      const js = [].concat(jours).map(Number).filter(n => n >= 0 && n <= 4).sort();
      if (!js.length) return { erreur: 'Cochez au moins un jour.' };
      out.rec = { freq: 'hebdo', jours: js, tous: repete === 'quinzaine' ? 2 : 1 };
    }
    out.portionFin = out.portionDebut; // une absence répétée n'a qu'une portion
    if (sansFin) out.au = '';
  } else if (sansFin) {
    out.au = ''; out.sansFin = true;
  } else if (!out.au) return { erreur: 'Indiquez la date de fin, ou cochez « Sans date de fin ».' };
  if (out.au && out.au < out.du) return { erreur: 'La date de fin est avant le début.' };
  out.heures = out.type === 'formation' && out.heures ? Number(out.heures) : undefined;
  return out;
}

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const pad = n => String(n).padStart(2, '0');
const isoValide = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null; };

function lireDate(s, aujourdhui) {
  s = s.trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return isoValide(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/))) {
    const d = +m[1], mo = +m[2];
    let y = m[3] ? +m[3] : null;
    if (y !== null && y < 100) y += 2000;
    if (y === null) {
      // Année devinée : la date la plus proche d'aujourd'hui (fenêtre de 60 jours en arrière à 300 en avant).
      y = +aujourdhui.slice(0, 4); const x = isoValide(y, mo, d);
      if (x && x < addDays(aujourdhui, -60)) y++;
      else if (x && x > addDays(aujourdhui, 300)) y--;
    }
    return isoValide(y, mo, d);
  }
  return null;
}
function lireType(s) {
  const n = norm(s);
  if (!n) return null;
  if (/^(conge|conges|cp|vacances|ca)\b/.test(n)) return 'conges';
  if (/^rtt/.test(n)) return 'rtt';
  if (/^(maladie|arret|am)\b/.test(n)) return 'maladie';
  if (/^(temps partiel|tp)\b/.test(n)) return 'tempspartiel';
  if (/^formation/.test(n)) return 'formation';
  if (/^autre/.test(n)) return 'autre';
  return null;
}
function lirePortion(s) {
  const n = norm(s);
  if (/^(matin|am|mat)$/.test(n)) return 'matin';
  if (/^(apres-midi|apres midi|aprem|ap-midi|apm|pm)$/.test(n)) return 'apresmidi';
  if (/^(journee|jour|journees)$/.test(n)) return 'journee';
  return null;
}
function trouverCollab(q, equipe) {
  const n = norm(q), nomDe = c => norm(`${c.prenom ?? ''} ${c.nom ?? ''}`);
  if (!n) return { err: 'Nom manquant' };
  let f = equipe.filter(c => nomDe(c) === n);
  if (!f.length) f = equipe.filter(c => nomDe(c).startsWith(n) || nomDe(c).split(' ').includes(n));
  if (!f.length) f = equipe.filter(c => `${c.prenom?.[0] ?? ''}${c.nom?.[0] ?? ''}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase() === q.trim().toUpperCase());
  if (f.length === 1) return { c: f[0] };
  return { err: f.length ? `« ${q} » correspond à plusieurs personnes` : `« ${q} » ne correspond à personne de l’équipe` };
}

export function analyserSaisieMasse(texte, { equipe, absences = [], aujourdhui }) {
  return String(texte ?? '').split(/\r?\n/).map((brut, i) => ({ brut, ligne: i + 1 }))
    .filter(l => l.brut.trim() && !/^#/.test(l.brut.trim()))
    .map(({ brut, ligne }) => {
      let parts = brut.split(/\t|;/).map(s => s.trim()).filter(Boolean);
      if (parts.length < 2) parts = brut.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length < 2) { const m = brut.match(/^(.*?)\s+(\d.*)$/); if (m) parts = [m[1], ...m[2].split(/\s+(?:au|à|-)\s+|\s+/)].filter(Boolean); }
      const r = { ligne, brut };
      const mc = trouverCollab(parts[0] || '', equipe);
      if (mc.err) return { ...r, err: mc.err };
      r.collab = mc.c.id;
      const dates = [], notes = [];
      for (const p of parts.slice(1)) {
        const d = lireDate(p, aujourdhui);
        if (d) { dates.push(d); continue; }
        const t = lireType(p); if (t && !r.type) { r.type = t; continue; }
        const po = lirePortion(p); if (po && !r.portion) { r.portion = po; continue; }
        notes.push(p);
      }
      if (!dates.length) return { ...r, err: 'Date absente ou illisible (format attendu : 12/10/2026)' };
      r.du = dates[0]; r.au = dates[1] || dates[0]; r.type ||= 'conges'; r.portion ||= 'journee'; r.note = notes.join(' ');
      if (r.au < r.du) return { ...r, err: 'La date de fin précède la date de début' };
      if (r.au < aujourdhui) r.warn = 'Absence déjà passée';
      const autres = absences.filter(a => !a.rec && a.collab === r.collab);
      if (autres.some(a => a.du === r.du && a.au === r.au && (a.portionDebut || 'journee') === r.portion)) return { ...r, dup: true, warn: 'Déjà enregistrée, sera ignorée' };
      if (autres.some(a => a.du <= r.au && finAbsence(a) >= r.du)) r.warn = 'Chevauche une absence déjà saisie';
      return r;
    });
}

export const absencesDeSaisie = lignes => lignes.filter(r => !r.err && !r.dup)
  .map(r => ({ collab: r.collab, type: r.type, du: r.du, au: r.au, portionDebut: r.portion, portionFin: r.portion, statut: 'validee', note: r.note }));

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'];
const RANGS = { 1: '1er', 2: '2e', 3: '3e', 4: '4e', 5: 'dernier' };
const liste = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`);
export function libelleRepetition(rec) {
  if (rec?.freq === 'mensuel') return `le ${RANGS[rec.rang] ?? rec.rang} ${JOURS[rec.jour]} du mois`;
  const j = liste((rec?.jours ?? []).map(Number).map(n => JOURS[n]));
  return rec?.tous === 2 ? `un ${j} sur deux` : `chaque ${j}`;
}

// Arrêter une absence commencée avant aujourd'hui sans toucher aux jours passés : fin à la veille.
// null si elle commence aujourd'hui ou plus tard, ou si elle est déjà finie.
export function terminerLaVeille(a, aujourdhui) {
  if (!a?.du || a.du >= aujourdhui || finAbsence(a) < aujourdhui) return null;
  const { sansFin, ...reste } = a, hier = addDays(aujourdhui, -1);
  if (a.rec) return { ...reste, au: hier }; // répétée : seule portionDebut compte
  // La fin en demi-journée tombait sur l'ancien dernier jour : hier reste tel qu'il était.
  return { ...reste, au: hier, portionFin: reste.du === hier ? (reste.portionDebut || 'journee') : 'journee' };
}
