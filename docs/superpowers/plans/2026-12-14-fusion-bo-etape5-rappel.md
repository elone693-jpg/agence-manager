# Fusion back office, étape 5 : rappel de 17 h porté

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** le mail de rappel de 17 h se prépare à partir des données d'AgenceManager (dépôt `agence-manager-donn-es`), avec le moteur interne.

**Architecture:** `scripts/rappel.mjs` exporte une fonction pure `composerRappel(data, aujourdhui, { maintenant, lien })` (données brutes du store) et, lancé en ligne de commande, lit `donnees.json` avec `gh` (ou un fichier local) et écrit `{envoyer, sujet, texte}`. Le calcul passe par `Store`, `entreeRotation`, `calculerRotation`, `joursARisque` et `progression`. La règle « qui est le manager » quitte `js/ui/ctx.js` pour `js/core/equipe.js` (`moiDe`), partagée par l'app et le script.

**Tech Stack:** Node ≥ 20 (ESM), `gh` déjà connecté sur le Mac, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md` (« Rappel par mail de 17 h » ; Étapes de livraison, point 5).

## Global Constraints

- Même sortie JSON que l'ancien script : `{envoyer, sujet, texte}` ; `{envoyer:false, raison}` quand rien n'est à envoyer.
- Mêmes lignes que l'ancien mail (demain ou prochain jour ouvré, relais, non couvert, doublure, jour manuel, absents, programme, avancement du jour, jours à risque sur 2 semaines, données anciennes, lien).
- Prochain jour ouvré : saute week-ends, fériés et jours fermés par la direction (`boCalendrier`).
- Pas de reprise faite (`reglages.general.backoffice.migration` absent) : `envoyer:false`, raison explicite. Le rappel ne s'appuie jamais sur des données d'exemple.
- Aucune donnée personnelle dans le dépôt public hors du nom du dépôt de données (déjà dans l'ancien script).
- Version 1.16.1 (l'app change : `moiDe`).

## Review Focus

1. Lendemain férié ou fermé par la direction : le rappel vise le jour ouvré suivant, comme l'ancien `nextWorkday`.
2. Vendredi : le rappel vise lundi, libellé « Lundi 21 déc. » et non « Demain ».
3. Manager présent dans l'équipe avec une section `bo` : jamais désigné, comme dans l'app.
4. Absence demandée (non validée) le lendemain : ne retire personne du tour.
5. `donnees.json` > 1 Mo : lu quand même (média brut, pas le champ `content`).

---

### Task 1: `moiDe` partagé

**Files:** Modify `js/core/equipe.js`, `js/ui/ctx.js`; Test `tests/equipe.test.mjs` (ou le fichier de tests d'équipe existant).

**Interfaces:** Produces `moiDe(reglages, equipe) -> string|null` : `reglages.moi` s'il désigne une fiche existante, sinon l'unique fiche au poste directeur/directrice/manager/responsable, sinon null. `ctx.moi()` devient `moiDe(store.reglages(), store.list('equipe'))`.

- [ ] Test `moiDe` : réglage valide ; réglage vers fiche absente → repli poste ; deux directeurs → null. Voir RED.
- [ ] Implémenter, brancher ctx, voir GREEN, `npm test`, commit.

### Task 2: `composerRappel` et le script

**Files:** Create `scripts/rappel.mjs`, `tests/rappel.test.mjs`.

**Interfaces:** Consumes `moiDe`, `Store`, `entreeRotation`, `calculerRotation`, `dutyIds`, `joursARisque`, `progression`, `DEFAUT_REGLAGES`. Produces `composerRappel(data, aujourdhui, { maintenant = Date.now(), lien = '' }) -> { envoyer, sujet?, texte?, raison?, cible?, qui? }`.

Données de test : `Store` vide + `ecrireReprise(planReprise(scenario(1), …))`.

- [ ] Tests RED :
  - week-end → `envoyer:false, raison:'week-end'` ;
  - pas de reprise → `envoyer:false` ;
  - lundi 14/12/2026 → cible 15/12, sujet `Back office mardi 15 déc. : <nom>`, texte commence par `Demain (mardi 15 déc.)` ;
  - vendredi → cible lundi ;
  - lendemain fermé par `boCalendrier` → jour suivant ;
  - conformité : sur chaque jour ouvré du 01/10/2026 au 31/01/2027, `qui` = personnes de l'ancien moteur (`executerMoteur`) au jour cible ;
  - manager avec section `bo` jamais dans `qui` ;
  - absence demandée ne retire personne ;
  - données sans modification depuis 5 jours → ligne « ouvrez AgenceManager » ;
  - `lien` → dernière ligne.
- [ ] Implémenter ; CLI : source `github:<owner>/<repo>/donnees.json` (défaut, surcharge `AM_DEPOT`) lue par `gh api -H 'Accept: application/vnd.github.raw'`, ou chemin de fichier ; date en 2e argument ; lien `AM_URL`.
- [ ] GREEN, `npm test`, essai CLI sur un fichier écrit par le test, commit.

### Task 3: README, version

**Files:** `README.md`, `js/app.js` (VERSION 1.16.1), `sw.js` (am-1.16.1).

- [ ] README : section « Rappel par mail (17 h) » : commande, modification de la tâche planifiée `rappel-back-office` sur le Mac (remplacer le chemin de l'ancien dépôt par celui d'AgenceManager, après la reprise), essai à blanc ; ligne Étape 5.
- [ ] `npm run verifier` vert, commit.

Hors plan, après accord explicite du manager : renvoi de l'ancien site, suppression de `js/bo/`.
