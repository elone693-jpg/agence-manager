// Tâches groupées (ex. une formation pour plusieurs collaborateurs sur la même plage).
// Une tâche « retireBO » rend ses participants absents (type Formation) le temps de la plage : ces absences
// sont calculées à la lecture, jamais stockées, et suivent donc la tâche (déplacement, suppression, synchro).
import { toMin } from './dates.js';

const MIDI = '13:00';

export function portionDePlage(debut, fin) {
  if (!debut || !fin) return 'journee';
  if (fin <= MIDI) return 'matin';
  if (debut >= MIDI) return 'apresmidi';
  return 'journee';
}

export function absencesDeTaches(taches) {
  const out = [];
  for (const t of taches) {
    if (!t.retireBO || t.rec || !t.date || t.statut === 'annule' || !t.collabs?.length) continue;
    const portion = portionDePlage(t.debut, t.fin);
    const duree = t.debut && t.fin ? Math.round(((toMin(t.fin) - toMin(t.debut)) / 60) * 4) / 4 : 0;
    for (const collab of t.collabs) {
      out.push({ id: `tache:${t.id}:${collab}`, collab, du: t.date, au: t.date, portionDebut: portion, portionFin: portion,
        type: 'formation', statut: 'validee', source: 'tache', tache: t.id, note: t.titre ?? '', ...(duree > 0 ? { heures: duree } : {}) });
    }
  }
  return out;
}

// Fait pour ce collaborateur : la case personnelle si le suivi par personne est utilisé, sinon le statut de la tâche.
export const faitPour = (tache, collabId) => (Array.isArray(tache.faitPar) && (tache.faitPar.length || tache.statut !== 'fait')
  ? tache.faitPar.includes(collabId)
  : tache.statut === 'fait');

// Statut d'une tâche groupée à l'enregistrement de la fiche.
export function statutGroupe({ statut, ancien, faitPar, collabs }) {
  let coches = (faitPar ?? []).filter(c => collabs.includes(c));
  if (statut === 'fait' && ancien !== 'fait' && coches.length < collabs.length) coches = [...collabs];
  if (collabs.length && coches.length === collabs.length) return { statut: 'fait', faitPar: coches };
  if (statut === 'fait') return { statut: 'encours', faitPar: coches };
  return { statut, faitPar: coches };
}
