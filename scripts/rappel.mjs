// Prépare le mail de rappel de 17 h (back office du prochain jour ouvré) à partir des données d'AgenceManager.
// Porté de l'ancien outil « Rotation back office » : mêmes lignes, même sortie, moteur interne (js/core/rotation.js).
//
// Usage : node scripts/rappel.mjs [source] [date-du-jour AAAA-MM-JJ]
//   source par défaut : github:<AM_DEPOT ou elone693-jpg/agence-manager-donn-es>/donnees.json, lu avec `gh`
//   (déjà connecté sur le Mac), avec repli sur la copie de l'app Mac ; sinon le chemin d'un fichier donnees.json.
//   Lien vers l'application en fin de mail : AM_URL (optionnel).
// Sortie : JSON {envoyer, sujet, texte}, ou {envoyer: false, raison}, sur la sortie standard.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store } from '../js/core/store.js';
import { DEFAUT_REGLAGES } from '../js/core/defaults.js';
import { moiDe, nomComplet } from '../js/core/equipe.js';
import { entreeRotation, calculerRotation, dutyIds } from '../js/core/rotation.js';
import { absencesDeTaches } from '../js/core/groupe.js';
import { joursARisque } from '../js/core/bureaux.js';
import { progression } from '../js/core/boStats.js';
import { addDays, dow, fmtCourt, nomJour, todayISO } from '../js/core/dates.js';

const majuscule = s => s.charAt(0).toUpperCase() + s.slice(1);
const libJour = d => `${nomJour(dow(d))} ${fmtCourt(d)}`;

/**
 * @param data        données brutes d'AgenceManager ({ col: { id: {..., _t, _del} } }, contenu de donnees.json)
 * @param aujourdhui  AAAA-MM-JJ
 * @returns {envoyer, sujet, texte, cible, qui} ou {envoyer: false, raison}
 */
export function composerRappel(data, aujourdhui, { maintenant = Date.now(), lien = '', note = '' } = {}) {
  const store = new Store(data);
  const reglages = store.reglages();
  const R = { ...DEFAUT_REGLAGES.backoffice, ...(reglages.backoffice ?? {}) };
  if (!R.migration) return { envoyer: false, raison: 'reprise du back office pas encore faite dans AgenceManager' };
  if (dow(aujourdhui) > 4) return { envoyer: false, raison: 'week-end' };

  const collabs = store.list('equipe');
  const parId = col => Object.fromEntries(store.list(col).map(({ id, ...v }) => [id, v]));
  const entree = entreeRotation({
    collabs, absences: [...store.list('absences'), ...absencesDeTaches(store.list('taches'))], boAffectations: parId('boAffectations'), boOrdres: parId('boOrdres'),
    boCalendrier: parId('boCalendrier'), reglagesBO: R, moi: moiDe(reglages, collabs), coupure: R.coupure ?? '',
  });
  if (!entree.equipe.length) return { envoyer: false, raison: 'personne dans la rotation du back office' };
  const nom = id => { const c = store.get('equipe', id); return c ? nomComplet(c) : '?'; };

  // Prochain jour ouvré du back office : ni week-end, ni férié, ni jour fermé par la direction (40 jours au plus).
  let cible = addDays(aujourdhui, 1);
  for (let i = 0; i < 40 && (dow(cible) > 4 || entree.ferie(cible)); i++) cible = addDays(cible, 1);
  const P = calculerRotation({ from: cible, to: cible, ...entree })[cible];
  const qui = dutyIds(P);

  const titre = qui.length ? qui.map(nom).join(' et ') : 'personne';
  const quand = cible === addDays(aujourdhui, 1) ? `Demain (${libJour(cible)})` : majuscule(libJour(cible));
  const lignes = [`${quand}, ${qui.length ? `${titre} ${qui.length > 1 ? 'sont' : 'est'} de back office` : 'personne n\'est disponible pour le back office'}.`];
  if (P.relais) lignes.push(`Relais : matin ${P.matin.map(nom).join(', ') || 'personne'}, après-midi ${P.apresmidi.map(nom).join(', ') || 'personne'}.`);
  if (P.short.matin || P.short.apresmidi) lignes.push('⚠ Back office non couvert sur une partie de la journée : à organiser.');
  if (P.doublure.length) lignes.push(`En doublure : ${P.doublure.map(nom).join(', ')}.`);
  if (P.manual) lignes.push(P.manual === 'echange' ? 'Ce jour résulte d\'un échange de tours.' : 'Ce jour a été avancé à la main.');
  if (P.absents.length) lignes.push(`Absents : ${P.absents.map(x => nom(x.id) + (x.p !== 'journee' ? ` (${x.p === 'matin' ? 'matin' : 'après-midi'})` : '')).join(', ')}.`);

  const taches = store.list('boTaches').sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99));
  lignes.push('', 'Programme :');
  for (const [slot, lib] of [['matin', 'Matin'], ['apresmidi', 'Après-midi']]) {
    const l = taches.filter(t => t.creneau === slot).map(t => t.nom);
    if (l.length) lignes.push(`- ${lib} : ${l.join(', ')}`);
  }
  const g = progression(store.get('boJournal', aujourdhui) ?? {}, taches);
  if (g.total) lignes.push('', `Aujourd'hui : ${g.n}/${g.total} tâches cochées${g.n < g.total ? ' (programme incomplet)' : ''}.`);

  const risques = joursARisque(calculerRotation({ from: addDays(aujourdhui, 1), to: addDays(aujourdhui, 14), ...entree }), entree.equipe, { seuil: R.seuil });
  if (risques.length) {
    lignes.push('', 'Jours à risque dans les 2 semaines :');
    for (const r of risques) lignes.push(`- ${libJour(r.d)} : ${r.level === 'crit' ? 'back office non couvert' : `${String(r.eff).replace('.', ',')} présent${r.eff > 1 ? 's' : ''}`}`);
  }
  // Pas de date d'export dans donnees.json : la dernière modification synchronisée en tient lieu.
  let dernier = 0;
  for (const col of Object.values(data)) for (const v of Object.values(col ?? {})) if (v?._t > dernier) dernier = v._t;
  const ageJ = Math.round((maintenant - dernier) / 864e5);
  if (dernier && ageJ >= 3) lignes.push('', `Aucune modification synchronisée depuis ${ageJ} jours : ouvrez AgenceManager pour mettre les données à jour.`);
  if (note) lignes.push('', note);
  if (lien) lignes.push('', `AgenceManager : ${lien}`);

  return { envoyer: true, sujet: `Back office ${libJour(cible)} : ${titre}`, texte: lignes.join('\n'), cible, qui };
}

