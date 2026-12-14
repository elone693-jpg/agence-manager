# Fusion back office, étape 4 : bascule. Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Après la reprise, AgenceManager ne dépend plus de l'ancien outil : Planifier et Équipe lisent les jours de back office dans le moteur interne, la lecture de l'ancien outil se réduit à signaler ses changements, et supprimer une absence déjà commencée propose « Terminer hier ».

**Architecture:** Un seul point d'entrée pour « qui est de back office ce jour-là » (`serviceJour` dans `js/ui/bo.js`) : moteur interne après la reprise, ancien outil avant. Le calcul de la portion de service est pur (`portionService` dans `js/core/rotation.js`). L'ancien moteur (`js/bo/`) n'est plus exécuté après la reprise ; ses fichiers restent jusqu'à l'étape 5.

**Tech Stack:** JavaScript vanilla, `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md` (Étapes de livraison, point 4 ; Écrans, « Planifier » ; Anti-objectifs).

## Global Constraints

- JavaScript vanilla, modules ES, sans dépendance ni build. Cœur pur dans `js/core/`, interface dans `js/ui/`.
- Version 1.16.0 : `VERSION` de `js/app.js` = `'1.16.0'`, de `sw.js` = `'am-1.16.0'` (contrôlé par `scripts/verifier-cache.mjs`).
- Parcours Playwright étendu, Mac et iPhone.
- `js/bo/` reste en place (supprimé à l'étape 5, après accord du manager). Le dépôt de l'ancien outil n'est jamais modifié.
- Seule une absence validée retire d'un tour ; avant la coupure, seules les absences reprises comptent (étape 3).

## Décisions de ce plan

1. **Avant la reprise, rien ne change** : Planifier et Équipe continuent de lire l'ancien outil. La bascule se fait au clic sur « Appliquer » de la reprise, pas à la mise en ligne de cette version.
2. **Après la reprise, l'ancien outil n'est plus lu que pour son empreinte** (`sha` de `donnees.json`), qui alimente le bandeau « L'ancien outil a changé depuis la reprise ». Plus de lecture de sa page ni de calcul dans le Worker.
3. **« Terminer hier »** est proposé pour toute absence commencée avant aujourd'hui et pas encore finie (`du < aujourd'hui <= fin`). « Supprimer » une absence commencée avant aujourd'hui demande une confirmation qui dit que la personne de back office de jours passés peut changer. Modifier les dates d'une absence passée reste libre (même comportement que l'ancien outil).

## Review Focus

1. Un collaborateur avec une absence d'une demi-journée le jour où il est de back office : la portion de service reste juste (matin, après-midi ou journée), comme `serviceDe` le faisait pour l'ancien outil.
2. Un jour férié ou fermé par la direction : aucun service, donc Planifier peut y placer un moment si le jour est ouvré pour AgenceManager.
3. Données d'exemple (`migreLe: 'exemple'`, sans `migration`) : comportement d'avant la reprise (ancien outil), pas le moteur interne sur des données fictives.
4. Une absence répétée sans fin commencée il y a des mois : « Terminer hier » met `au` à hier et garde la répétition.
5. Une absence entièrement future ou entièrement passée : pas de « Terminer hier » ; la suppression d'une absence passée demande confirmation.

---

### Task 1: Planifier et Équipe sur le moteur interne

**Files:**
- Modify: `js/core/rotation.js`, `js/ui/bo.js`, `js/ui/planif.js`, `js/ui/views/planifier.js`, `js/ui/views/equipe.js`
- Test: `tests/conversionBO.test.mjs`, `tests-e2e/parcours.cjs`

**Interfaces:**
- Produces: `portionService(jour, id)` → `'journee' | 'matin' | 'apresmidi' | null` (null si pas de jour ou jour férié). Dans `bo.js` : `repriseFaiteUI()` = `repriseFaite(reglagesBO())` ; `boDispo()` = reprise faite ou `boRelie()` ; `serviceJour(id, date)` = `portionService(planBO(1er janv., 31 déc. de l'année de date)[date], id)` après la reprise, `serviceBO(id, date)` avant.

- [ ] **Step 1: Tests**

```js
test('portionService : journée, matin, après-midi, absent, férié', () => {
  assert.equal(portionService({ ferie: '', matin: ['a'], apresmidi: ['a'] }, 'a'), 'journee');
  assert.equal(portionService({ ferie: '', matin: ['a'], apresmidi: ['b'] }, 'a'), 'matin');
  assert.equal(portionService({ ferie: '', matin: ['b'], apresmidi: ['a'] }, 'a'), 'apresmidi');
  assert.equal(portionService({ ferie: '', matin: ['b'], apresmidi: ['b'] }, 'a'), null);
  assert.equal(portionService({ ferie: 'Noël', matin: ['a'], apresmidi: ['a'] }, 'a'), null);
  assert.equal(portionService(undefined, 'a'), null);
});
```
Étape e2e Mac « Bascule : Planifier et Équipe lisent le back office repris », placée dans le contexte de reprise juste après « Appliquer » (avant l'annulation) : la case `[data-o="eviterBO"]` de Planifier est active, et la grille d'Équipe montre au moins une `.bo-tag`.

- [ ] **Step 2:** `npm test` puis le parcours → les nouveaux tests échouent (`portionService` absent ; case désactivée car `boRelie()` est faux sans lecture de l'ancien outil).
- [ ] **Step 3:** Implémenter ; remplacer `serviceBO`/`boRelie` par `serviceJour`/`boDispo` dans `planif.js`, `planifier.js` (case et phrase « Présences prises en compte » : « absences et jours de back office d'AgenceManager » après la reprise), `equipe.js`.
- [ ] **Step 4:** `npm test` et parcours → verts.
- [ ] **Step 5:** Commit « Bascule : Planifier et Équipe sur le moteur interne ».

### Task 2: Ancien outil réduit à son empreinte après la reprise

**Files:**
- Modify: `js/ui/ctx.js` (`actualiserBO`), `js/ui/views/reglages.js` (section « Outil back office »)
- Test: `tests-e2e/parcours.cjs`

**Interfaces:**
- Consumes: `repriseFaite` (étape 3).
- Produces: après la reprise, `actualiserBO` lit `donnees.json` (sha et copie) mais ne lit plus la page de l'ancien outil et ne lance plus le Worker ; `bo.message` = « Ancien outil lu à HH:MM (surveillance des changements). ». La section Réglages « Outil back office » affiche seulement : « Repris dans AgenceManager le … L'ancien outil n'est plus lu que pour signaler ses changements. » (classe `.bo-ancien-lien`), sans case ni correspondance.

- [ ] **Step 1:** Étape e2e Mac (même contexte, après « Appliquer ») : `#back-office .bo-ancien-lien` visible et aucune case `[data-change="bo-actif"]`.
- [ ] **Step 2:** Parcours → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** Parcours → vert.
- [ ] **Step 5:** Commit « Bascule : ancien outil lu seulement pour ses changements ».

### Task 3: « Terminer hier » au lieu de supprimer

**Files:**
- Modify: `js/core/saisieAbsences.js`, `js/ui/forms.js` (`ouvrirAbsence`)
- Test: `tests/saisieAbsences.test.mjs`, `tests-e2e/parcours.cjs`

**Interfaces:**
- Produces: `terminerLaVeille(a, aujourdhui)` → l'absence avec `au = veille` (et `sansFin` retiré), ou `null` si `a.du >= aujourdhui` ou si elle est déjà finie avant aujourd'hui. `commenceAvant(a, aujourdhui)` → `a.du < aujourdhui`.

- [ ] **Step 1: Tests**

```js
test('terminerLaVeille : absence en cours, répétée sans fin, future, passée', () => {
  const enCours = { du: '2026-12-01', au: '2026-12-31', type: 'maladie' };
  assert.equal(terminerLaVeille(enCours, '2026-12-14').au, '2026-12-13');
  const rep = { du: '2026-09-02', au: '', rec: { freq: 'hebdo', jours: [2], tous: 1 } };
  const r = terminerLaVeille(rep, '2026-12-14');
  assert.equal(r.au, '2026-12-13'); assert.deepEqual(r.rec, rep.rec);
  const sf = terminerLaVeille({ du: '2026-11-02', au: '', sansFin: true }, '2026-12-14');
  assert.equal(sf.au, '2026-12-13'); assert.equal(sf.sansFin, undefined);
  assert.equal(terminerLaVeille({ du: '2026-12-20', au: '2026-12-22' }, '2026-12-14'), null);
  assert.equal(terminerLaVeille({ du: '2026-11-02', au: '2026-11-06' }, '2026-12-14'), null);
  assert.equal(terminerLaVeille({ du: '2026-12-14', au: '2026-12-20' }, '2026-12-14'), null);
});
```
Étape e2e Mac (données d'exemple) : ouvrir une absence commencée avant aujourd'hui → bouton `[data-terminer]` « Terminer hier » ; clic → la fiche de l'absence indique la fin à la veille. Supprimer une absence commencée avant aujourd'hui → dialogue de confirmation `[data-ok]`.

- [ ] **Step 2:** `npm test` et parcours → échecs.
- [ ] **Step 3:** Implémenter. Texte de confirmation : « Cette absence a commencé avant aujourd'hui. La supprimer change aussi les jours passés (présence, back office). Pour l'arrêter, préférez « Terminer hier ». »
- [ ] **Step 4:** Verts.
- [ ] **Step 5:** Version 1.16.0 (`js/app.js`, `sw.js`), README (« Étape 4 (version 1.16.0) » et marche à suivre pour la reprise réelle), commit « Bascule : Terminer hier, version 1.16.0 ».
