// Le texte produit par l'app Android (android/format, fichier attendu partagé avec son test Kotlin)
// est lu par AgenceManager exactement comme celui du Raccourci iPhone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lireImport, estImportAgenda } from '../js/core/agendaIphone.js';

const texte = readFileSync(new URL('../android/format/src/test/resources/exemple-attendu.txt', import.meta.url), 'utf8');

test('import Android : rendez-vous horaires, journée entière et changement d’heure', () => {
  assert.ok(estImportAgenda('Agenda', texte));
  const { rdv, ignores } = lireImport(texte, 'Europe/Paris');
  assert.deepEqual(ignores, []);
  const vu = rdv.map(r => [r.date, r.debut, r.fin, r.journee, r.jusqu ?? null, r.calendrier, r.titre]);
  assert.deepEqual(vu, [
    ['2027-01-12', '09:00', '10:30', false, null, 'Calendrier (Outlook)', 'Comité de direction | budget 2027'],
    ['2027-01-14', '', '', true, '2027-01-15', 'Calendrier (Outlook)', 'Séminaire régional'],
    ['2027-03-28', '14:00', '15:00', false, null, 'Personnel', 'Rendez-vous banque après le changement d\'heure'],
  ]);
});
