// Objectifs du mois par catégorie : réalisé, objectif, avancement « à date », franchissements. Sans DOM.

// Une ligne par catégorie dotée d'un objectif mensuel ; « fait » = occurrences terminées dans le mois.
export function etatObjectifs(categories, instsMois) {
  return (categories ?? []).filter(c => c.objectifMois > 0).map(c => ({
    id: c.id, nom: c.nom, couleur: c.couleur, obj: c.objectifMois,
    // Une tâche sur plusieurs jours compte une fois (son premier jour).
    fait: instsMois.filter(i => i.tache?.cat === c.id && i.statut === 'fait' && (!i.jour || i.jour === 1)).length,
  }));
}

// Part des jours ouvrés du mois écoulée à la date donnée (journée comprise), de 0 à 1 ; null hors du mois.
export function avancementMois(jours, date, estOuvre) {
  if (!jours.length || date < jours[0] || date > jours.at(-1)) return null;
  const ouvres = jours.filter(estOuvre);
  if (!ouvres.length) return null;
  return ouvres.filter(x => x <= date).length / ouvres.length;
}

export const atteint = (fait, obj) => obj > 0 && fait >= obj;

// Catégories dont l'objectif vient d'être atteint par une hausse du réalisé (jamais par une baisse de l'objectif).
export function franchis(avant, apres) {
  if (!avant) return [];
  const out = [];
  for (const [id, v] of apres) {
    const o = avant.get(id);
    if (o && v.fait > o.fait && atteint(v.fait, v.obj) && !atteint(o.fait, o.obj)) out.push(id);
  }
  return out;
}
