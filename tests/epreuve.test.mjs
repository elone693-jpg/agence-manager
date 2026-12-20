// Défauts trouvés par l'épreuve du 20/12/2026 : synchro, fusion par champ, dates impossibles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, merge, sameData } from '../js/core/store.js';
import { GitHubSync, reconcilier } from '../js/sync/github.js';
import { analyser } from '../js/core/voix.js';

test('synchro : une saisie faite pendant l’envoi n’est pas écrasée, et une nouvelle synchro est demandée', async () => {
  const store = new Store();
  store.put('taches', { titre: 'Existante', date: '2027-01-12', statut: 'afaire' });
  let distant = null;
  const gh = Object.create(GitHubSync.prototype);
  gh.lire = async () => ({ data: distant, sha: distant ? 'x' : null });
  gh.ecrire = async data => { await new Promise(r => setTimeout(r, 200)); distant = structuredClone(data); return 'y'; };
  const envoi = gh.synchroniser(store.data);
  await new Promise(r => setTimeout(r, 50));
  const nouvelle = store.put('taches', { titre: 'Saisie pendant la synchro', date: '2027-01-12', statut: 'afaire' });
  const { data } = await envoi;
  const { donnees, relancer } = reconcilier(data, store.data);
  if (!sameData(donnees, store.data)) store.replace(donnees);
  assert.ok(store.get('taches', nouvelle), 'saisie perdue');
  assert.equal(relancer, true);
  // Rien de nouveau en local : pas de relance.
  assert.equal(reconcilier(data, data).relancer, false);
});

test('fusion : Mac et iPhone modifient deux champs différents de la même tâche, les deux sont gardés', () => {
  let t = 1000; const base = new Store(undefined, () => ++t);
  const id = base.put('taches', { titre: 'Point Marc', date: '2027-01-12', notes: '', statut: 'afaire', occ: {} });
  const mac = new Store(structuredClone(base.data), () => 2000), iphone = new Store(structuredClone(base.data), () => 2001);
  mac.patch('taches', id, { notes: 'Notes prises sur le Mac' });
  iphone.patch('taches', id, { statut: 'fait' });
  const m = new Store(merge(mac.data, iphone.data));
  assert.equal(m.get('taches', id).notes, 'Notes prises sur le Mac');
  assert.equal(m.get('taches', id).statut, 'fait');
  assert.ok(sameData(merge(mac.data, iphone.data), merge(iphone.data, mac.data)), 'fusion non symétrique');
  // Même champ modifié des deux côtés : le plus récent gagne.
  mac.patch('taches', id, { notes: 'A' }); iphone.clock = () => 3000; iphone.patch('taches', id, { notes: 'B' });
  assert.equal(new Store(merge(mac.data, iphone.data)).get('taches', id).notes, 'B');
  // Absences et équipe aussi.
  const a = base.put('absences', { collab: 'marc', du: '2027-01-12', au: '2027-01-12', note: '', statut: 'demandee' });
  const m2 = new Store(structuredClone(base.data), () => 4000), i2 = new Store(structuredClone(base.data), () => 4001);
  m2.patch('absences', a, { note: 'RDV médical' }); i2.patch('absences', a, { statut: 'validee' });
  const fa = new Store(merge(m2.data, i2.data)).get('absences', a);
  assert.deepEqual([fa.note, fa.statut], ['RDV médical', 'validee']);
  // Suppression plus récente qu'une modification : la tâche reste supprimée.
  const s1 = new Store(structuredClone(base.data), () => 5000), s2 = new Store(structuredClone(base.data), () => 5001);
  s1.patch('taches', id, { notes: 'x' }); s2.remove('taches', id);
  assert.equal(new Store(merge(s1.data, s2.data)).get('taches', id), null);
});

test('fusion : données synchronisées avant la fusion par champ (sans _tf), l’élément le plus récent gagne comme avant', () => {
  const vieux = { taches: { t: { titre: 'Ancien', notes: 'a', _t: 100 } } }, recent = { taches: { t: { titre: 'Récent', notes: 'b', _t: 200 } } };
  const m = merge(vieux, recent).taches.t;
  assert.deepEqual([m.titre, m.notes], ['Récent', 'b']);
});

test('saisie rapide : une date impossible n’est jamais enregistrée, la saisie part en « À valider »', () => {
  const ctx = { today: '2026-12-20', equipe: [{ id: 'lea', prenom: 'Léa', nom: 'B', actif: true }], categories: [{ id: 'admin', nom: 'Admin' }], categorieDefaut: 'admin' };
  for (const p of ['point le 31 février à 10h', 'appeler Léa le 29/02', 'réunion le 31/04']) {
    const r = analyser(p, ctx);
    assert.equal(r.ok, false, p);
    assert.ok(!r.date, `${p} → ${r.date}`);
    assert.ok(r.raisons.some(x => /impossible/.test(x)), `${p} : ${r.raisons}`);
  }
  // Une vraie date reste comprise.
  assert.equal(analyser('point le 28 février à 10h', ctx).date, '2027-02-28');
  assert.equal(analyser('point le 29/02/2028', ctx).date, '2028-02-29');
});

test('fusion : une tâche modifiée par un appareil resté en 1.20.0 (qui recopie _tf tel quel) garde sa modification', () => {
  const mac = new Store(undefined, () => 1000);
  const id = mac.put('taches', { titre: 'Point', date: '2027-01-12', statut: 'fait', notes: '' });
  // L'ancienne version écrit { ...get(), champ modifié, _t: maintenant } en gardant l'ancien _tf.
  const ancien = structuredClone(mac.data);
  const { id: _i, ...el } = mac.get('taches', id);
  ancien.taches[id] = { ...el, statut: 'afaire', _t: 2000 }; // « afaire » trie avant « fait » : pas de chance au départage
  assert.equal(new Store(merge(mac.data, ancien)).get('taches', id).statut, 'afaire');
  assert.equal(new Store(merge(ancien, mac.data)).get('taches', id).statut, 'afaire');
});
