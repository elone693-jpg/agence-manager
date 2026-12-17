# Tâches groupées Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une tâche à plusieurs collaborateurs peut les retirer du back office (absences « Formation » calculées) et se suivre personne par personne.

**Architecture:** Un module pur `js/core/groupe.js` calcule les absences à partir des tâches `retireBO` et le statut d'un groupe. Ces absences sont ajoutées à la lecture partout où l'appli lit les absences : `absences()` de ctx, `entreeBO()`, `scripts/rappel.mjs`. La fiche tâche gagne la case et le suivi par personne. Les obligations comptent par personne via `faitPour`.

**Tech Stack:** JS vanilla (modules ES), node --test, Playwright (tests-e2e/parcours.cjs).

**Spec:** docs/superpowers/specs/2026-12-17-taches-groupees-design.md

## Global Constraints

- Champs de tâche : `retireBO: true`, `faitPar: [idsCollab]`. Absence calculée : `{ id: 'tache:<idTache>:<idCollab>', collab, du, au, portionDebut, portionFin, type: 'formation', statut: 'validee', source: 'tache', tache: <idTache>, note: <titre> }`.
- Portion : sans horaire → `journee` ; fin ≤ `13:00` → `matin` ; début ≥ `13:00` → `apresmidi` ; sinon `journee`.
- Pas d'absence pour une tâche répétée (`rec`), sans date, sans collaborateur ou au statut `annule`.
- Version 1.19.0, cache `am-1.19.0`, `js/core/groupe.js` ajouté à FICHIERS de sw.js.
- Textes : « Formation : retirer du back office », « Suivi par personne ».

## Review Focus

1. Une tâche groupée signale « absent » ses propres participants dans ses conflits : il faut exclure les absences dont `tache === t.id` (test : conflitsDe sans alerte).
2. Une absence calculée cliquée ouvre la fiche absence vide : elle doit ouvrir la tâche (e2e : clic dans Équipe → « Modifier la tâche »).
3. Retirer un collaborateur de la tâche doit retirer son absence et son `faitPar` (test unitaire : `faitPar` filtré).
4. L'export .ics doublonnerait la formation (tâche + n absences) : exclure `source === 'tache'` de l'export.
5. Tâche glissée à un autre jour : l'absence suit (test unitaire : `absencesDeTaches` relit la date courante, rien n'est stocké).

---

### Task 1: Cœur (groupe.js, obligations)

**Files:**
- Create: `js/core/groupe.js`, `tests/groupe.test.mjs`
- Modify: `js/core/obligations.js`, `tests/core.test.mjs` (ou le fichier qui teste `echeancier`)

**Interfaces:**
- Produces:
  - `portionDePlage(debut: string, fin: string) -> 'journee'|'matin'|'apresmidi'`
  - `absencesDeTaches(taches: Tache[]) -> Absence[]`
  - `faitPour(tache, collabId) -> boolean` (si `faitPar` est un tableau non vide : inclusion ; sinon `tache.statut === 'fait'`)
  - `statutGroupe({ statut, ancien, faitPar, collabs }) -> { statut, faitPar }`

- [ ] **Step 1: Tests RED** dans `tests/groupe.test.mjs` :
  - `portionDePlage('', '')` = journee ; ('09:00','12:00') = matin ; ('09:00','13:00') = matin ; ('13:00','17:00') = apresmidi ; ('10:00','15:00') = journee.
  - `absencesDeTaches` : tâche `{id:'t1', titre:'Formation Excel', date:'2027-01-12', debut:'09:00', fin:'12:00', collabs:['marc','lea'], retireBO:true}` donne 2 absences, `id 'tache:t1:marc'`, type formation, matin, `statut 'validee'`, `tache 't1'`, `note 'Formation Excel'`. Aucune absence pour : sans `retireBO`, avec `rec`, sans date, statut annule, collabs vide. La date suit la tâche (`date '2027-01-13'` → `du '2027-01-13'`).
  - `faitPour` : `faitPar ['marc']` → marc vrai, lea faux même si statut fait ; sans `faitPar` → statut.
  - `statutGroupe` : tous cochés → fait ; statut mis à fait à la main (ancien ≠ fait) → faitPar = tous ; partiel avec ancien fait → encours ; partiel avec afaire → afaire ; faitPar filtré aux collabs présents.
- [ ] **Step 2:** `node --test tests/groupe.test.mjs` → FAIL (module introuvable).
- [ ] **Step 3:** Implémenter `js/core/groupe.js`.
- [ ] **Step 4: Test RED obligations** : obligation parCollab, tâche groupée oblig faite `faitPar ['marc']` avec marc et lea → marc « à jour », lea non (pas de date de dernière réalisation). Puis brancher `faitPour` dans `echeancier` (`faites` filtrées par `c ? faitPour(i.tache, c.id) : i.statut === 'fait'` ; pour une instance récurrente, `faitPour` ignore `faitPar` et prend `i.statut`).
- [ ] **Step 5:** `npm test` → tout vert. Commit.

### Task 2: Branchement de l'interface

**Files:**
- Modify: `js/ui/ctx.js` (absences, conflitsDe, export ics), `js/ui/bo.js` (entreeBO), `scripts/rappel.mjs`, `js/ui/forms.js` (fiche tâche ; ouvrirAbsence sur `tache:`), `js/app.js` (VERSION), `sw.js`, `README.md`, `tests-e2e/parcours.cjs`

**Interfaces:**
- Consumes: `absencesDeTaches`, `statutGroupe` (Task 1).

- [ ] **Step 1: e2e RED** (Mac), étape « Mac : tâche groupée, formation retirée du back office » :
  - créer par la fiche (Planning → nouvelle tâche) une tâche « Formation groupée » le prochain jour ouvré de la semaine suivante, 09:00–12:00, deux collaborateurs cochés, case « Formation : retirer du back office » cochée ;
  - vérifier que `absences()` de ctx contient 2 absences `source:'tache'` matin ;
  - vérifier que la fiche ne montre pas de conflit « absent » pour ces deux personnes ;
  - rouvrir la tâche : bloc « Suivi par personne » avec 2 cases ; cocher les deux, enregistrer → statut fait ;
  - `ouvrirAbsence({ id: 'tache:…' })` ouvre « Modifier la tâche ».
- [ ] **Step 2:** `node tests-e2e/parcours.cjs` → l'étape échoue (case absente).
- [ ] **Step 3:** Implémenter :
  - ctx `absences()` ajoute `absencesDeTaches(store.list('taches'))` ;
  - `conflitsDe` ignore les absences `a.tache === t.id` ;
  - export ics filtre `source !== 'tache'` ;
  - `entreeBO` et `rappel.mjs` passent `[...store.list('absences'), ...absencesDeTaches(store.list('taches'))]` ;
  - fiche tâche : case `retireBO` (masquée si répétition), bloc « Suivi par personne » (≥ 2 collabs, sans répétition), `statutGroupe` à l'enregistrement, `faitLe` posé quand le statut devient fait ;
  - `ouvrirAbsence` avec id `tache:` ouvre `ouvrirTache({ id })` ;
  - VERSION 1.19.0, sw.js, README.
- [ ] **Step 4:** `npm run verifier` → vert (tests, cache am-1.19.0, e2e). Commit.
