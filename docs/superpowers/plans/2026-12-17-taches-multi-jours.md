# Tâches multi-jours Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Une tâche non répétée peut s'étendre sur 2 à 5 jours ouvrés consécutifs, aux mêmes horaires.
**Architecture:** `au` sur la tâche ; `joursTache(t)` et `decalerOuvres(d, n)` dans `js/core/agenda.js` ; `occurrences()` / `instances()` produisent un jour par instance (`key` = id le premier jour, `id#date` ensuite ; champs `jour`, `jours`). groupe.js, glisser.js, enRetard, ics, fiche tâche et Planning suivent.
**Spec:** docs/superpowers/specs/2026-12-17-taches-multi-jours-design.md

## Global Constraints
- Jours ouvrés = lundi à vendredi (dow 0..4), 5 au plus ; `au` ignoré si `rec`.
- Libellé « Dernier jour (inclus) » ; Planning « 1/2 ».
- Version 1.20.0, cache am-1.20.0.

## Review Focus
1. Bloc du 2e jour glissé : la tâche commence un jour ouvré avant la cible (vendredi → lundi d'avant si cible lundi = jour 2 ?) : test unitaire sur le week-end.
2. Conflit d'une tâche avec son propre autre jour : aucun (même id, non récurrent).
3. UID .ics distinct par jour.
4. enRetard ne signale pas le 1er jour d'une tâche dont le dernier jour est aujourd'hui.
5. `au` < `date` à la saisie : refusé.

### Task 1: Cœur
- Tests RED dans `tests/multijours.test.mjs` : joursTache (mar→mer = 2 ; ven→lun = 2 ; plafond 5 ; rec ignore au ; au absent = [date]) ; decalerOuvres (lun −1 = ven) ; instances (2 instances, keys `t`, `t#date`, jour/jours) ; conflits sans auto-conflit ; enRetard ; absencesDeTaches (2 jours × 2 collabs, ids datés, heures par jour) ; planDeplacement d'un bloc jour 2 (au décalé, week-end) ; buildIcs UID distincts.
- Implémenter, `npm test` vert, commit.

### Task 2: Interface
- e2e RED « Mac : tâche sur deux jours » : fiche, date mar + Dernier jour mer, 09:00–17:00 → 2 blocs `.ev[data-id]` avec « 1/2 », « 2/2 » ; glisser le bloc 2/2 au jeudi → date mer, au jeu.
- Fiche tâche (champ, validation, masqué si répétition), Planning (libellé, data-date = jour de l'instance), app.js (date source du glisser), VERSION, sw.js, README. `npm run verifier` vert, commit.
