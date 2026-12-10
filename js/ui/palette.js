// Couleurs de la charte (docs/charte-design.md), appliquées à l'affichage seulement :
// les couleurs enregistrées dans les données ne sont jamais réécrites.

// Couleurs des séries (catégories du planning, objectifs, graphiques).
export const SERIES = ['#009CAC', '#2B5C8A', '#4DAF7C', '#F29A38', '#8C6BB1', '#5F7781'];
// Fonds d'avatar sous texte blanc : variantes foncées des séries (contraste ≥ 4,5:1).
export const AVATARS = ['#00808C', '#2B5C8A', '#2E7D55', '#A2560F', '#6E4F96', '#4F6670'];

// Anciennes couleurs par défaut des catégories → palette des séries.
const CATEGORIES = {
  '#8b7cf6': SERIES[0], // Double écoute / Coaching
  '#2fb38a': SERIES[1], // Entretiens collaborateurs
  '#e3a33b': SERIES[3], // Admin & conformité
  '#e26d8c': SERIES[4], // Révision technique
  '#4a9fe8': SERIES[2], // Réunions
  '#6b8e23': SERIES[5], // Nouvelle catégorie
  '#8a8f98': '#7C949A', // Catégorie inconnue
};
// Anciennes couleurs proposées pour les collaborateurs → avatars de la charte.
const COLLABS = ['#4d57d1', '#2fb38a', '#e3a33b', '#e26d8c', '#8b7cf6', '#4a9fe8', '#d9603b', '#3aa6a0', '#9a6dd7', '#6b8e23'];

const norm = c => String(c ?? '').trim().toLowerCase();
export const teinteCategorie = c => CATEGORIES[norm(c)] ?? c;
export function teinteCollab(c) {
  const i = COLLABS.indexOf(norm(c));
  return i === -1 ? c : AVATARS[i % AVATARS.length];
}