function lireGithub(spec) {
  const [owner, repo, ...chemin] = spec.slice(7).split('/');
  const gh = [process.env.GH_BIN, join(homedir(), '.local/bin/gh'), '/opt/homebrew/bin/gh', '/usr/local/bin/gh', 'gh'].find(b => b && (b === 'gh' || existsSync(b)));
  // Média brut : fonctionne aussi au-delà de 1 Mo (le champ content de l'API est alors vide).
  const brut = execFileSync(gh, ['api', '-H', 'Accept: application/vnd.github.raw', `repos/${owner}/${repo}/contents/${chemin.join('/')}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(brut);
}

// Copie des données tenue par l'app Mac installée (js/ui/bureau.js) : repli si le dépôt est illisible.
const COPIE_MAC = () => join(homedir(), 'Library/Application Support/AgenceManager/donnees.json');
const estLance = () => { try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };

if (process.argv[1] && estLance()) {
  const [src = `github:${process.env.AM_DEPOT || 'elone693-jpg/agence-manager-donn-es'}/donnees.json`, jour = todayISO()] = process.argv.slice(2);
  let data, note = '';
  try { data = src.startsWith('github:') ? lireGithub(src) : JSON.parse(readFileSync(src, 'utf8')); }
  catch (e) {
    const cause = String(e.stderr || e.message).trim().split('\n')[0];
    try {
      if (!src.startsWith('github:')) throw e;
      data = JSON.parse(readFileSync(COPIE_MAC(), 'utf8'));
      note = `Note : données lues dans la copie enregistrée sur ce Mac, le dépôt de synchro était illisible (${cause}).`;
    } catch {
      console.log(JSON.stringify({ envoyer: false, raison: `données illisibles (${src}) : ${cause}` }));
      process.exit(0);
    }
  }
  const r = composerRappel(data, jour, { lien: process.env.AM_URL || '', note });
  console.log(JSON.stringify(r.envoyer ? { envoyer: true, sujet: r.sujet, texte: r.texte } : r, null, 2));
}
