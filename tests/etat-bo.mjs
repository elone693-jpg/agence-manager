// Aide de test : un état au format de l'ancien outil « Rotation back office » (comme ses propres tests),
// transformé en arguments du nouveau moteur. Pas un fichier de test (pas de suffixe .test.mjs).
import { calculerRotation, ferieBO } from '../js/core/rotation.js';
import { recurrenceValide } from '../js/core/backoffice.js';

// Équipe par défaut de l'ancien outil : c1 à c4 actifs, c5 inactif ; début de rotation le 21 septembre 2026.
export function etatInitial() {
  const c = (i, actif = true) => ({ nom: `Collaborateur ${i}`, couleur: i, actif, debut: '', fin: '', ordre: i });
  return {
    equipe: { c1: c(1), c2: c(2), c3: c(3), c4: c(4), c5: c(5, false) },
    absences: {}, affectations: {}, ordres: {}, calendrier: {},
    reglages: { debut: '2026-09-21', feries: true, parJour: 1 },
  };
}
export const equipeDe = state => Object.entries(state.equipe).map(([id, v]) => ({ id, ...v })).sort((a, b) => a.ordre - b.ordre);
// Même règle que l'ancien absenceOf.
export const absenceDeEtat = state => (id, d, creneau) => {
  for (const a of Object.values(state.absences)) {
    if (a.collab !== id || d < a.du || (a.au && d > a.au)) continue;
    if (a.rec && !recurrenceValide(a.rec, a.du, d)) continue;
    if (a.portion === 'journee' || !a.portion || a.portion === creneau) return a;
  }
  return null;
};
export const calculerEtat = (state, from, to) => calculerRotation({
  from, to, equipe: equipeDe(state), absenceDe: absenceDeEtat(state),
  ferie: d => ferieBO(d, { feries: state.reglages.feries !== false, exceptions: state.calendrier }),
  affectations: state.affectations, ordres: state.ordres, reglages: state.reglages,
});
