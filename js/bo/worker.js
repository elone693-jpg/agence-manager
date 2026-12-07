// Worker isolé : exécute le moteur du back office à l'écart de la page d'AgenceManager.
import { executerMoteur } from './moteur.js';

self.onmessage = ({ data: { html, payload, today, from, to } }) => {
  try {
    self.postMessage({ ok: true, jours: executerMoteur(html, payload, { today, from, to }) });
  } catch (e) {
    self.postMessage({ ok: false, erreur: e.message || String(e) });
  }
};
