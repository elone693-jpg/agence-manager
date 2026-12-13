import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, merge, emptyData } from '../js/core/store.js';

// Deux appareils partent des mêmes réglages synchronisés, puis chacun modifie autre chose.
function deuxAppareils() {
  const base = new Store(emptyData(0), () => 1000);
  base.put('reglages', { ...base.reglages(), id: 'general', territoire: 'guadeloupe' });
  const copie = () => JSON.parse(JSON.stringify(base.data));
  let tMac = 2000, tIphone = 3000;
  return { mac: new Store(copie(), () => tMac++), iphone: new Store(copie(), () => tIphone++) };
}
const planif = s => s.reglages().planif;
const majPlanif = (s, champs) => s.put('reglages', { ...s.reglages(), id: 'general', planif: { ...planif(s), ...champs } });

test('réglages : deux champs différents modifiés sur deux appareils, aucun n’est perdu', () => {
  const { mac, iphone } = deuxAppareils();
  majPlanif(mac, { heureEM: '15:00' });                    // Mac, à 2000
  majPlanif(iphone, { regles: [{ type: 'exclure', collab: 'c1' }] }); // iPhone, plus tard, à 3000
  for (const f of [merge(mac.data, iphone.data), merge(iphone.data, mac.data)]) {
    const r = new Store(f).reglages();
    assert.equal(r.planif.heureEM, '15:00', 'l’heure du Mac est gardée');
    assert.deepEqual(r.planif.regles, [{ type: 'exclure', collab: 'c1' }], 'la consigne de l’iPhone est gardée');
    assert.equal(r.territoire, 'guadeloupe');
  }
});

test('réglages : champs de premier niveau différents (seuil sur le Mac, territoire sur l’iPhone)', () => {
  const { mac, iphone } = deuxAppareils();
  mac.put('reglages', { ...mac.reglages(), id: 'general', seuilPresents: 2 });
  iphone.put('reglages', { ...iphone.reglages(), id: 'general', territoire: 'martinique' });
  const r = new Store(merge(mac.data, iphone.data)).reglages();
  assert.equal(r.seuilPresents, 2);
  assert.equal(r.territoire, 'martinique');
});

test('réglages : même champ modifié des deux côtés, le plus récent gagne', () => {
  const { mac, iphone } = deuxAppareils();
  majPlanif(mac, { heureEM: '15:00' });
  majPlanif(iphone, { heureEM: '16:00' });
  assert.equal(new Store(merge(mac.data, iphone.data)).reglages().planif.heureEM, '16:00');
  assert.equal(new Store(merge(iphone.data, mac.data)).reglages().planif.heureEM, '16:00');
});

test('réglages : un champ retiré sur un appareil ne revient pas de l’autre', () => {
  const { mac, iphone } = deuxAppareils();
  const { calendrier: _c, ...sansCal } = { ...mac.reglages(), calendrier: { url: 'x' } };
  mac.put('reglages', { ...mac.reglages(), id: 'general', calendrier: { url: 'x' } });
  const apres = new Store(merge(iphone.data, mac.data), () => 9000);
  assert.equal(apres.reglages().calendrier.url, 'x');
  apres.put('reglages', { ...sansCal, id: 'general' });
  const r = new Store(merge(mac.data, apres.data)).reglages();
  assert.equal(r.calendrier, undefined);
});

test('réglages : un ancien enregistrement (sans dates par champ) se fusionne sans perte', () => {
  const { mac } = deuxAppareils();
  const ancien = { reglages: { general: { ...emptyData(0).reglages.general, seuilPresents: 7, _t: 1500 } } };
  majPlanif(mac, { heureEM: '15:00' });
  const r = new Store(merge(ancien, mac.data)).reglages();
  assert.equal(r.planif.heureEM, '15:00');
  assert.equal(r.seuilPresents, 7, 'champ de l’ancien enregistrement, plus récent que celui du Mac (0)');
});

test('réglages : fusionner deux fois donne le même résultat (pas d’aller-retour sans fin)', () => {
  const { mac, iphone } = deuxAppareils();
  majPlanif(mac, { heureEM: '15:00' });
  majPlanif(iphone, { maxParJour: 2 });
  const f1 = merge(mac.data, iphone.data);
  assert.deepEqual(merge(f1, iphone.data).reglages, f1.reglages);
  assert.deepEqual(merge(iphone.data, f1).reglages, f1.reglages);
});
