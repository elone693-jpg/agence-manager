# Fusion back office, étape 3 : reprise des données. Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Réglages → Back office → « Reprendre les données du back office » : aperçu (équipe, doublons, chevauchements), contrôle de conformité ancien moteur contre nouveau, application en une fois, annulation tant que rien n'a été modifié.

**Architecture:** Le calcul est pur dans `js/core/migrationBO.js` (plan de reprise, dédoublonnage, comparaison, écriture et annulation sur un `Store` passé en paramètre, donc testable dans Node). L'interface (`js/ui/migrationBO.js`) lit la dernière copie du back office déjà en cache (`bo.cache`, `am:bo-moteur`), lance l'ancien moteur dans le Worker existant sur toute la période, et affiche le résultat. Aucune lecture réseau nouvelle : « Relire maintenant » lance la synchro existante.

**Tech Stack:** JavaScript vanilla (modules ES), `node --test`, Playwright (`tests-e2e/parcours.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md` (sections « Migration », « Règle de non-modification du passé », « Absences »).

## Global Constraints

- JavaScript vanilla, modules ES, sans dépendance ni build. Cœur pur dans `js/core/`, interface dans `js/ui/`.
- Store `{col:{id:{..., _t, _del}}}`, fusion LWW par élément ; `reglages` fusionné champ par champ.
- `sw.js` : `VERSION` passe à `am-1.15.0`, chaque nouveau fichier dans `FICHIERS` (contrôlé par `scripts/verifier-cache.mjs`).
- Parcours Playwright étendu pour chaque nouvel écran, Mac et iPhone.
- Données du back office lues avec la clé de l'utilisateur dans l'app, jamais par le développeur. Le dépôt du back office n'est jamais modifié.
- Chaque élément créé porte `origine: 'bo-migration'` ; les fiches existantes complétées sont listées dans `reglages.backoffice.migration.fiches`.
- Un écart sur un jour passé bloque « Appliquer » ; les écarts futurs demandent la case « J'ai vu ces écarts ».
- Décision du manager du 13 déc. : seule une absence validée compte pour la rotation (remplace « les demandées comptent » de la spec).

## Décisions de ce plan (écarts à la spec, à valider)

1. **Le passé ne connaît que les absences du back office.** Pour un jour antérieur à la reprise (`reglages.backoffice.coupure`, date de l'application), la rotation ne compte que les absences d'origine `bo-migration`. Sans cette règle, une absence saisie seulement dans AgenceManager (par exemple une demi-journée de formation en octobre) changerait la personne de back office d'un jour passé, et « Appliquer » resterait grisé sans moyen de corriger autrement qu'en supprimant une absence réelle.
2. **Un doublon est importé puis masqué, pas ignoré.** L'absence du back office couverte par celle d'AgenceManager est enregistrée avec `doublon: '<id AgenceManager>'`. Elle n'apparaît nulle part (`absences()` la filtre) et ne compte pas pour la rotation à partir de la reprise, mais elle compte pour les jours passés (règle 1). Si elle était ignorée, les jours passés perdraient cette absence.
3. **« Qui compte » pour un doublon = validée** (décision du manager du 13 déc.) : une absence AgenceManager seulement demandée ne couvre pas celle du back office.
4. Après la reprise, les absences lues en direct dans l'ancien outil (`absencesBO()`) ne sont plus ajoutées : sinon chaque absence serait comptée deux fois dans Planifier et Équipe. Le reste du lien externe (service dans Planifier) reste jusqu'à l'étape 4.

## Review Focus

1. Le même collaborateur AgenceManager choisi pour deux membres du back office : « Appliquer » grisé, message nommant les deux.
2. Moteur de l'ancien outil absent du cache (première lecture hors ligne) ou en erreur : pas de contrôle, donc « Appliquer » grisé avec la raison.
3. Double clic sur « Appliquer » ou reprise déjà faite : la seconde écriture est refusée, rien n'est dupliqué.
4. Annuler après avoir modifié une absence reprise ou coché une tâche du jour : refusé (la modification serait perdue), avec la phrase qui l'explique.
5. Absence sans fin du back office couverte par une absence sans fin d'AgenceManager : doublon. Couverte sur une partie seulement : importée et listée en chevauchement.

---

### Task 1: Règles de la rotation après reprise, écriture groupée

**Files:**
- Modify: `js/core/store.js`, `js/core/rotation.js`, `js/ui/ctx.js`, `js/ui/bo.js`
- Test: `tests/core.test.mjs`, `tests/conversionBO.test.mjs`

**Interfaces:**
- Produces: `store.lot(fn)` : exécute `fn()` sans émettre, puis émet une seule fois (même si `fn` lève, l'émission a lieu et l'erreur remonte). `entreeRotation({..., coupure = ''})`. `absences()` de ctx sans les `doublon`. `absencesBO()` renvoie `[]` si `reglagesBO().migreLe`.

- [ ] **Step 1: Tests**

```js
test('store.lot : une seule émission pour plusieurs écritures', () => {
  const s = new Store(); let n = 0; s.onChange(() => n++);
  s.lot(() => { s.put('absences', { id: 'a', du: '2026-12-01' }); s.put('absences', { id: 'b', du: '2026-12-02' }); });
  assert.equal(n, 1); assert.equal(s.list('absences').length, 2);
});
// conversionBO.test.mjs
test('entreeRotation : avant la coupure, seules les absences du back office comptent ; après, les doublons ne comptent plus', () => {
  const collabs = [{ id: 'a', prenom: 'Ana', actif: true, bo: { rotation: true, ordre: 1 } }];
  const absences = [
    { id: 'am1', collab: 'a', du: '2026-10-05', au: '2026-10-05', type: 'formation', statut: 'validee' },
    { id: 'am2', collab: 'a', du: '2026-12-21', au: '2026-12-21', type: 'conges', statut: 'validee' },
    { id: 'bo-x', collab: 'a', du: '2026-10-06', au: '2026-10-06', type: 'conges', statut: 'validee', origine: 'bo-migration' },
    { id: 'bo-y', collab: 'a', du: '2026-12-22', au: '2026-12-22', type: 'conges', statut: 'validee', origine: 'bo-migration', doublon: 'am3' },
  ];
  const e = entreeRotation({ collabs, absences, reglagesBO: {}, coupure: '2026-12-14' });
  assert.equal(e.absenceDe('a', '2026-10-05', 'matin'), null);     // AgenceManager seul, passé
  assert.notEqual(e.absenceDe('a', '2026-10-06', 'matin'), null);  // back office, passé
  assert.notEqual(e.absenceDe('a', '2026-12-21', 'matin'), null);  // AgenceManager, futur
  assert.equal(e.absenceDe('a', '2026-12-22', 'matin'), null);     // doublon masqué, futur
});
```

- [ ] **Step 2:** `npm test` → les deux échouent (`s.lot is not a function`, absence AgenceManager comptée le 5 oct.).
- [ ] **Step 3:** Implémenter. Dans `entreeRotation`, filtrer par date dans `absenceDe` : `d < coupure` → seulement `origine === 'bo-migration'` ; sinon → sans `doublon`. `bo.js` passe `coupure: reglagesBO().coupure ?? ''`. Dans ctx : `absences()` filtre `!a.doublon` ; `absencesBO()` renvoie `[]` si `reglagesBO().migreLe`.
- [ ] **Step 4:** `npm test` → tout passe.
- [ ] **Step 5:** Commit « Rotation : coupure de reprise, doublons masqués, écriture groupée ».

### Task 2: Plan de reprise et contrôle de conformité (cœur pur)

**Files:**
- Create: `js/core/migrationBO.js`
- Test: `tests/migrationBO.test.mjs`

**Interfaces:**
- Consumes: `convertirBO(payload, {correspondance, collabsAM})` (étape 1), `entreeRotation`, `calculerRotation`, `absencesLe`, `typeAbsence`.
- Produces:
  - `planReprise(payload, { correspondance, collabsAM, absencesAM, moi, aujourdhui })` → `{ collabs, absences, boTaches, boAffectations, boOrdres, boJournal, reglagesBO, rapport }`. Les valeurs vides de `correspondance` valent « créer ». `rapport` = `{ crees:[id], associes:[{boId, amId}], conflits:[{amId, boIds}], moi:[boId], doublons:[{bo, am}], chevauchements:[{bo, am}] }`.
  - `couvre(absAM, absBO, horizon)` → booléen : chaque jour et créneau où `absBO` s'applique, jusqu'à `min(fin, du + 730 j)`, est couvert par `absAM` (même personne, type `absent`, statut `validee` ou absent).
  - `entreeDeReprise(plan, { collabsAM, absencesAM, moi, coupure })` → arguments de `calculerRotation` sur les données telles qu'après application.
  - `comparer(ancien, nouveau, { vers, aujourdhui })` → `{ identiques, diffs:[{ date, passe, ancien, nouveau, cause }] }`. `ancien` = sortie de `executerMoteur` (ids du back office), traduite par `vers`. Causes, dans l'ordre : `'Jour férié ou fermé'` (férié différent), `'Absence saisie dans AgenceManager'` (une personne de l'ancien tour est absente dans le nouveau jour), `'Suite d'un écart précédent'` (un écart existe avant), sinon `'Cause inconnue'`.

- [ ] **Step 1: Tests** (scénario `scenario(1)` de `tests/rotation-conformite.test.mjs` déplacé dans `tests/fixtures/scenarioBO.mjs` et importé par les deux fichiers)

```js
test('planReprise : doublon si AgenceManager couvre tout, chevauchement sinon', () => {
  const absencesAM = [
    { id: 'm1', collab: 'bo-car', du: '2026-10-12', au: '2026-10-16', type: 'conges', statut: 'validee' }, // couvre a1
    { id: 'm2', collab: 'bo-bas', du: '2026-12-07', au: '2026-12-08', type: 'formation', statut: 'validee' }, // partiel a7
    { id: 'm3', collab: 'bo-car', du: '2027-02-01', au: '', sansFin: true, type: 'maladie', statut: 'demandee' }, // demandée : ne couvre pas a6
  ];
  const p = planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM, moi: null, aujourdhui: '2026-12-14' });
  assert.equal(p.absences.find(a => a.id === 'bo-a1').doublon, 'm1');
  assert.deepEqual(p.rapport.doublons, [{ bo: 'bo-a1', am: 'm1' }]);
  assert.deepEqual(p.rapport.chevauchements, [{ bo: 'bo-a7', am: 'm2' }]);
  assert.equal(p.absences.find(a => a.id === 'bo-a6').doublon, undefined);
});
test('planReprise : deux membres vers la même fiche = conflit ; fiche du manager signalée', () => {
  const collabsAM = [{ id: 'x', prenom: 'X' }, { id: 'moi', prenom: 'Moi' }];
  const p = planReprise(scenario(1), { correspondance: { lea: 'x', bas: 'x', car: 'moi', dav: '' }, collabsAM, absencesAM: [], moi: 'moi', aujourdhui: '2026-12-14' });
  assert.deepEqual(p.rapport.conflits, [{ amId: 'x', boIds: ['lea', 'bas'] }]);
  assert.deepEqual(p.rapport.moi, ['car']);
  assert.ok(p.rapport.crees.includes('bo-dav'));
});
test('conformité : passé identique malgré une absence AgenceManager passée ; écart futur expliqué', () => {
  const from = '2026-09-21', to = '2027-06-30', aujourdhui = '2026-12-14';
  const absencesAM = [
    { id: 'p1', collab: 'bo-lea', du: '2026-09-21', au: '2026-09-21', type: 'formation', statut: 'validee' },
    { id: 'f1', collab: 'bo-car', du: '2027-01-11', au: '2027-01-15', type: 'conges', statut: 'validee' },
  ];
  const pl = planReprise(scenario(1), { correspondance: {}, collabsAM: [], absencesAM, moi: null, aujourdhui });
  const ancien = executerMoteur(ANCIEN, scenario(1), { today: aujourdhui, from, to });
  const nouveau = calculerRotation({ from, to, ...entreeDeReprise(pl, { collabsAM: [], absencesAM, moi: null, coupure: aujourdhui }) });
  const r = comparer(ancien, nouveau, { vers: id => `bo-${id}`, aujourdhui });
  assert.equal(r.diffs.filter(d => d.passe).length, 0);
  assert.ok(r.diffs.length > 0);
  assert.equal(r.diffs[0].cause, 'Absence saisie dans AgenceManager');
  assert.ok(r.diffs[0].date >= '2027-01-11');
});
test('conformité : sans absence AgenceManager, aucun écart', () => { /* même calcul, absencesAM: [] → r.diffs.length === 0 et r.identiques === Object.keys(ancien).length */ });
test('couvre : sans fin couvert par sans fin', () => { /* absBO sansFin du 2027-02-01 type conges, absAM sansFin du 2027-01-01 validée → true ; absAM au 2027-03-01 → false */ });
```

- [ ] **Step 2:** `npm test` → échec à l'import (`migrationBO.js` introuvable).
- [ ] **Step 3:** Implémenter `js/core/migrationBO.js` avec les signatures ci-dessus. `planReprise` appelle `convertirBO` avec la correspondance nettoyée (valeurs vides retirées), puis marque les doublons et liste les chevauchements (même personne, au moins un jour commun, pas de couverture complète).
- [ ] **Step 4:** `npm test` → tout passe, y compris `rotation-conformite` qui importe maintenant le scénario partagé.
- [ ] **Step 5:** Commit « Reprise du back office : plan, doublons, conformité ».

### Task 3: Appliquer et annuler (cœur pur, sur un Store)

**Files:**
- Modify: `js/core/migrationBO.js`
- Test: `tests/migrationBO.test.mjs`

**Interfaces:**
- Produces:
  - `ecrireReprise(store, plan, { quand, coupure, source })` : dans `store.lot`, écrit fiches (`equipe`), absences, `boTaches`, `boAffectations` (id = lundi), `boOrdres`, `boJournal` (id = date), puis `reglages.backoffice` = `{ ...actuels, ...plan.reglagesBO, migreLe: quand, coupure, source, migration: { t, fiches } }` où `t` = `_t` le plus grand écrit et `fiches` = ids des fiches qui existaient déjà. Lève `Error('Reprise déjà faite')` si `migreLe` est déjà renseigné.
  - `repriseAnnulable(store)` → `{ ok: true } | { ok: false, raison }`. Refus si un élément des collections `bo*` ou un élément `origine: 'bo-migration'` de `equipe`/`absences` a un `_t` > `migration.t` (raison : « Des données du back office ont été modifiées depuis la reprise : l'annulation les perdrait. »).
  - `annulerReprise(store)` : dans `store.lot`, supprime les éléments `origine: 'bo-migration'` de `equipe`, `absences` et des collections `bo*`, retire `bo` des fiches de `migration.fiches`, remet `migreLe`, `coupure`, `source`, `migration` à vide.

- [ ] **Step 1: Tests**

```js
test('ecrireReprise : tout est écrit en une fois et marqué', () => { /* Store avec une fiche 'x' ; plan de planReprise(scenario(1), { correspondance:{lea:'x'}, ... }) ; n émissions === 1 ; store.get('equipe','x').bo.ordre === 1 ; reglages().backoffice.migration.fiches deep-equal ['x'] ; toutes les absences 'bo-*' ont origine 'bo-migration' ; coupure === '2026-12-14' */ });
test('ecrireReprise : une seconde reprise est refusée', () => { /* assert.throws(() => ecrireReprise(...), /déjà faite/) ; nombre d'absences inchangé */ });
test('annulerReprise : retour à l’état d’avant', () => { /* snapshot = listes non supprimées de equipe et absences + reglages().backoffice avant ; après ecrire puis annuler : listes égales (en ignorant _t), store.get('equipe','x').bo === undefined, migreLe vide */ });
test('repriseAnnulable : refusé après une modification', () => { /* après ecrire : ok true ; store.patch('absences','bo-a1',{ note:'x' }) → ok false et raison contient 'modifiées' */ });
```

- [ ] **Step 2:** `npm test` → échec (`ecrireReprise` non exporté).
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test` → tout passe.
- [ ] **Step 5:** Commit « Reprise du back office : application et annulation ».

### Task 4: Écran de reprise, Réglages, mise en ligne

**Files:**
- Create: `js/ui/migrationBO.js`
- Modify: `js/ui/ctx.js` (exporter `moteurAncien(html, payload, { from, to })`, version généralisée de `calculerServices`, minuteur 60 s), `js/ui/views/reglages.js` (`sectionBOFusion`), `js/app.js` (actions), `css/app.css` (si besoin), `sw.js` (`am-1.15.0`, nouveau fichier), `README.md`, spec (décisions 1 à 3 ci-dessus)
- Test: `tests-e2e/parcours.cjs`

**Interfaces:**
- Consumes: Tasks 2 et 3, `bo.cache` (`payload`, `sha`, `lu`), `lire('am:bo-moteur').html`.
- Produces: `ouvrirReprise()` (dialogue `#f-reprise`). Éléments : `.rep-equipe select[data-change="bo-corr"]` (première option « Créer une fiche », valeur vide), `.rep-doublons`, `.rep-chev`, `.rep-conformite` (texte « N jours identiques, M différences »), `.rep-diff` par écart (date, ancien → nouveau, cause, mention « passé » en rouge), case `[name=vu]` « J'ai vu ces écarts » (seulement s'il y a des écarts futurs), bouton `[data-act="bo-reprise-appliquer"]` désactivé si conflit, écart passé, moteur indisponible, ou écarts futurs non vus. Réglages : bouton `[data-act="bo-reprise"]` actif si `bo.cache?.payload` (sinon phrase « Cochez « Lire l'outil back office » et synchronisez d'abord. ») ; après reprise : « Reprise faite le … », bouton `[data-act="bo-reprise-annuler"]` (confirmation) ou la raison du refus.

- [ ] **Step 1: Étapes e2e** (Mac, données d'exemple sans `migreLe` : nouveau chargeur dans le parcours qui écrit `am:bo` = `{ payload: scénario, sha:'e2e', lu }` et `am:bo-moteur` = `{ html: fixture, lu: Date.now() }` dans localStorage avant le chargement de la page) :
  - « Reprise : aperçu et conformité » : clic `[data-act="bo-reprise"]` → `.rep-conformite` contient « jours identiques » et « 0 différence » ; `.rep-equipe select` au nombre de 6.
  - « Reprise : conflit bloque » : deux selects sur la même fiche → bouton Appliquer désactivé, message de conflit visible ; remise à « Créer une fiche ».
  - « Reprise : appliquer puis annuler » : Appliquer → onglet `#/backoffice` présent, Réglages affiche « Reprise faite » ; Annuler + confirmer → onglet absent.
  - iPhone : « Reprise : dialogue lisible » (ouvre, pas de débordement horizontal, ferme).
- [ ] **Step 2:** `node tests-e2e/parcours.cjs` → les nouvelles étapes échouent (bouton désactivé).
- [ ] **Step 3:** Implémenter. Le dialogue recalcule `planReprise` et la comparaison à chaque changement de correspondance (l'ancien moteur n'est lancé qu'une fois par ouverture : ses ids ne dépendent pas de la correspondance). Période : `mondayOf(reglages du back office .debut)` à aujourd'hui + 183 jours. « Appliquer » : `ecrireReprise(store, plan, { quand: maintenant ISO, coupure: today(), source: { depot, sha } })`, toast « Back office repris : N absences, M jours de journal. », route `#/backoffice`.
- [ ] **Step 4:** `npm run verifier` → tests, cache `am-1.15.0`, toutes les étapes e2e.
- [ ] **Step 5:** README (« Étape 3 (version 1.15.0) ») et spec (décisions 1 à 3, règle « validées » ), commit « Reprise du back office : écran, Réglages, version 1.15.0 ».
