// Back office fusionné : accès de l'interface au moteur de rotation (js/core/rotation.js) à partir du store.
// Le plan est mis en cache par intervalle et vidé à chaque modification du store.

import { store, moi, reglagesBO } from './ctx.js';
import { entreeRotation, calculerRotation, portionService } from '../core/rotation.js';
import { repriseFaite } from '../core/migrationBO.js';
import { absencesDeTaches } from '../core/groupe.js';

// Écrans visibles seulement une fois les données du back office reprises (étape 3 : migration).
export const boActif = () => !!reglagesBO().migreLe;

let cache = new Map(), entree = null;
store.onChange(() => { cache = new Map(); entree = null; });

export function entreeBO() {
  entree ??= entreeRotation({
    collabs: store.list('equipe'), absences: [...store.list('absences'), ...absencesDeTaches(store.list('taches'))],
    boAffectations: Object.fromEntries(store.list('boAffectations').map(({ id, ...v }) => [id, v])),
    boOrdres: Object.fromEntries(store.list('boOrdres').map(({ id, ...v }) => [id, v])),
    boCalendrier: Object.fromEntries(store.list('boCalendrier').map(({ id, ...v }) => [id, v])),
    reglagesBO: reglagesBO(), moi: moi(), coupure: reglagesBO().coupure ?? '',
  });
  return entree;
}

export function planBO(from, to) {
  const cle = `${from}|${to}`;
  if (!cache.has(cle)) cache.set(cle, calculerRotation({ from, to, ...entreeBO() }));
  return cache.get(cle);
}

export const tachesBO = () => store.list('boTaches').sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99));

export function journalBO(date) {
  const j = store.get('boJournal', date) ?? {};
  return { done: {}, vol: {}, cpt: {}, note: '', ...j };
}

// Toujours le journal complet du jour plus le champ modifié : jamais d'écriture partielle (fusion LWW par date).
export function ecrireJournal(date, champs) {
  const { id: _i, _t, ...j } = journalBO(date);
  store.put('boJournal', { ...j, ...champs, id: date });
}

// Qui est de back office : moteur interne, une fois la reprise faite (reçue par la synchro sur les autres
// appareils). Avant, ou avec les seules données d'exemple : aucun jour de back office.
export const repriseFaiteUI = () => repriseFaite(reglagesBO());
export const boDispo = repriseFaiteUI;
export function serviceJour(id, date) {
  if (!repriseFaiteUI()) return null;
  const an = date.slice(0, 4);
  return portionService(planBO(`${an}-01-01`, `${an}-12-31`)[date], id);
}
