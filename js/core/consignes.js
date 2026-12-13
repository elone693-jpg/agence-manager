// Consignes de planification écrites en français, traduites par Claude en règles que le planificateur
// applique (core/planificateur.js). Claude ne place jamais un rendez-vous lui-même : il produit des règles,
// vérifiées ici une par une avant d'être gardées. Ce qui n'est pas sûr est rendu au manager, jamais deviné.

import { fmtCourt, fmtHeure, fmtMois } from './dates.js';

export const TYPES = ['interdire', 'preferer', 'horaire', 'exclure'];
const ACTIVITES = { de: ['double écoute', 'doubles écoutes'], em: ['entretien mensuel', 'entretiens mensuels'] };
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Garde les règles valides de la réponse de Claude.
 * reponse : { regles: [...], nonCompris: [texte] } ; ctx : { collabs: [{ id, prenom, nom }], mois: 'AAAA-MM' planifié }
 * Portée : une règle sans dates vaut pour le mois planifié (champ mois), sauf portee: 'toujours' de Claude.
 * C'est l'app qui fixe le mois, jamais Claude.
 * → { regles, rejets: [texte lisible] }
 */
export function validerRegles(reponse, { collabs, mois = null }) {
  const ids = new Set(collabs.map(c => c.id));
  const regles = [], rejets = [];
  if (!reponse || typeof reponse !== 'object' || !Array.isArray(reponse.regles)) return { regles, rejets: ['Réponse illisible : rien n’a été appliqué'] };
  for (const brut of reponse.regles) {
    const r = brut && typeof brut === 'object' ? brut : {};
    const raison = verifier(r, ids);
    if (raison) { rejets.push(raison); continue; }
    // On ne garde que les champs connus, sous une forme propre.
    const propre = { type: r.type };
    if (r.collab) propre.collab = r.collab;
    if (r.activite) propre.activite = r.activite;
    if (r.joursSemaine?.length) propre.joursSemaine = [...new Set(r.joursSemaine)].sort();
    if (r.du) propre.du = r.du;
    if (r.au) propre.au = r.au;
    if (r.apres) propre.apres = r.apres;
    if (r.avant) propre.avant = r.avant;
    if (!propre.du && !propre.au && r.portee !== 'toujours' && mois) propre.mois = mois;
    regles.push(propre);
  }
  for (const n of Array.isArray(reponse.nonCompris) ? reponse.nonCompris : []) if (typeof n === 'string' && n.trim()) rejets.push(`Non appliqué : « ${n.trim()} »`);
  return { regles, rejets };
}

function verifier(r, ids) {
  if (!TYPES.includes(r.type)) return `Règle inconnue ignorée${r.type ? ` (${String(r.type).slice(0, 30)})` : ''}`;
  if (r.collab != null && !ids.has(r.collab)) return 'Collaborateur introuvable : règle ignorée';
  if (r.activite != null && !ACTIVITES[r.activite]) return 'Type de moment inconnu : règle ignorée';
  if (r.joursSemaine != null && (!Array.isArray(r.joursSemaine) || !r.joursSemaine.every(j => Number.isInteger(j) && j >= 0 && j <= 4))) return 'Jours de la semaine invalides (lundi à vendredi seulement) : règle ignorée';
  for (const k of ['du', 'au']) if (r[k] != null && (!DATE.test(r[k]) || Number.isNaN(Date.parse(r[k])))) return 'Date invalide : règle ignorée';
  if (r.du && r.au && r.au < r.du) return 'Période à l’envers : règle ignorée';
  for (const k of ['apres', 'avant']) if (r[k] != null && !HEURE.test(r[k])) return 'Heure invalide : règle ignorée';
  if (r.apres && r.avant && r.avant <= r.apres) return 'Plage horaire vide : règle ignorée';
  if (r.type === 'exclure' && !r.collab) return 'Exclure qui ? Règle ignorée';
  if ((r.type === 'interdire' || r.type === 'preferer') && !r.joursSemaine?.length && !r.du && !r.au) return 'Jours non précisés : règle ignorée';
  if (r.type === 'horaire' && !r.apres && !r.avant) return 'Heures non précisées : règle ignorée';
  return '';
}

// Période de validité affichée à côté de la consigne.
export function portee(r) {
  if (r.mois) return fmtMois(`${r.mois}-01`);
  if (r.au) return `jusqu’au ${fmtCourt(r.au)}`;
  return 'toujours';
}

/**
 * Tri des consignes à une date donnée :
 *  - retirees : consignes datées dont la dernière date est passée (supprimées sans question) ;
 *  - aReconduire : consignes d'un mois terminé (le manager choisit : nouveau mois, toujours, ou non) ;
 *  - actives : le reste.
 */
export function trierRegles(regles, today) {
  const moisCourant = today.slice(0, 7);
  const out = { actives: [], retirees: [], aReconduire: [] };
  for (const r of regles ?? []) {
    if (r.au && r.au < today) out.retirees.push(r);
    else if (r.mois && r.mois < moisCourant) out.aReconduire.push(r);
    else out.actives.push(r);
  }
  return out;
}

