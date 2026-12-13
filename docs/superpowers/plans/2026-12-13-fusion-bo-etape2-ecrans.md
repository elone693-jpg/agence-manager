# Fusion back office, étape 2 : les écrans, plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** donner à AgenceManager tous les écrans du back office (écran Back office avec Planning, Bureaux, Équité, Activité ; carte du jour dans Aujourd'hui ; section Back office de la fiche ; absences répétées, sans fin et saisie en masse ; Réglages → Back office), branchés sur le moteur de l'étape 1, et masqués tant que la migration n'a pas eu lieu.

**Architecture :** les calculs restent purs dans `js/core/` (actions sur les affectations, l'ordre et le calendrier avec leurs conséquences ; équité et activité ; saisie d'absences). L'interface lit le store par `js/ui/bo.js` (plan calculé et mis en cache par version du store) et s'écrit dans les vues et formulaires existants, avec les classes CSS d'AgenceManager. Tant que `reglages.backoffice.migreLe` est vide, rien de nouveau n'apparaît, sauf dans Réglages et dans le formulaire d'absence (répétition, sans fin, saisie en masse, utiles dès maintenant). Planifier garde l'ancien lien externe (Worker) jusqu'à l'étape 4.

**Tech Stack :** JavaScript ES modules sans dépendance, `node --test`, Playwright préinstallé (`tests-e2e/parcours.cjs`).

**Spec :** `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md`. Interfaces livrées à l'étape 1 : `docs/superpowers/plans/2026-12-13-fusion-bo-etape1-coeur.md`. Code de référence des écrans : `tests/fixtures/rotation-back-office.html` (copie de l'ancien `index.html`) : `checklist` l. 968, `tick` l. 989, `progress` l. 967, `CPT` l. 1236, `vActivite` l. 1084, `barChart` l. 1117, `vPlanning` l. 1205, `dayCards` l. 1257, `gridJour` l. 1277, `parseDateFr`/`typeOf`/`portionOf`/`matchCollab` l. 1346-1365, `parseBulk` l. 1367, `vAbsences` l. 1421, `vEquite` l. 1474, `orderPanel` l. 1529, `openCell` l. 1556, `consequences` l. 1583, `setOverride` l. 1595, `monthPrintHtml` l. 1604, `planSvg`/`vBureaux` l. 1700-1757, `monthDeskPrintHtml` l. 1758, `riskPanel` l. 1063.

## Global Constraints

- Pas de dépendance, pas de build. Cœur pur dans `js/core/` (pas de DOM, pas de store), interface dans `js/ui/`.
- Style : classes existantes d'AgenceManager (`.card`, `.chip`, `.pill`, `.btn`, `.seg`, `.sem-*`, `.field`, `.fields`, `.check`). Aucune reprise du CSS de l'ancien outil ; ajouts CSS limités et préfixés `.bo-`.
- Collections (spec) : `boTaches` (id → `{nom, desc, creneau:'matin'|'apresmidi', ordre}`), `boAffectations` (lundi → `{cells:{[date]:{ids, mode:'echange'|'decale'}}}`), `boOrdres` (date → `{depuis, ordre:[collabId]}`), `boCalendrier` (date → `{etat:'ferme'|'ouvert', motif}`), `boJournal` (date → `{done:{[tacheId]:{at:'HH:MM'}}, vol:{[tacheId]:number}, cpt:{md, mf, ap}, note}`), sans champ `by`.
- `reglages.backoffice` (spec) : `{debut, parJour:1, seuil, pasDeSuite:true, lundiLundi:true, vendrediLundi:true, bureauxRythme:'semaine', migreLe?, source?}` ; les anciens champs `actif`, `depot`, `page`, `correspondance` restent tant que l'étape 4 n'est pas faite.
- Écrans visibles seulement si `reglages.backoffice.migreLe` est renseigné (fonction `boActif()`).
- Le manager (`moi()`) n'apparaît jamais dans la rotation ni dans les listes de l'écran Back office.
- Calendrier du back office : `ferieBO` (fériés de métropole et `boCalendrier`), jamais le territoire de Planifier.
- Un jour passé modifié (affectation ou calendrier) passe par une confirmation : « Ce jour est passé : modifier change l'historique et toute la file qui suit. »
- Textes de l'interface en français, sans tiret cadratin.
- Mise en ligne : `VERSION` de `sw.js` → `am-1.14.0`, chaque nouveau fichier dans `FICHIERS`, `npm run verifier` vert, commits terminés par les deux lignes `Co-Authored-By` / `Claude-Session`, travail sur la branche `fusion-bo-etape2-ecrans`, fast-forward de `main` après la relecture finale, puis republication des fichiers modifiés de l'artefact Mac `0037e63f-ab55-4da4-a4c6-e048ed1fb3ed`.

