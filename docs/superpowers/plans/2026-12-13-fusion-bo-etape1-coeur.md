# Fusion back office, étape 1 : le cœur — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** porter dans AgenceManager, en fonctions pures testées, le moteur de rotation du back office, son calendrier, la conversion de ses données et ses calculs (jours à risque, bureaux), avec la preuve qu'il donne exactement les mêmes résultats que l'ancien outil. Aucun changement visible pour le manager.

**Architecture :** nouveaux modules `js/core/rotation.js` (calendrier, moteur, entrée depuis le store), `js/core/conversionBO.js` (données de l'ancien outil vers le format d'AgenceManager), `js/core/bureaux.js` (jours à risque, bureaux). Les absences d'AgenceManager apprennent la répétition (`rec`) et l'absence sans fin (`sansFin`). Un test de conformité exécute l'ancien moteur (`js/bo/moteur.js` sur `tests/fixtures/rotation-back-office.html`, identique au `index.html` actuel du back office) et le nouveau sur les mêmes données.

**Tech Stack :** JavaScript ES modules sans dépendance, `node --test`, Playwright préinstallé (parcours e2e existant).

**Spec :** `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md`. Code de référence : `index.html` de `elone693-jpg/rotation-back-office` = `tests/fixtures/rotation-back-office.html` (fonctions `compute` l. 864-930, `absenceOf`, `recMatch`, `effMap` l. 1053, `deskPlan` l. 1680, constantes `DESKS`/`ROT`/`PRIO`/`EXT` l. 1664-1676) ; tests de référence : `tests/rotation.test.mjs` de ce dépôt.

Plans des étapes 2 à 5 : écrits après la livraison de celle-ci, à partir des interfaces réelles produites ici. Repris en étape 2 (avec leurs écrans) : `parseBulk` (saisie en masse, qui dépend du format d'absence d'AgenceManager), calculs d'Équité et d'Activité.

## Global Constraints

- Pas de dépendance, pas de build ; cœur pur dans `js/core/`, sans accès au DOM ni au store.
- Jours : `0 = lundi … 4 = vendredi` (`dow` de `js/core/dates.js`), dates `AAAA-MM-JJ`.
- Calendrier du back office : fériés de métropole uniquement (`feries(an, { territoire: 'metropole', usages: [] })`), plus exceptions `boCalendrier` `{etat: 'ferme'|'ouvert', motif}` ; indépendant du territoire réglé dans l'app.
- Comptent comme absence pour la rotation : type à `absent: true` (`TYPES_ABSENCE` de `js/core/defaults.js`) et statut différent de `refusee`.
- Le manager (`reglages.moi`) n'est jamais dans la rotation.
- Toute modification de fichier de l'app : `VERSION` de `sw.js` change et chaque nouveau fichier entre dans `FICHIERS` (vérifié par `npm run verifier`).
- Commits terminés par les deux lignes `Co-Authored-By` / `Claude-Session` de la session ; envoi sur `main` après `npm run verifier` vert.

## Review Focus

1. Absence d'une demi-journée répétée (ex. tous les mercredis après-midi) : la personne reste éligible au relais du matin, jamais au back office de la journée. Test dans la tâche 2.
2. Absence sans fin (long arrêt saisi sans date de retour) : la personne ne repasse jamais, y compris dans 18 mois. Tests dans les tâches 1 et 2.
3. Exception « ferme » posée sur un jour où une affectation manuelle existe : le jour est fermé, l'affectation ignorée (comme un férié dans l'ancien moteur). Test dans la tâche 2.
4. Collaborateur du back office sans correspondance dans AgenceManager, ou deux membres avec le même ordre : l'ordre de la file reste celui de l'ancien outil. Tests dans la tâche 3.
5. Échange en attente (remplaçant qui doit rendre son tour) traversant un jour fermé ou une absence du titulaire : même résultat que l'ancien moteur. Couvert par le test de conformité aléatoire (tâche 4), avec un cas écrit.

---

### Task 1 : absences répétées et sans fin dans `absencesLe`

**Files :**
- Modify : `js/core/equipe.js` (`absencesLe`)
- Test : `tests/core.test.mjs`

