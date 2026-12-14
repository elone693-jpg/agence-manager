# Planning : glisser-déposer des plages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dans l'onglet Planning (Mac), déplacer une tâche horaire en la glissant, ou échanger deux tâches en déposant l'une sur l'autre, avec « Annuler ».

**Architecture:** calcul pur dans `js/core/glisser.js` (heure depuis la position, écritures d'un déplacement ou d'un échange) ; `js/ui/views/planning.js` marque les blocs glissables et les zones de dépôt ; `js/app.js` gère `dragstart/dragover/drop`, applique les écritures en un seul `store.lot` et propose « Annuler ».

**Tech Stack:** JS ES modules, glisser-déposer HTML natif, `node --test`, Playwright (`tests-e2e/parcours.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-14-planning-glisser-deposer-design.md`

## Global Constraints

- Pas de 15 min ; durée gardée ; tâche sans heure posée dans la grille : 60 min.
- Tâche répétée : seule l'occurrence bouge (`deplacerOccurrence` de `js/core/recurrentes.js`).
- Rendez-vous de l'iPhone (`i.externe`) : jamais glissables ; un dépôt sur eux vaut dépôt dans la colonne.
- Entretiens d'obligation (`t.oblig`) changés de mois : `moisRattache` comme `deplacer` de `js/ui/views/planifier.js`.
- Messages : « Déplacé au <fmtJour> à <fmtHeure> », « Déplacé au <fmtJour> (journée) », « Échangé avec « <titre> » », suffixe « · Attention : … » si conflit ; bouton « Annuler ».
- Version 1.18.0.

## Review Focus

1. Deux occurrences de la même série échangées entre elles : les deux déplacements s'appliquent à la série sans s'écraser.
2. Dépôt d'un bloc sur lui-même ou à sa place : rien n'est écrit, pas de message.
3. Bloc saisi par le bas puis lâché : l'heure suit le haut du bloc, pas le pointeur.
4. Dépôt tout en bas de la grille : heure bornée (fin ≤ 23:59).
5. « Annuler » après un échange avec une occurrence répétée : la série et la tâche créée reviennent à l'état d'avant.

---

### Task 1: calcul pur

**Files:** Create `js/core/glisser.js`, `tests/glisser.test.mjs`.

**Interfaces — Produces:**
- `heureDepuisY(y: number, hMin: number, heurePx = 52) -> 'HH:MM'` : `hMin*60 + y/heurePx*60`, arrondi au quart d'heure le plus proche, borné à [hMin*60, 23*60+45].
- `planDeplacement(taches: Map<id,tache>, { id, occ }, { date, debut }) -> { patchs: {id: champs}, nouvelles: tache[] } | null` : `occ` = date de l'occurrence pour une tâche répétée, sinon `''`/absent ; `debut === ''` = journée (debut et fin vidés). Met à jour `taches` (Map) pour qu'un second appel voie le premier. `null` si rien ne change.
- `planEchange(taches, a: {id, occ, date, debut}, b: {id, occ, date, debut}) -> {patchs, nouvelles} | null` : a va à (b.date, b.debut), b à (a.date, a.debut) ; fusionne les patchs d'un même id.

- [ ] Tests RED (`node --test tests/glisser.test.mjs`) : heureDepuisY(0,8)='08:00', (60,8)='09:09'→'09:15' arrondi, (-10,8)='08:00', (99999,8)='23:45' ; déplacement simple 09:00–10:30 vers 2026-12-16 14:00 → fin 15:30 ; vers journée → debut '' fin '' ; journée vers 14:00 → fin 15:00 ; même place → null ; occurrence répétée → patch `occ[occ].annule` + une nouvelle tâche à 14:00 avec `serie` ; oblig changé de mois → `moisRattache` = mois d'origine ; échange de deux tâches simples (durées gardées) ; échange de deux occurrences de la même série → un seul patch `occ` contenant les deux dates, deux nouvelles tâches.
- [ ] Implémenter, GREEN, `npm test`, commit.

### Task 2: interface et parcours

**Files:** Modify `js/ui/views/planning.js`, `js/app.js`, `css/app.css`, `tests-e2e/parcours.cjs`, `js/app.js`/`sw.js` (version), `README.md`.

- [ ] e2e RED « Mac : Planning, glisser une tâche à une autre heure puis Annuler » et « Mac : Planning, échanger deux tâches par glisser-déposer » (tâches créées par le store sur une semaine fixe ; `dragTo` avec `targetPosition`).
- [ ] `planning.js` : `.ev` non externes reçoivent `draggable="true" data-drag-plan data-id data-occ data-date data-debut` ; cellules « Journée » reçoivent `data-jour-date` ; texte d'aide complété.
- [ ] `app.js` : écoute `[data-drag-plan]` (indépendant du glisser de Planifier), mémorise le décalage de prise, surligne la cible (`.survol`), au dépôt calcule l'heure (`heureDepuisY`), applique en `store.lot`, message + « Annuler » (remet les objets d'avant, retire les tâches créées) ; « Attention » via `conflitsDe`.
- [ ] Version 1.18.0, README, `npm run verifier` vert, commit.
