// Données de l'ancien outil « Rotation back office » → format d'AgenceManager (fusion des deux outils).
// Pur : ne lit ni n'écrit le store. La déduplication avec les absences déjà saisies dans AgenceManager
// se fait à la migration (étape 3), pas ici.

import { TYPES_BO, donneesBO } from './backoffice.js';

const ORIGINE = 'bo-migration';
const JOURS_OUVRES = [0, 1, 2, 3, 4];

/**
 * @param payload  { app: 'rotation-back-office', data: { equipe, taches, absences, affectations, ordres, reglages, journal } }
 * @param correspondance { idBackOffice: idAgenceManager }
 * @param collabsAM fiches AgenceManager existantes
 */
export function convertirBO(payload, { correspondance = {}, collabsAM = [] } = {}) {
  const data = donneesBO(payload);
  const parId = Object.fromEntries(collabsAM.map(c => [c.id, c]));
  const vers = boId => correspondance[boId] ?? `bo-${boId}`;
  const rapport = { sansCorrespondance: [], crees: [] };

  // Ordre de file de l'ancien outil : ordre (99 si absent), puis nom. Rangs 1..n pour supprimer toute égalité.
  const membres = Object.entries(data.equipe ?? {}).filter(([, v]) => v && !v._del)
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99) || String(a.nom ?? '').localeCompare(String(b.nom ?? '')));

  const collabs = membres.map((m, i) => {
    const id = vers(m.id);
    // L'inactivité dans le back office passe dans bo.rotation : une fiche AgenceManager reliée reste active à l'agence.
    const bo = { rotation: m.actif !== false, ordre: i + 1, eviter: m.eviter ?? [], debut: m.debut ?? '', fin: m.fin ?? '', couleur: m.couleur ?? null };
    if (m.doublure?.tuteur) bo.doublure = { tuteur: vers(m.doublure.tuteur), jusqu: m.doublure.jusqu ?? '' };
    if (parId[id]) return { ...parId[id], bo };
    rapport.crees.push(id);
    if (!(m.id in correspondance)) rapport.sansCorrespondance.push(m.id);
    return { id, prenom: m.nom ?? '', nom: '', actif: m.actif !== false, origine: ORIGINE, bo };
  });

  const absences = Object.entries(data.absences ?? {}).filter(([, a]) => a?.collab && a.du && !a._del).map(([id, a]) => {
    const portion = a.portion || 'journee';
    const out = { id: `bo-${id}`, collab: vers(a.collab), du: a.du, au: a.au ?? '', type: TYPES_BO[a.type] ?? 'autre',
      portionDebut: portion, portionFin: portion, statut: 'validee' };
    if (a.note) out.note = a.note;
    if (a.rec) out.rec = a.rec;
    // Dans l'ancien outil, une demi-journée sur plusieurs jours vaut pour chaque jour : on la répète chaque jour ouvré.
    else if (portion !== 'journee' && a.au !== a.du) out.rec = { freq: 'hebdo', jours: JOURS_OUVRES, tous: 1 };
    // Sans date de fin et sans répétition : absence sans fin.
    else if (!a.au) out.sansFin = true;
    out.origine = ORIGINE;
    return out;
  });

  const traduire = ids => (ids ?? []).map(vers);
  const boAffectations = {};
  for (const [lundi, v] of Object.entries(data.affectations ?? {})) {
    if (!v || v._del) continue;
    const cells = {};
    for (const [d, c] of Object.entries(v.cells ?? {})) cells[d] = Array.isArray(c) ? traduire(c) : { ...c, ids: traduire(c.ids) };
    boAffectations[lundi] = { cells };
  }
  const boOrdres = {};
  for (const [k, v] of Object.entries(data.ordres ?? {})) if (v && !v._del) boOrdres[k] = { depuis: v.depuis || k, ordre: traduire(v.ordre) };

  const boJournal = {};
  for (const [d, j] of Object.entries(data.journal ?? {})) {
    if (!j || j._del) continue;
    const { _t, ...reste } = j;
    const done = Object.fromEntries(Object.entries(j.done ?? {}).map(([t, x]) => { const { by, ...y } = x ?? {}; return [t, y]; }));
    boJournal[d] = { ...reste, done };
  }

  const boTaches = {};
  for (const [id, t] of Object.entries(data.taches ?? {})) if (t && !t._del) { const { _t, ...reste } = t; boTaches[id] = reste; }

  const g = data.reglages?.general ?? {};
  const reglagesBO = {};
  for (const k of ['debut', 'feries', 'parJour', 'seuil', 'pasDeSuite', 'lundiLundi', 'vendrediLundi', 'bureauxRythme']) if (g[k] !== undefined) reglagesBO[k] = g[k];

  return { collabs, absences, boTaches, boAffectations, boOrdres, boJournal, reglagesBO, rapport };
}
