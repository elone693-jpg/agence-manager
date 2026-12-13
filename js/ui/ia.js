// Claude dans l'app Mac : consignes de planification en français → règles du planificateur.
// Passe par la capacité « sample » de l'artefact (compte Claude de l'utilisateur, sans clé API).
// Sur le site web et l'iPhone, claude.use n'existe pas : ia.etat reste 'absent' et le bouton est grisé.

import { construirePrompt, validerRegles } from '../core/consignes.js';

export const ia = {
  etat: 'attente', // attente | pret | absent
  sample: null,
  listeners: new Set(),
  onChange(fn) { this.listeners.add(fn); },
  set(etat) { this.etat = etat; for (const fn of this.listeners) fn(); },
};

export function initIA() {
  if (typeof window === 'undefined' || typeof window.claude?.use !== 'function') { ia.set('absent'); return; }
  // La réponse peut tarder (jusqu'à une minute) si aucun hôte ne répond : la page reste utilisable en attendant.
  window.claude.use('sample').then(s => { ia.sample = s; ia.set(s ? 'pret' : 'absent'); }).catch(() => ia.set('absent'));
}

/**
 * Envoie les consignes à Claude et renvoie les règles vérifiées.
 * → { regles, rejets } ; lève une Error au message lisible si Claude ne répond pas.
 */
export async function interpreterConsignes(texte, contexte) {
  if (!ia.sample) throw new Error('Claude n’est disponible que dans l’app Mac AgenceManager.');
  const prompt = construirePrompt(texte, contexte);
  let reponse;
  try {
    reponse = typeof ia.sample.json === 'function'
      ? await ia.sample.json(prompt, { modelTier: 'default' })
      : JSON.parse((await ia.sample(prompt, { modelTier: 'default' })).text.replace(/^```(json)?|```$/gm, ''));
  } catch (e) {
    if (e?.code === 'not_granted') throw new Error('Accès à Claude refusé : autorisez-le quand l’app le demande, puis réessayez.');
    if (e?.code === 'rate_limited') throw new Error('Claude est très sollicité : réessayez dans une minute.');
    if (e instanceof SyntaxError) throw new Error('Réponse de Claude illisible : rien n’a été appliqué. Reformulez et réessayez.');
    throw new Error(`Claude n’a pas pu répondre${e?.message ? ` (${String(e.message).slice(0, 100)})` : ''}.`);
  }
  return validerRegles(reponse, contexte);
}