**Interfaces :**
- Produces : absence AgenceManager étendue : `rec?: {freq:'hebdo', jours:number[], tous:1|2} | {freq:'mensuel', rang:1-5, jour:0-4}`, `sansFin?: true`. Pour une absence avec `rec`, la portion de chaque jour est `portionDebut`. `absencesLe(absences, date, opts)` inchangée en signature.
- Consumes : `recurrenceValide(r, du, d)` de `js/core/backoffice.js` (même règle que l'ancien outil, déjà testée).

- [ ] **Step 1 : tests qui échouent**, dans `tests/core.test.mjs` :
  - `absence répétée chaque mercredi après-midi` : `{collab:'a', du:'2026-10-07', au:'', type:'tempspartiel', portionDebut:'apresmidi', portionFin:'apresmidi', statut:'validee', rec:{freq:'hebdo', jours:[2], tous:1}}` → `absencesLe(l,'2026-10-14')[0].portion === 'apresmidi'`, `absencesLe(l,'2026-10-15').length === 0`, `absencesLe(l,'2027-06-02').length === 1` (au vide + rec = sans fin).
  - `une semaine sur deux, avec date de fin` : `rec:{freq:'hebdo', jours:[0], tous:2}`, du `2026-10-05`, au `2026-11-30` → présent le `2026-10-12`, absent le `2026-10-19`, rien le `2026-12-14`.
  - `mensuelle : dernier vendredi` : `rec:{freq:'mensuel', rang:5, jour:4}` → `2026-10-30` oui, `2026-10-23` non.
  - `sans fin` : `{du:'2026-10-05', au:'', sansFin:true, portionDebut:'journee', portionFin:'journee'}` → absent le `2028-01-03`.
  - non-régression : une absence sans `rec` ni `sansFin` avec `au` vide ne couvre que `du`.
- [ ] **Step 2 : lancer** `node --test tests/core.test.mjs` → les 4 premiers échouent.
- [ ] **Step 3 : implémenter** dans `absencesLe` : fin effective = `a.au || (a.rec || a.sansFin ? '9999-12-31' : a.du)` ; si `a.rec` et `!recurrenceValide(a.rec, a.du, date)` → ignorer ; si `a.rec`, `portion = a.portionDebut || 'journee'`.
- [ ] **Step 4 : lancer** `npm test` → tout passe (aucune régression Présence / Planifier).
- [ ] **Step 5 : commit** `Absences : répétition et absence sans fin`.

### Task 2 : calendrier et moteur de rotation

**Files :**
- Create : `js/core/rotation.js`
- Test : `tests/rotation.test.mjs`

**Interfaces :**
- Produces :
  - `ferieBO(date: string, { feries = true, exceptions = {} }) → string` : nom du férié ou `''` ; `exceptions[date].etat === 'ferme'` → `exceptions[date].motif || 'Fermé'` ; `'ouvert'` → `''` ; `feries === false` → seuls les jours `ferme` comptent.
  - `calculerRotation({ from, to, equipe, absenceDe, ferie, affectations, ordres, reglages }) → { [date]: Jour }`
    - `equipe : [{ id, actif, debut, fin, ordre, eviter: number[], doublure?: {tuteur, jusqu} }]`, déjà triée dans l'ordre de file ;
    - `absenceDe(collabId, date, creneau: 'matin'|'apresmidi') → objet | null` ;
    - `ferie(date) → string` ;
    - `affectations : { [lundi]: { cells: { [date]: {ids, mode} | string[] } } }` (format de l'ancien outil, tableau = `decale`) ;
    - `ordres : { [cle]: { depuis, ordre: string[] } }` ;
    - `reglages : { debut, parJour, pasDeSuite, lundiLundi, vendrediLundi }`.
    - `Jour` : `{ iso, ferie, matin, apresmidi, short:{matin, apresmidi}, manual, relais, absents:[{id, a, p}], present, queue, subFor, swapWith, doublure, evite, rebased }`, mêmes sens que l'original.
  - `dutyIds(jour) → string[]`.
- Consumes : `addDays`, `dow`, `mondayOf`, `feries` de `js/core/dates.js`.

- [ ] **Step 1 : tests qui échouent**, dans le nouveau `tests/rotation.test.mjs`. Une fabrique `equipe(n)` (`c1…cn`, `actif:true`, `ordre` 1..n) et un `absenceDe` construit depuis une liste `{collab, du, au, portion, rec}` (même règle que l'ancien `absenceOf`). Portage des tests du moteur de `rotation-back-office/tests/rotation.test.mjs`, avec les mêmes dates et attentes : `rotation régulière`, `une absence saute la personne`, `échange`, `décalage`, `nouvel ordre de passage`, `jour férié` (le 11 novembre 2026), `absence récurrente hebdomadaire`, `une semaine sur deux avec date de fin`, `mensuelle 1er lundi et dernier vendredi`, `jour à éviter`, `pas deux tours de suite après une absence`, `doublure`, `pas deux lundis de suite`, `pas le lundi après le vendredi`, `règles du lundi désactivables`, `règles du lundi souples`. Nouveaux :
  - `ferieBO` : `'2027-05-27'` → `''` ; `'2026-11-11'` → `'Armistice'` ; exception `{ '2027-05-27': {etat:'ferme', motif:'Décision de la direction'} }` → `'Décision de la direction'` ; exception `ouvert` le `2026-11-11` → `''`.
  - `jour fermé par la direction : personne, la file reprend le lendemain` : semaine du 5 oct. 2026, 3 collaborateurs, `2026-10-07` fermé → `['c1','c2','--','c3','c1']`.
  - `jour fermé avec affectation manuelle : l'affectation est ignorée`.
  - `mercredi après-midi répété : relais le matin seulement` (Review Focus 1) : avec `parJour:1` et tous absents l'après-midi sauf un, `matin` et `apresmidi` différents, `relais === true`.
  - `absence sans fin : ne repasse jamais` sur 18 mois.
- [ ] **Step 2 : lancer** `node --test tests/rotation.test.mjs` → échec (module absent).
- [ ] **Step 3 : implémenter** `js/core/rotation.js` : traduction ligne à ligne de `compute` (file d'attente, rebasages, `holders`, règles souples, échange/décalage avec `sub`, relais, doublure, `lastDoers`, `doersBy`), avec `ferie(d)` à la place de `R.feries!==false?ferieName(d):''` et `absenceDe` à la place de `absenceOf`. Le jour fermé saute le bloc entier, `cellOf` compris (comme l'original). Pas d'amélioration des règles.
- [ ] **Step 4 : lancer** `npm test` → tout passe.
- [ ] **Step 5 : commit** `Rotation du back office : moteur et calendrier`.

### Task 3 : conversion des données de l'ancien outil, entrée depuis le store

**Files :**
- Create : `js/core/conversionBO.js`
- Modify : `js/core/rotation.js` (ajout `entreeRotation`)
- Test : `tests/conversionBO.test.mjs`

**Interfaces :**
- Produces :
  - `convertirBO(payload, { correspondance = {}, collabsAM = [] }) → { collabs, absences, boTaches, boAffectations, boOrdres, boJournal, reglagesBO, rapport }`
    - `payload` : `{app:'rotation-back-office', data:{equipe, taches, absences, affectations, ordres, reglages, journal}}` (lu par `donneesBO` de `js/core/backoffice.js`) ;
    - `collabs` : `[{ id, ...champsAM, bo:{ rotation:true, ordre, eviter, debut, fin, couleur, doublure } }]` : `id` = `correspondance[boId]` s'il existe, sinon nouvel id `bo-<boId>` avec `prenom` = `nom` du back office, `nom:''`, `actif` = `actif` du back office ;
    - `bo.ordre` = rang 1..n dans l'ordre de l'ancien `collabs()` (tri `ordre` puis `nom`), pour supprimer toute égalité ;
    - `bo.doublure.tuteur` et tous les identifiants de `affectations`, `ordres` traduits ;
    - `absences` : format AM, `id` = `bo-<idAbsence>`, `type` via `TYPES_BO`, `portionDebut = portionFin = portion || 'journee'`, `statut:'validee'`, `rec` repris, `au` vide sans `rec` → `sansFin:true`, `note` reprise, `origine:'bo-migration'` ;
    - `boJournal` : sans le champ `by` ;
    - `reglagesBO` : `{ debut, feries, parJour, seuil, pasDeSuite, lundiLundi, vendrediLundi, bureauxRythme }` depuis `reglages.general` ;
    - `rapport` : `{ sansCorrespondance: [boId], crees: [id] }`.
    - La déduplication avec les absences déjà présentes dans AgenceManager n'est pas ici (étape 3, migration).
  - `entreeRotation({ collabs, absences, boAffectations, boOrdres, boCalendrier, reglagesBO, moi }) → arguments de calculerRotation sans from/to`
    - `equipe` : collabs avec `bo`, sauf `moi`, triés par `bo.ordre` puis `prenom` ; `actif = c.actif !== false && c.bo.rotation !== false` ;
    - `absenceDe` : via `absencesLe` (tâche 1), absences du collaborateur, type `absent`, statut ≠ `refusee`, portion `journee` ou égale au créneau ;
    - `ferie` : `d => ferieBO(d, { feries: reglagesBO.feries !== false, exceptions: boCalendrier })`.
- Consumes : `calculerRotation`, `ferieBO` (tâche 2) ; `absencesLe` (tâche 1) ; `TYPES_BO`, `donneesBO` (`js/core/backoffice.js`).

- [ ] **Step 1 : tests qui échouent** dans `tests/conversionBO.test.mjs` :
  - `équipe : correspondance utilisée, membre inconnu créé` : `correspondance {b1:'am-lea'}` → collab `am-lea` avec `bo.ordre`, membre `b2` → id `bo-b2`, `rapport.sansCorrespondance` = `['b2']`.
  - `ordre départagé par le nom` (Review Focus 4) : deux membres `ordre:2` « Zoé » et « Ali » → `Ali` avant `Zoé`, ordres 2 et 3.
  - `absences : type, portion, répétition, sans fin` : `{type:'conge', portion:'matin'}` → `type:'conges', portionDebut:'matin'` ; `au:''` sans rec → `sansFin:true` ; `rec` conservé.
  - `identifiants traduits` dans une affectation `echange`, un ordre, une doublure.
  - `journal sans by`.
  - `entreeRotation : le manager est exclu, l'absence refusée et le télétravail ne comptent pas`.
- [ ] **Step 2 : lancer** `node --test tests/conversionBO.test.mjs` → échec.
- [ ] **Step 3 : implémenter** `convertirBO` puis `entreeRotation`.
- [ ] **Step 4 : lancer** `npm test` → tout passe.
- [ ] **Step 5 : commit** `Back office : conversion des données et entrée du moteur`.

### Task 4 : conformité avec l'ancien moteur

**Files :**
- Create : `tests/rotation-conformite.test.mjs`

**Interfaces :**
- Consumes : `executerMoteur(html, payload, {today, from, to}) → {[date]: {ferie, matin, apresmidi}}` (`js/bo/moteur.js`) ; `convertirBO`, `entreeRotation`, `calculerRotation` (tâches 2-3).

- [ ] **Step 1 : écrire le test.** Fonction `comparer(payload, from, to)` : ancien = `executerMoteur(fixture, payload, {today: from, from, to})` ; nouveau = `calculerRotation({from, to, ...entreeRotation({...convertirBO(payload), boCalendrier:{}, moi:null})})` ; pour chaque date de l'ancien : même `!!ferie`, mêmes `matin` et `apresmidi` (identifiants traduits par la correspondance vide → `bo-<id>`). Retourne la liste des différences `{date, ancien, nouveau}`.
  - `scénario écrit` : 6 membres (un en doublure jusqu'au `2026-11-15`, un avec `eviter:[0]`, un sorti `fin:'2026-12-31'`), absences ponctuelles, demi-journées, hebdo, une semaine sur deux, mensuelle, sans fin, deux échanges dont un traversant un férié (Review Focus 5), un décalage, un ordre au `2027-01-04`, `parJour` 1, sur `2026-09-21` → `2027-12-31` → `[]`.
  - `même scénario avec parJour:2` → `[]`.
  - `200 jeux aléatoires` : générateur à graine fixe (mulberry32, graine 20261213), 3 à 8 membres, 0 à 25 absences de toutes formes, 0 à 6 affectations, 0 à 2 ordres, règles du lundi et `pasDeSuite` tirées au hasard, `parJour` 1 ou 2, sur 15 mois → toutes `[]` ; en cas d'échec, le message donne la graine du jeu et les 3 premières différences.
- [ ] **Step 2 : lancer** `node --test tests/rotation-conformite.test.mjs` → doit passer. Toute différence est un défaut du portage (tâche 2 ou 3) : corriger le portage, jamais le test ni l'ancien code.
- [ ] **Step 3 : commit** `Rotation : conformité avec l'ancien moteur (scénarios et 200 jeux aléatoires)`.

### Task 5 : jours à risque et bureaux

**Files :**
- Create : `js/core/bureaux.js`
- Test : `tests/bureaux.test.mjs`

**Interfaces :**
- Produces :
  - `effectifs(plan, equipe, { seuil }) → [{ d, eff, level: 'crit'|'warn'|null, absents, seuil }]` (port de `effMap`, `seuil = Math.max(1, +seuil || 2)`), et `joursARisque(...)` = filtre `level`.
  - `BUREAUX` (port de `DESKS`, noms et coordonnées inchangés), `ROT = ['O2','O1','F1','O4','F3','F2']`, `PRIO = ['F1','F2','F3']`, `EXT = ['O4','O2','O1']`.
  - `planBureaux(plan, equipe, { debut, rythme: 'semaine'|'jour', from }) → { [date]: { desks, pool, bo, sans, presents, absents } }` (port de `deskPlan`, `plan` calculé depuis le lundi de `debut`).
- Consumes : `calculerRotation`, `dutyIds` (tâche 2).

- [ ] **Step 1 : tests qui échouent** : portage de `jours à risque : sous le seuil ou sans back office` et des 6 tests `bureaux : …` de l'ancien `tests/rotation.test.mjs` (mêmes données, mêmes attentes : BO à l'Ouvert 03, extension à l'Ouvert 04 puis 02 avec 6 présents, rythme hebdomadaire et quotidien, absence qui libère un bureau, ordre fermés 01-02-03 puis Ouvert 04 puis Ouverts 02 et 01), plus `conformité bureaux` : sur le scénario écrit de la tâche 4, `planBureaux` = ancien `deskPlan` (ancien chargé avec `scripts/engine.mjs` de l'ancien dépôt n'est pas disponible ici : exécuter `deskPlan` en ajoutant `deskPlan` à la sortie de `executerMoteur` via un paramètre `exporter: ['deskPlan']`, sans changer le comportement par défaut).
- [ ] **Step 2 : lancer** `node --test tests/bureaux.test.mjs` → échec.
- [ ] **Step 3 : implémenter** `js/core/bureaux.js` ; option `exporter` dans `executerMoteur` (`js/bo/moteur.js`).
- [ ] **Step 4 : lancer** `npm test` → tout passe.
- [ ] **Step 5 : commit** `Back office : jours à risque et rotation des bureaux`.

### Task 6 : mise en ligne de l'étape

**Files :**
- Modify : `sw.js` (`VERSION` → `'am-1.13.0'`, `FICHIERS` + `js/core/rotation.js`, `js/core/conversionBO.js`, `js/core/bureaux.js`), `README.md` (section « Fusion du back office : état »).

- [ ] **Step 1 :** `npm run verifier` → tests verts, « Cache hors ligne OK », parcours e2e entièrement réussi.
- [ ] **Step 2 :** commit `Version 1.13.0 : cœur du back office fusionné (sans changement visible)`, envoi sur `main`, CI verte (`gh run watch`).
- [ ] **Step 3 :** republier dans l'app Mac (artefact `0037e63f-ab55-4da4-a4c6-e048ed1fb3ed`, mode patch) les fichiers de l'app modifiés depuis le dernier envoi (`git diff --name-only <dernier commit publié> HEAD -- index.html css js`).