## Review Focus

1. Échange posé sur un jour, puis « Revenir à l'automatique » : la file redevient exactement celle d'avant, y compris les jours suivants (pas d'affectation vide `cells:{}` qui traîne et change le calcul). Test dans la tâche 2.
2. Fermer un jour à venir : l'aperçu annonce que les jours suivants glissent d'un cran avant validation ; rouvrir le jour rend la file d'origine. Test dans la tâche 2.
3. Absence répétée saisie dans le formulaire avec deux portions différentes : une seule portion est enregistrée (`portionDebut = portionFin`), sinon `absencesLe` et la rotation divergent. Test dans la tâche 4.
4. Saisie en masse d'un nom ambigu (« Léa » pour Léa Martin et Léa Bernard) ou d'une date sans année en janvier pour décembre précédent : erreur ligne par ligne, rien d'importé pour cette ligne ; règle des 60 jours de l'ancien outil pour l'année. Tests dans la tâche 4.
5. Deux appareils qui cochent la même journée : `boJournal` est fusionné en LWW par date, la dernière écriture de la journée gagne (limite acceptée, un seul utilisateur). Le code n'écrit jamais un journal partiel : toujours `{...journal existant, champ modifié}`. Test dans la tâche 3 (`basculerTache` garde `vol`, `cpt`, `note`).

---

### Task 1 : collections, réglages et accès au plan depuis l'interface

**Files :**
- Modify : `js/core/store.js` (`COLLECTIONS`), `js/core/defaults.js` (`DEFAUT_REGLAGES.backoffice`, nouveau `DEFAUT_TACHES_BO`)
- Create : `js/ui/bo.js`
- Modify : `js/ui/exemple.js`
- Test : `tests/core.test.mjs`

**Interfaces :**
- Consumes : `entreeRotation`, `calculerRotation` (`js/core/rotation.js`), `moi()`, `store`, `reglagesBO()` (`js/ui/ctx.js`).
- Produces :
  - `COLLECTIONS` étendu de `'boTaches','boAffectations','boOrdres','boCalendrier','boJournal'` ;
  - `DEFAUT_REGLAGES.backoffice` garde les 4 anciens champs et ajoute `debut:'', parJour:1, seuil:0, pasDeSuite:true, lundiLundi:true, vendrediLundi:true, bureauxRythme:'semaine'` ;
  - `DEFAUT_TACHES_BO` = les 4 tâches de l'ancien outil, mêmes ids et textes : `t_mails` « Traitement des mails » (matin, 1), `t_alertes` « Alertes de départs » (matin, 2), `t_perso` « Boîte mail personnel » (matin, 3), `t_appels` « Émission d'appels » (après-midi, 4), avec leurs `desc` (fixture l. 627-630) ;
  - dans `js/ui/bo.js` : `boActif(): boolean` ; `entreeBO(): object` (résultat d'`entreeRotation` sur le store) ; `planBO(from, to): {[date]: jour}` mis en cache par (`store` version, from, to), cache vidé à chaque `store.onChange` ; `tachesBO(): tache[]` triées par `ordre` ; `journalBO(date): {done:{}, vol:{}, cpt:{}, note:''}` ; `ecrireJournal(date, champs)` qui fait `store.put('boJournal', {...journalBO(date), ...champs, id: date})`.
  - `donneesExemple` : 5 collaborateurs avec `bo` (Thomas exclu, `ordre` 1 à 5, Léa Bernard avec `eviter:[0]`), `boTaches` = `DEFAUT_TACHES_BO`, `reglages.backoffice` avec `debut` = lundi de la semaine −4, `seuil:3`, `migreLe:'exemple'`, et un `boJournal` d'hier avec 2 tâches cochées, `vol`, `cpt`.

- [ ] **Step 1 : tests qui échouent** dans `tests/core.test.mjs` :
  - `emptyData contient les collections du back office` : `Object.keys(emptyData())` contient les 5 noms.
  - `merge fusionne boJournal élément par élément` : deux données avec `boJournal['2026-12-14']` à `_t` 1 et 2 → la version `_t` 2 gagne ; une date présente d'un seul côté est gardée.
  - `réglages back office par défaut` : `DEFAUT_REGLAGES.backoffice.parJour === 1`, `bureauxRythme === 'semaine'`, `correspondance` toujours là.
- [ ] **Step 2 : lancer** `node --test tests/core.test.mjs` → les 3 échouent.
- [ ] **Step 3 : implémenter** `COLLECTIONS`, `DEFAUT_REGLAGES.backoffice`, `DEFAUT_TACHES_BO`, puis `js/ui/bo.js` et l'exemple.
- [ ] **Step 4 : lancer** `npm test` → tout passe.
- [ ] **Step 5 : commit** `Back office : collections, réglages et accès au plan`.

### Task 2 : actions du Planning et leurs conséquences (cœur)

**Files :**
- Create : `js/core/boActions.js`
- Test : `tests/boActions.test.mjs` (réutilise `tests/etat-bo.mjs`)

**Interfaces :**
- Consumes : `calculerRotation`, `dutyIds`, `ferieBO` ; l'objet d'entrée d'`entreeRotation` (`{equipe, absenceDe, ferie, affectations, ordres, reglages}`).
- Produces :
  - `poserAffectation(affectations, date, ids|null, mode='echange') → {[lundi]: {cells}}` : nouvelle table complète ; `ids === null` retire la cellule et, si le lundi n'a plus de cellule, retire la clé du lundi.
  - `poserCalendrier(calendrier, date, etat|null, motif='') → nouvelle table` ; `etat === null` retire la date.
  - `consequences(entree, {date, jours=28, avant, apres}) → [{date, avant:[id], apres:[id]}]` : calcule `calculerRotation` de `date` à `date + jours - 1` avec l'entrée `avant` puis `apres` (chacun `{affectations?, ordres?, ferie?}` remplaçant le champ de l'entrée), garde les jours non fériés dont `dutyIds` diffère, limite 12 lignes comme l'original. Un jour devenu fermé apparaît avec `apres: []`.
  - `ordreBrouillon(ordres, ids, depuis) → table d'ordres` (clé `depuis`, `{depuis, ordre: ids}`).
  - `prochainsTours(plan) → {[collabId]: date}` : premier jour non férié où l'id est de service.
  - `estPasse(date, aujourdhui) → boolean`.

- [ ] **Step 1 : tests qui échouent** sur le scénario d'`etatInitial` de `tests/etat-bo.mjs` (5 personnes, parJour 1, lundi `2026-12-14`) :
  - `échange : la personne choisie passe, le titulaire reprend son prochain tour` : `consequences` d'un échange A→C le `2026-12-14` renvoie le 14 (`avant [A]`, `apres [C]`) et le jour où C devait passer (`avant [C]`, `apres [A]`), et rien d'autre.
  - `décalage : toute la suite glisse d'un cran` : même jour en mode `decale` → au moins 4 jours changés, dans l'ordre de la file.
  - `revenir à l'automatique rend la file d'origine` : `poserAffectation(poserAffectation({}, d, [C]), d, null)` → `{}` (clé du lundi retirée) et `calculerRotation` identique à la table vide sur 4 semaines.
  - `fermer un jour à venir fait glisser la suite, rouvrir rend l'origine` : `poserCalendrier({}, '2026-12-16', 'ferme', 'Décision de la direction')` → `consequences` liste le 16 avec `apres: []` et le 17 avec la personne prévue le 16 ; `poserCalendrier(table, '2026-12-16', null)` → `{}`.
  - `ouvrir un férié de métropole` : `'2026-12-25'` à `ouvert` → le 25 a une personne de service.
  - `ordre de passage à partir d'une date` : `ordreBrouillon({}, [E, D, C, B, A], '2026-12-21')` → la personne de service le 21 est E, les jours avant le 21 inchangés.
  - `prochainsTours` donne pour chaque personne la date de son premier tour sur 3 semaines.
- [ ] **Step 2 : lancer** `node --test tests/boActions.test.mjs` → échec (module absent).
- [ ] **Step 3 : implémenter** `js/core/boActions.js`.
- [ ] **Step 4 : lancer** `npm test` → tout passe.
- [ ] **Step 5 : test de mutation** : faire oublier à `poserAffectation` le retrait de la clé du lundi vide → le test « revenir à l'automatique » doit échouer ; remettre.
- [ ] **Step 6 : commit** `Back office : échanges, décalages, calendrier et ordre, avec conséquences`.

### Task 3 : équité, activité et liste du jour (cœur)

**Files :**
- Create : `js/core/boStats.js`
- Test : `tests/boStats.test.mjs`

**Interfaces :**
- Consumes : un plan de `calculerRotation`, l'équipe d'`entreeRotation`, `enRotation`, `dutyIds`.
- Produces :
  - `PERIODES_EQUITE(aujourdhui, debut)` → `{'4w', month, all}` avec `[from, to, libellé]` comme `vEquite` (fin = vendredi de la semaine en cours, `from` jamais avant `debut`).
  - `equite(plan, equipe) → [{id, bo, pres, abs, attendu}]` : relais = 0,5 par créneau, absence journée = 1, demi-journée = 0,5 d'absence et 0,5 de présence, `attendu = totalBo × pres / totalPres` ; personnes sans présence ni absence retirées.
  - `PERIODES_ACTIVITE(aujourdhui, debut)` → `{'4w','12w', month, all}` comme `vActivite`.
  - `activite(plan, journal, taches, {from, to}) → {jours, joursSaisis, completPct, cpt:{md, mf, ap}, totaux:{[tacheId]:{total, n}}, semaines:[{lundi, parTache:{[tacheId]:{s, n}}}], parCollab:{[id]:{n, t:{[tacheId]: moyenne}}}}` ; un jour en relais répartit le volume entre les deux personnes (`/ ids.length`), comme l'original.
  - `progression(journalDuJour, taches) → {n, total}`.
  - `basculerTache(journalDuJour, tacheId, coche, heure) → journal` : ajoute `done[tacheId] = {at: heure}` ou le retire, garde tous les autres champs.

- [ ] **Step 1 : tests qui échouent**, valeurs calculées à la main sur un plan écrit de 10 jours (2 semaines, 3 personnes, un relais A matin / B après-midi, une absence journée de C, une demi-journée de B) :
  - `équité : relais compté 0,5` : A `bo` = n + 0,5, B = m + 0,5.
  - `équité : part attendue proportionnelle à la présence` : valeurs exactes (`attendu` arrondi à 0,1 près dans l'assertion).
  - `équité : personne hors période retirée`.
  - `activité : moyenne sur les seuls jours saisis` et `relais réparti entre les deux personnes`.
  - `activité : programme complet` : 1 jour sur 4 avec toutes les tâches cochées → `completPct === 25`.
  - `basculerTache garde vol, cpt et note` (Review Focus 5).
  - `PERIODES_EQUITE ne commence jamais avant le début du back office`.
- [ ] **Step 2 : lancer** `node --test tests/boStats.test.mjs` → échec.
- [ ] **Step 3 : implémenter** `js/core/boStats.js`.
- [ ] **Step 4 : test de conformité** : dans `tests/rotation-conformite.test.mjs`, ajouter `équité identique à l'ancien outil sur 50 jeux aléatoires` : comparer `equite` sur le plan du nouveau moteur avec le calcul de `vEquite` refait sur le plan de l'ancien moteur (même formule, appliquée au `jours` renvoyé par `executerMoteur`), écart 0.
- [ ] **Step 5 : lancer** `npm test` → tout passe.
- [ ] **Step 6 : commit** `Back office : équité, activité et liste du jour`.

### Task 4 : absences répétées, sans fin et saisie en masse (cœur)

**Files :**
- Create : `js/core/saisieAbsences.js`
- Test : `tests/saisieAbsences.test.mjs`

**Interfaces :**
- Consumes : `TYPES_ABSENCE` (`js/core/defaults.js`), `finAbsence` (`js/core/equipe.js`), `dow`, `addDays`.
- Produces :
  - `absenceDuFormulaire(v) → absence | {erreur}` : `v` = champs du formulaire (`collab, type, du, au, portionDebut, portionFin, statut, note, heures, repete:'non'|'hebdo'|'quinzaine'|'mensuel', jours:string[], rang, jourMois, sansFin:'on'|undefined`). Règles : `repete !== 'non'` → `rec` (`hebdo` → `{freq:'hebdo', jours:[nombres], tous:1}`, `quinzaine` → `tous:2`, `mensuel` → `{freq:'mensuel', rang:Number, jour:Number}`), `portionFin = portionDebut`, `au` vide permis ; `sansFin` coché sans `rec` → `au:''`, `sansFin:true` ; hebdo sans jour coché → `{erreur:'Cochez au moins un jour.'}` ; `au < du` → `{erreur:'La date de fin est avant le début.'}`. Les nombres de `jours` sont stockés en nombres (point renvoyé de l'étape 1).
  - `analyserSaisieMasse(texte, {equipe, absences, aujourdhui}) → [{ligne, brut, collab?, du?, au?, type?, portion?, note?, err?, warn?, dup?}]` : port de `parseBulk` et de ses aides avec les types d'AgenceManager (`conge(s)|cp|vacances|ca` → `conges`, `rtt`, `maladie|arret|am` → `maladie`, `temps partiel|tp` → `tempspartiel`, `formation`, `autre`), type par défaut `conges`, portion par défaut `journee` ; recherche du collaborateur sur `prenom`, `prenom nom`, `nom` et initiales ; année absente : année en cours, +1 si la date tombe plus de 60 jours avant aujourd'hui ; doublon (même collab, du, au, portion, sans `rec`) → `dup`, `warn:'Déjà enregistrée, sera ignorée'` ; chevauchement → `warn:'Chevauche une absence déjà saisie'` ; passée → `warn:'Absence déjà passée'`.
  - `absencesDeSaisie(lignes) → absence[]` : lignes sans `err` ni `dup`, `statut:'validee'`, `portionDebut = portionFin = portion`.

- [ ] **Step 1 : tests qui échouent** :
  - `répétée : une seule portion gardée` (Review Focus 3) : `portionDebut:'apresmidi', portionFin:'matin', repete:'hebdo', jours:['2']` → `portionFin === 'apresmidi'`, `rec.jours` égal à `[2]` (nombres).
  - `une semaine sur deux` → `rec.tous === 2` ; `mensuel` → `{freq:'mensuel', rang:5, jour:4}`.
  - `sans fin` → `au === ''`, `sansFin === true`, et `absencesLe([a], '2028-01-03').length === 1`.
  - `hebdo sans jour` → erreur ; `fin avant début` → erreur.
  - `saisie en masse : tabulations, points-virgules, virgules et texte libre` : `"Marc\t12/01/2027\t16/01/2027\tcp"`, `"Carla;15/01/2027;rtt;matin"`, `"Sandra Koné 20/01/2027 au 22/01/2027 formation"` → 3 lignes valides avec les bons collab, dates, type, portion.
  - `nom ambigu` (Review Focus 4) : `"Léa 12/01/2027"` avec deux Léa → `err` contenant « plusieurs personnes » ; `"Léa B 12/01/2027"` → Léa Bernard.
  - `année devinée` : aujourd'hui `2026-12-13`, `"Marc 05/01"` → `2027-01-05` ; `"Marc 20/11"` → `2026-11-20` avec `warn:'Absence déjà passée'`.
  - `doublon ignoré`, `chevauchement signalé`, `ligne commentée (#) ignorée`.
- [ ] **Step 2 : lancer** `node --test tests/saisieAbsences.test.mjs` → échec.
- [ ] **Step 3 : implémenter** `js/core/saisieAbsences.js`.
- [ ] **Step 4 : lancer** `npm test` → tout passe.
- [ ] **Step 5 : commit** `Absences : formulaire répété ou sans fin, saisie en masse`.

### Task 5 : écran Back office, sous-vue Planning

**Files :**
- Create : `js/ui/views/backoffice.js` (en-tête, sous-onglets, Planning), `js/ui/formsBO.js` (fenêtres « Qui est de back office ? » et « Fermer / Ouvrir ce jour »), `js/ui/impressionBO.js` (PDF du mois)
- Modify : `js/app.js` (`VUES.backoffice`, `ONGLETS` après `equipe` seulement si `boActif()`, actions `bo-*`), `js/ui/dom.js` (`ICONES.backoffice`), `css/app.css` (`.bo-*`)
- Test : `tests-e2e/parcours.cjs`

**Interfaces :**
- Consumes : `boActif`, `planBO`, `entreeBO` (tâche 1) ; `poserAffectation`, `poserCalendrier`, `consequences`, `ordreBrouillon`, `prochainsTours`, `estPasse` (tâche 2) ; `joursARisque` (`js/core/bureaux.js`).
- Produces : route `#/backoffice` ; `ui.boSousVue` (`'planning'|'bureaux'|'equite'|'activite'`, sauvé dans `ui.vues`) ; `ui.boSemaine` (lundi affiché) ; actions `bo-sousvue`, `bo-semaine` (`data-delta`), `bo-jour` (`data-date`, ouvre la fenêtre), `bo-ordre-monter` / `bo-ordre-descendre` (`data-i`), `bo-ordre-appliquer`, `bo-ordre-annuler`, `bo-imprimer-mois`. Les sous-vues de la tâche 6 s'enregistrent dans `SOUS_VUES` exporté par `backoffice.js`.

Contenu, repris de l'original, avec les composants d'AgenceManager :
- Semaine : Mac 5 colonnes (`.sem-*`), iPhone liste par jour (même règle que Planning : `matchMedia('(max-width: 860px)')`). Par jour : de service matin et après-midi (relais affiché « Matin : A, Après-midi : B »), doublure (« avec X en doublure »), absents, férié ou jour fermé avec son motif, pastille « manuel » sur un jour forcé.
- Fenêtre d'un jour (`openCell` + `consequences`) : choix des personnes (radio si `parJour = 1`, cases sinon ; absents journée grisés), mode Échanger / Avancer et décaler la suite, aperçu des conséquences sur 4 semaines recalculé à chaque changement, « Revenir à l'automatique », et en bas « Fermer ce jour » ou « Ouvrir ce jour » (si férié de métropole ou fermé) avec motif prérempli « Décision de la direction » et son propre aperçu. Jour passé : confirmation (Global Constraints) avant d'enregistrer.
- Panneau « Ordre de passage » (`orderPanel`) : file au prochain jour ouvré, prochain tour de chacun, flèches haut et bas, dates barrées et nouvelles, « Appliquer à partir du » (date ≥ aujourd'hui).
- Panneau « Jours à risque (3 mois) » : `joursARisque` avec `seuil` des réglages, lien vers le jour.
- Bouton « PDF du mois » : `impressionBO.js` ouvre une fenêtre avec le tableau du mois (`monthPrintHtml`) et lance `print()` (AgenceManager n'a pas encore d'impression ; dans l'app Mac, si `window.open` est bloqué, repli sur une `iframe` cachée).

- [ ] **Step 1 : étapes e2e qui échouent** dans `tests-e2e/parcours.cjs` (données d'exemple chargées) :
  - `Mac : onglet Back office absent sans migration` : après `tout-effacer`, pas de lien `#/backoffice` dans `#nav`.
  - `Mac : Back office, semaine en 5 colonnes avec une personne par jour` : 5 colonnes, chaque jour ouvré non férié a un nom.
  - `Mac : échange sur un jour, aperçu puis Revenir à l'automatique` : ouvrir le lundi, choisir une autre personne, l'aperçu liste au moins 2 lignes, Enregistrer → pastille « manuel » ; rouvrir, « Revenir à l'automatique » → plus de pastille.
  - `Mac : fermer puis rouvrir un jour à venir` : jeudi prochain fermé avec motif, affiché « Décision de la direction », puis rouvert.
  - `Mac : ordre de passage, une flèche puis Annuler`.
- [ ] **Step 2 : lancer** `npm run verifier` → ces étapes échouent.
- [ ] **Step 3 : implémenter** les fichiers listés.
- [ ] **Step 4 : lancer** `npm run verifier` → tout passe, aucune erreur JavaScript.
- [ ] **Step 5 : capture** Mac et iPhone de la sous-vue Planning (`deviceScaleFactor: 1`), regardée avant de continuer.
- [ ] **Step 6 : commit** `Back office : écran Planning (échanges, calendrier, ordre, PDF)`.

### Task 6 : sous-vues Bureaux, Équité, Activité

**Files :**
- Create : `js/ui/views/boAnalyses.js` (Bureaux, Équité, Activité)
- Modify : `js/ui/views/backoffice.js` (`SOUS_VUES`), `js/ui/impressionBO.js` (PDF des bureaux du mois), `css/app.css`
- Test : `tests-e2e/parcours.cjs`

**Interfaces :**
- Consumes : `planBureaux`, `BUREAUX`, `effectifs` (`js/core/bureaux.js`) ; `equite`, `activite`, `PERIODES_EQUITE`, `PERIODES_ACTIVITE` (tâche 3) ; `planBO`, `journalBO`, `tachesBO` (tâche 1).
- Produces : `renderBureaux()`, `renderEquite()`, `renderActivite()` ; actions `bo-periode-equite`, `bo-periode-activite` (`data-v`), `bo-imprimer-bureaux`.

Contenu : Bureaux = plan SVG de la semaine (coordonnées de `BUREAUX`), tableau jour par bureau, effectif du jour ; plan calculé depuis le lundi de `min(debut, semaine affichée)` (contrainte notée à l'étape 1). Équité = tableau collaborateur, jours de back office avec barre, jours présents, part attendue, écart, absences, et la phrase d'explication de l'original. Activité = tuiles (jours saisis, M-déb moyen, M-fin moyen, programme complet, total par tâche), barres SVG par semaine et par tâche (`barChart`), tableau par collaborateur, texte vide si rien n'est saisi.

- [ ] **Step 1 : étapes e2e qui échouent** : `Mac : sous-vues Bureaux, Équité, Activité sans erreur` (chaque sous-vue a son titre, Équité a 5 lignes, Activité montre « Jours saisis » ≥ 1 grâce au journal d'exemple, Bureaux contient un `svg`).
- [ ] **Step 2 : lancer** `npm run verifier` → échec.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : lancer** `npm run verifier` → tout passe.
- [ ] **Step 5 : commit** `Back office : bureaux, équité et activité`.

### Task 7 : Aujourd'hui, fiche collaborateur et formulaire d'absence

**Files :**
- Create : `js/ui/views/carteBO.js`
- Modify : `js/ui/views/aujourdhui.js` (carte), `js/ui/forms.js` (`ouvrirCollab` section Back office ; `ouvrirAbsence` répétition, sans fin ; nouvelle `ouvrirSaisieMasse`), `js/app.js` (actions `bo-cocher`, `bo-volume`, `bo-compteur`, `bo-note` via `data-change`, `saisie-masse`), `js/ui/views/equipe.js` (bouton « Saisie en masse »), et les lectures `(a.au || a.du)` remplacées par `finAbsence(a)` : `js/ui/views/equipe.js` l. 87-89, `js/ui/views/aujourdhui.js` l. 36, `js/ui/views/planifier.js` l. 357, `js/app.js` l. 503, `js/core/ics.js` l. 57 (répétées et sans fin : voir Step 1)
- Test : `tests-e2e/parcours.cjs`, `tests/core.test.mjs` (ics)

**Interfaces :**
- Consumes : `planBO`, `journalBO`, `ecrireJournal`, `tachesBO`, `boActif` (tâche 1) ; `basculerTache`, `progression` (tâche 3) ; `absenceDuFormulaire`, `analyserSaisieMasse`, `absencesDeSaisie` (tâche 4) ; `finAbsence`.
- Produces : `carteBO(date) → html` (vide si `!boActif()`) ; `ouvrirSaisieMasse()`.

Contenu :
- Carte « Back office du jour » (si `boActif()`) : de service aujourd'hui et demain (ou « Jour férié : … » / « Jour fermé : … »), tâches du matin puis de l'après-midi à cocher avec heure, volume par tâche, compteurs M-déb, M-fin, App., note, barre `n/total`. Le manager peut tout saisir, y compris un jour passé via le Planning (pas de restriction `canTick` : un seul utilisateur).
- Fiche collaborateur, section « Back office » (si `boActif()`, et jamais sur la fiche de `moi()`) : « Dans la rotation » (case), ordre (nombre), jours à éviter (5 cases lun.-ven.), entrée et sortie de rotation (dates), doublure (tuteur parmi l'équipe en rotation, jusqu'au). Enregistre `bo` complet ; décocher « Dans la rotation » met `bo.rotation = false` sans supprimer `bo`. Une fiche sans `bo` affiche « Ajouter à la rotation ».
- Formulaire d'absence : « Se répète » (Non, Chaque semaine, Une semaine sur deux, Chaque mois), jours lun.-ven. ou rang + jour selon le choix, case « Sans date de fin » ; si répétée, un seul champ « Portion » ; « Au » devient facultatif quand répétée ou sans fin. Enregistrement par `absenceDuFormulaire`, message d'erreur en toast. Toujours disponible, même sans migration (Présence et Planifier en profitent déjà).
- Saisie en masse : zone de texte, aperçu ligne par ligne (OK, avertissement, erreur), « Importer n absence(s) », exemple de format affiché.

- [ ] **Step 1 : tests unitaires qui échouent** dans `tests/core.test.mjs` (`buildIcs` reçoit une nouvelle option `fin`, l'horizon d'export, passée par `exporterIcs` de `js/app.js`) :
  - `ics : une absence sans fin s'arrête à l'horizon` : `{du:'2026-12-14', au:'', sansFin:true}` avec `fin:'2027-02-07'` → un seul évènement, `DTEND;VALUE=DATE:20270208`.
  - `ics : une absence répétée exporte un évènement par jour` : chaque mercredi à partir du `2026-12-16`, `fin:'2027-01-06'` → 4 évènements (16, 23, 30 déc., 6 janv.), UID distincts (`abs-<id>-<date>`).
- [ ] **Step 2 : étapes e2e qui échouent** :
  - `Mac : carte Back office du jour, cocher une tâche puis recharger` : case cochée gardée après rechargement, compteur M-déb saisi gardé.
  - `Mac : fiche collaborateur, jour à éviter puis Enregistrer` : la fiche rouverte garde le lundi coché.
  - `Mac : absence chaque mercredi après-midi sans date de fin` : visible dans l'onglet Absences d'Équipe avec la mention de répétition.
  - `Mac : saisie en masse de 2 lignes dont 1 en erreur` : l'aperçu montre 1 OK et 1 erreur, Importer crée 1 absence.
- [ ] **Step 3 : lancer** `npm test` puis `npm run verifier` → échecs attendus.
- [ ] **Step 4 : implémenter.**
- [ ] **Step 5 : lancer** `npm run verifier` → tout passe.
- [ ] **Step 6 : commit** `Back office : carte du jour, fiche, absences répétées et saisie en masse`.

### Task 8 : Réglages → Back office, iPhone et mise en ligne

**Files :**
- Modify : `js/ui/views/reglages.js` (`sectionBO`), `js/app.js` (changements `bo-reglage`, `bo-tache-*`, `bo-cal-retirer`), `sw.js`, `README.md`, `tests-e2e/parcours.cjs`
- Test : `tests-e2e/parcours.cjs`

**Interfaces :**
- Consumes : `boActif`, `tachesBO` (tâche 1) ; `poserCalendrier` (tâche 2) ; `DEFAUT_TACHES_BO`.
- Produces : section Réglages « Back office ».

Contenu :
- Sans migration : la section actuelle « Outil back office » (lien externe) reste telle quelle, plus une ligne « Reprendre les données du back office » avec un bouton désactivé et la mention « disponible à la prochaine version ».
- Avec migration : tâches (nom, description, créneau, ordre, ajouter, supprimer avec Annuler), nombre de personnes par jour (1 ou 2), seuil d'effectif, les 3 règles souples (cases), rythme des bureaux (`semaine` / `jour`), date de début, liste des exceptions de calendrier (date, fermé/ouvert, motif, retirer avec Annuler).

- [ ] **Step 1 : étapes e2e qui échouent** :
  - `Mac : Réglages, passer à 2 personnes par jour` : le Planning back office affiche 2 noms le lundi.
  - `Mac : Réglages, exception de calendrier listée puis retirée`.
  - `iPhone : Back office en liste par jour, sous-vues sans erreur`.
  - `iPhone : carte Back office du jour visible dans Aujourd'hui`.
- [ ] **Step 2 : lancer** `npm run verifier` → échecs attendus.
- [ ] **Step 3 : implémenter** Réglages ; `sw.js` en `am-1.14.0` avec `js/ui/bo.js`, `js/ui/views/backoffice.js`, `js/ui/views/boAnalyses.js`, `js/ui/views/carteBO.js`, `js/ui/formsBO.js`, `js/ui/impressionBO.js`, `js/core/boActions.js`, `js/core/boStats.js`, `js/core/saisieAbsences.js` dans `FICHIERS` ; README : section « Fusion du back office : état » mise à jour (étape 2 livrée, écrans masqués jusqu'à la migration).
- [ ] **Step 4 : lancer** `npm run verifier` → tests unitaires, cache et parcours e2e tous verts.
- [ ] **Step 5 : commit** `Version 1.14.0 : écrans du back office (masqués jusqu'à la migration)`.
- [ ] **Step 6 : relecture finale** de la branche par un sous-agent (modèle le plus capable), corrections commitées, `npm run verifier` vert.
- [ ] **Step 7 : mise en ligne** : fast-forward de `main`, envoi, CI verte (`gh run watch`), republication des fichiers modifiés et ajoutés de l'artefact Mac (jamais les vendors).