// Copie d'une consigne pour un autre mois (mois = 'AAAA-MM') ou pour toujours (mois = null).
export function reconduire(r, mois) {
  const { mois: _ancien, ...reste } = r;
  return mois ? { ...reste, mois } : reste;
}

const liste = (mots, et = 'ou') => (mots.length <= 1 ? mots.join('') : `${mots.slice(0, -1).join(', ')} ${et} ${mots.at(-1)}`);

// Phrase affichée au manager : construite ici à partir de la règle vérifiée, pas recopiée de Claude.
export function decrireRegle(r, nomCollab) {
  const qui = r.collab ? `${nomCollab(r.collab)} : ` : '';
  const act = r.activite ? ACTIVITES[r.activite] : null;
  const jours = r.joursSemaine?.length ? liste(r.joursSemaine.map(j => `le ${JOURS[j]}`)) : '';
  const periode = r.du && r.au ? (r.du === r.au ? `le ${fmtCourt(r.du)}` : `du ${fmtCourt(r.du)} au ${fmtCourt(r.au)}`) : r.du ? `à partir du ${fmtCourt(r.du)}` : r.au ? `jusqu’au ${fmtCourt(r.au)}` : '';
  const quand = [jours, periode].filter(Boolean).join(' ');
  if (r.type === 'exclure') return `${qui}pas de moment à planifier`;
  if (r.type === 'interdire') {
    const sujet = act ? `Pas de ${act[0]}` : 'Aucun moment';
    return qui ? `${qui}${sujet.charAt(0).toLowerCase()}${sujet.slice(1)} ${quand}` : `${sujet} ${quand}`;
  }
  if (r.type === 'preferer') return `${qui || (act ? `${act[1].charAt(0).toUpperCase()}${act[1].slice(1)} : ` : 'Tous : ')}${qui && act ? `${act[1]} ` : ''}de préférence ${quand}`;
  const plage = r.apres && r.avant ? `entre ${fmtHeure(r.apres)} et ${fmtHeure(r.avant)}` : r.apres ? `à partir de ${fmtHeure(r.apres)}` : `terminés avant ${fmtHeure(r.avant)}`;
  const sujet = act ? act[1] : 'moments';
  return qui ? `${qui}${sujet} ${plage}` : `${sujet.charAt(0).toUpperCase()}${sujet.slice(1)} ${plage}`;
}

// Demande envoyée à Claude : sans mémoire, donc tout le contexte est dans le texte.
export function construirePrompt(texte, { today, mois, collabs }) {
  const equipe = collabs.map(c => `  ${JSON.stringify(c.id)} : ${c.prenom} ${c.nom ?? ''}`.trimEnd()).join('\n');
  return `Tu traduis les consignes d'un directeur d'agence en règles de planification, au format JSON strict.
Tu ne places aucun rendez-vous : un moteur applique les règles. N'invente rien : ce que tu ne sais pas traduire avec certitude va dans "nonCompris".

Aujourd'hui : ${today}. Mois planifié : ${mois}.
Moments planifiés : "de" = double écoute, "em" = entretien mensuel.
Jours de la semaine : 0 = lundi, 1 = mardi, 2 = mercredi, 3 = jeudi, 4 = vendredi (pas de week-end).
Collaborateurs (identifiant : nom) :
${equipe || '  (aucun)'}

Types de règles (champs facultatifs : collab = identifiant ci-dessus, activite = "de" ou "em" ; absent = tous) :
- {"type":"interdire", "collab"?, "activite"?, "joursSemaine"?: [n], "du"?: "AAAA-MM-JJ", "au"?: "AAAA-MM-JJ"} : jamais ces jours-là.
- {"type":"preferer", "collab"?, "activite"?, "joursSemaine"?: [n], "du"?, "au"?} : ces jours-là en priorité.
- {"type":"horaire", "collab"?, "activite"?, "apres"?: "HH:MM", "avant"?: "HH:MM"} : le moment commence au plus tôt à "apres" et finit au plus tard à "avant".
- {"type":"exclure", "collab"} : ne rien planifier pour ce collaborateur.
Repères : « le matin » = avant 12:00 ; « l'après-midi » = après 13:30 ; « fin de semaine » = jeudi et vendredi ; « début de semaine » = lundi et mardi ; « la semaine du 21 » = du lundi au vendredi de cette semaine, dans le mois planifié ou le suivant.
Portée : ajoute "portee": "toujours" seulement si le directeur dit que la consigne est durable (« toujours », « désormais », « chaque mois », « dorénavant ») ; sinon n'écris pas "portee" : la consigne vaudra pour le mois planifié.
Un prénom ambigu (deux collaborateurs possibles) ou absent de la liste va dans "nonCompris".

Réponds uniquement avec ce JSON : {"regles": [...], "nonCompris": ["morceau de consigne non traduit", ...]}

Consignes du directeur :
"""
${texte}
"""`;
}
