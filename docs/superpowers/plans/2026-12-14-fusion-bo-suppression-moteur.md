# Fusion back office : suppression de l'ancien moteur (fin de l'étape 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** AgenceManager n'exécute plus jamais l'ancien moteur : `js/bo/` disparaît, ainsi que le dialogue de reprise et son annulation qui en dépendaient ; l'ancienne page ne garde que le renvoi.

**Architecture:** la reprise est faite et synchronisée (accord du manager, 14/12/2026). L'ancien outil reste lu pour la seule surveillance des changements (empreinte `sha`, bandeau). Le moteur de l'ancien outil passe dans les fixtures de test (`tests/fixtures/moteurAncien.mjs`), pour garder les preuves de conformité.

**Spec:** `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md` (Étapes de livraison, point 5).

## Global Constraints

- Version 1.17.0 (`js/app.js` et `sw.js`), `FICHIERS` du service worker sans `js/bo/*` ni `js/ui/migrationBO.js`.
- La clé `am:bo-moteur` (≈ 170 ko) est effacée du stockage local au démarrage.
- Les tests de conformité (rotation, reprise, rappel) gardent l'ancien moteur, côté tests seulement.
- Aucune donnée du store n'est modifiée par cette version.

## Review Focus

1. Appareil pas encore synchronisé après la reprise (iPhone resté longtemps hors ligne) : pas d'erreur, un message dit de synchroniser.
2. Données d'exemple (`migreLe: 'exemple'`) : écrans du back office visibles comme avant, sans bouton de reprise.
3. Bandeau « ancien outil modifié » toujours affiché quand le `sha` lu change.
4. Planifier et Équipe avant toute reprise : aucun jour de back office, sans erreur.
5. Ancien site : la page ne contient plus de `<script>` ; le renvoi marche toujours.

---

### Task 1: AgenceManager sans ancien moteur

**Files:** delete `js/bo/moteur.js` (→ `tests/fixtures/moteurAncien.mjs`), `js/bo/worker.js`, `js/ui/migrationBO.js`; modify `js/ui/ctx.js`, `js/ui/bo.js`, `js/ui/views/reglages.js`, `js/app.js`, `sw.js`, `tests-e2e/parcours.cjs`, tests qui importent `executerMoteur`.

- [ ] e2e RED : Réglages sans migration n'a pas de bouton `bo-reprise` ; `am:bo-moteur` effacée après chargement ; reprise appliquée par le store (comme après une synchro) : onglet présent, « Reprise faite », ni `bo-reprise` ni `bo-reprise-annuler`.
- [ ] `ctx.js` : `actualiserBO` garde seulement `{payload, sha, lu}` ; retirer `moteurAncien`, `moteurBO`, `calculerServices`, `serviceBO`, `boRelie`, `CLE_BO_MOTEUR` (effacée au chargement).
- [ ] `bo.js` : `boDispo = repriseFaiteUI`, `serviceJour` interne seulement.
- [ ] Réglages : section non reprise = « apparaîtra après la synchro avec l'appareil où la reprise a été faite » ; reprise faite = date seule.
- [ ] Version 1.17.0, `npm run verifier` vert, commit.

### Task 2: ancienne page et README

- [ ] Ancien dépôt : `index.html` sans `<template>` ni script ; supprimer `scripts/engine.mjs`, `scripts/rappel.mjs`, `tests/` (ils exécutaient le moteur de la page) ; `sw.js` version ; README.
- [ ] README d'AgenceManager : étape 5 terminée.
