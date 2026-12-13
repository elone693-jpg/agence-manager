# Fusion de « Rotation back office » dans AgenceManager

Date : 13 décembre 2026. Statut : conception à valider (relue par un constructeur, questions tranchées).

## Intention

Le manager utilise seul deux outils :

- AgenceManager (`elone693-jpg/agence-manager`) : tâches, absences, obligations, doubles écoutes, entretiens ;
- Rotation back office (`elone693-jpg/rotation-back-office`) : qui est de back office chaque jour, bureaux, liste du jour.

Chacun a sa liste d'équipe, ses absences, son dépôt de données privé et sa clé GitHub. Les absences et l'équipe sont saisies deux fois. AgenceManager lit déjà le back office (absences et personne de service), grâce à une table de correspondance et en exécutant le moteur de la page publiée du back office dans un Worker (`js/bo/`).

But : une seule application, AgenceManager, qui fait tout ce que fait le back office. Une seule saisie, une seule synchro. À la fin, l'ancien site est fermé.

Seul le manager ouvre ces outils (confirmé). Aucune séparation de droits n'est nécessaire.

## Objectifs

1. Toutes les fonctions utiles du back office existent dans AgenceManager, sur Mac et iPhone.
2. Une seule équipe, une seule liste d'absences : les absences comptent à la fois pour la rotation et pour la planification managériale.
3. La rotation calculée après fusion est identique à l'ancienne sur l'historique et les 6 mois à venir, sauf écarts expliqués et acceptés.
4. Reprise complète des données du back office (historique compris) en une opération, avec aperçu avant d'appliquer.
5. Le rappel par mail de 17 h continue de fonctionner, depuis les données d'AgenceManager.

## Non-objectifs

- Comptes multiples, droits par collaborateur, vue « Mon planning » d'un collaborateur.
- Liaison aux comptes claude.ai (`liens`, `compte`) : abandonnée.
- Copie manuelle iCloud du back office : AgenceManager a sa propre sauvegarde.
- Refonte des règles de rotation : on reproduit, on n'améliore pas pendant la fusion.

## Anti-objectifs (échec même si « ça marche »)

- Un jour passé dont la personne de back office change après migration.
- Une absence comptée deux fois ou perdue (le manager a pu saisir la même dans les deux outils).
- Une période où ni l'ancien outil ni le nouveau ne permet de gérer la rotation.
- Perte de l'historique du journal (cases cochées, volumes, compteurs de mails).

## Contraintes

- JavaScript vanilla, modules ES, sans dépendance ni outil de build (règle du projet). Cœur pur dans `js/core/` testé avec `node --test`, interface dans `js/ui/`.
- Store existant : `{col:{id:{..., _t, _del}}}`, fusion LWW par élément. `reglages` fusionné champ par champ (`_tf`).
- PWA : `VERSION` de `sw.js` change à chaque mise en ligne, `FICHIERS` liste chaque fichier (contrôlé par `scripts/verifier-cache.mjs` en CI).
- App Mac installée depuis Claude (artefact `0037e63f-…`) : republier les fichiers modifiés à chaque mise en ligne.
- Parcours Playwright (`tests-e2e/parcours.cjs`) à étendre pour chaque nouvel écran, Mac et iPhone.
- Données du back office lues avec la clé déjà configurée dans AgenceManager (`reglages.backoffice.depot`), jamais par le développeur.

## Approches envisagées

- **A. Portage complet par étapes (retenue).** La logique et les écrans du back office sont réécrits dans l'architecture d'AgenceManager, la conformité est vérifiée en comparant ancien et nouveau moteur. Coût : le plus élevé. Gain : un seul code testé, un style, une synchro.
- **B. Embarquer la page du back office dans un écran avec un traducteur de données.** Rapide, mais deux codes, deux styles, et un traducteur fragile dans les deux sens. Écartée.
- **C. Unifier d'abord les données, écrans du back office figés en lecture seule.** Écartée : période d'usage dégradée.

Choix du manager : A.

## Ce qui est repris, et où

| Back office (onglet) | Dans AgenceManager |
|---|---|
| Planning : semaine, qui est de back office, relais, doublure, échanges et décalages, ordre de passage, conséquences d'un changement, PDF du mois | Nouvel écran « Back office », sous-vue Planning |
| Bureaux : rotation des bureaux, plan, PDF | Écran Back office, sous-vue Bureaux |
| Équité | Écran Back office, sous-vue Équité |
| Activité : volumes, compteurs mails et appels, graphiques | Écran Back office, sous-vue Activité |
| Équipe : ordre, jours à éviter, doublure, dates d'entrée en rotation, couleur | Fiche collaborateur d'AgenceManager, section « Back office » |
| Absences : saisie en masse, absences répétées, jours à risque sur 3 mois | Écran Équipe / absences d'AgenceManager (répétition et saisie en masse) ; jours à risque dans l'écran Back office |
| Mon planning (liste du jour à cocher, compteurs) | Carte « Back office du jour » dans Aujourd'hui (la liste et les compteurs du jour) |
| Tâches et réglages | Réglages → section Back office (liste des tâches, nombre par jour, seuil d'effectif, règles souples, rythme des bureaux) |
| Rappel par mail de 17 h | `scripts/rappel.mjs` dans le dépôt AgenceManager, lisant `donnees.json` d'AgenceManager |

Ce qui n'est pas repris : vue « Mon planning » d'un collaborateur, liaison aux comptes claude.ai, copie iCloud.

## Modèle de données

### Collaborateurs (`collabs`)

Champ ajouté `bo` (absent = hors rotation) :

```
bo: { rotation: true, ordre: 3, eviter: [0, 4], debut: '', fin: '', couleur: 2,
      doublure: { tuteur: '<collabId>', jusqu: 'AAAA-MM-JJ' } }
```

`debut`/`fin` : dates d'entrée et de sortie de la rotation (indépendantes de l'entrée dans l'agence). Le manager (`reglages.moi`) n'est jamais dans la rotation.

### Absences (`absences`)

On garde le format d'AgenceManager (`du`, `au`, `portionDebut`, `portionFin`, `type`, `statut`). Ajouts :

- `rec` optionnel, même forme que le back office : `{freq:'hebdo', jours:[0-4], tous:1|2}` ou `{freq:'mensuel', rang:1-5, jour:0-4}` ; `au` vide = sans fin. `absencesLe` (`js/core/equipe.js`) en tient compte partout : Présence, Planifier, rotation, jours à risque.
- `portion` d'une absence répétée : une seule portion (`journee`, `matin`, `apresmidi`), stockée dans `portionDebut` et `portionFin`.

Règle de comptage pour la rotation : une absence compte si son type a `absent: true` et qu'elle est validée (décision du manager du 13 déc. : une demande en cours ne retire personne d'un tour). Le télétravail ne compte pas. Avant la date de reprise (`reglages.backoffice.coupure`), seules les absences venues du back office (`origine: 'bo-migration'`) comptent : le passé reste celui de l'ancien outil.

### Nouvelles collections

| Collection | Clé | Contenu (repris du back office) |
|---|---|---|
| `boTaches` | id | `nom`, `desc`, `creneau` (`matin`/`apresmidi`), `ordre` |
| `boAffectations` | lundi `AAAA-MM-JJ` | `cells[date] = {ids:[collabId], mode:'echange'|'decale'}` |
| `boOrdres` | date | `{depuis, ordre:[collabId]}` |
| `boCalendrier` | date | `{etat:'ferme'|'ouvert', motif}` : décision de la direction |
| `boJournal` | date | `done[tacheId] = {at:'HH:MM'}`, `vol[tacheId]`, `cpt {md, mf}`, `note` |

Le champ `by` du journal (compte claude.ai) n'est pas repris.

### Réglages

`reglages.backoffice` devient :

```
{ debut, parJour: 1, seuil, pasDeSuite: true, lundiLundi: true, vendrediLundi: true,
  bureauxRythme: 'semaine', migreLe?: 'AAAA-MM-JJTHH:MM', source?: {depot, sha} }
```

Les anciens champs (`actif`, `depot`, `page`, `correspondance`) servent seulement à la migration, puis sont retirés.

## Moteur de rotation (`js/core/rotation.js`)

Réécriture fidèle de `compute(from, to)` de l'ancien `index.html` (lignes 864-930 environ), en fonction pure :

```
calculerRotation({ from, to, equipe, absenceDe(collab, date, creneau), ferie(date) → nom ou '',
                   affectations, ordres, reglages }) → { [date]: jour }
```

`jour` garde la même forme qu'avant (`matin`, `apresmidi`, `relais`, `manual`, `subFor`, `swapWith`, `doublure`, `evite`, `absents`, `present`, `short`, `queue`, `rebased`, `ferie`), pour que les écrans et le rappel s'écrivent comme dans l'original.

Fidélité exigée : file d'attente, rebasage par `ordres`, échange (titulaire en fin de file, reprend le prochain tour du remplaçant), décalage, règles souples (jours à éviter, pas deux de suite, lundi après lundi, lundi après vendredi), relais matin / après-midi, doublure, `parJour` > 1.

Sont aussi portés : `effMap` / jours à risque, `deskPlan` (bureaux), calculs d'équité et d'activité, `parseBulk` (saisie en masse).

### Calendrier du back office (décision du manager)

L'agence travaille les fériés propres à la Guadeloupe et les jours chômés d'usage. La rotation garde donc le calendrier de l'ancien outil : fériés de métropole seulement (11 jours, Pâques, Ascension et Pentecôte calculés), indépendamment du territoire réglé pour la planification managériale.

Le manager peut corriger à la main, en cas de décision de la direction :

- nouvelle collection `boCalendrier`, clé = date : `{ etat: 'ferme' | 'ouvert', motif }` ;
- `ferme` : jour non travaillé pour la rotation (personne de back office, la file ne bouge pas, comme un férié) ;
- `ouvert` : jour férié de métropole travaillé exceptionnellement (rotation normale ce jour-là) ;
- saisie depuis le Planning back office (toucher un jour : « Fermer ce jour » / « Ouvrir ce jour », motif facultatif, prérempli « Décision de la direction ») et liste dans Réglages → Back office ;
- un jour `ferme` à venir fait passer les jours suivants d'un cran : l'aperçu des conséquences (comme pour un échange) le montre avant de valider ;
- un jour passé peut être modifié, avec un avertissement : cela change l'historique et toute la file qui suit.

La planification managériale (Planifier, Présence) garde son propre calendrier (`TERRITOIRES`, `USAGES`) ; les exceptions `boCalendrier` ne s'y appliquent pas (choix du constructeur).

Avec le même calendrier et le même moteur, le contrôle de conformité doit donner zéro écart. Tout écart est un défaut du portage, sauf ceux causés par la déduplication d'absences, listés avec leur cause.

## Règle de non-modification du passé

Les jours antérieurs à la bascule doivent rester identiques. Le contrôle de conformité le vérifie avant « Appliquer » : un écart passé bloque l'application (« Appliquer » grisé, liste des jours et des causes). Les écarts futurs sont affichés et demandent une seule case « J'ai vu ces écarts » (choix du constructeur).

Le manager ne prend pas de tours de back office : la règle « le manager n'est jamais dans la rotation » ne change rien au résultat.

## Migration (Réglages → Back office → « Reprendre les données du back office »)

1. Lecture du dernier `donnees.json` du dépôt du back office (code de lecture existant dans `js/ui/ctx.js`, `actualiserBO`).
2. Équipe : chaque membre du back office est associé à un collaborateur d'AgenceManager via `correspondance` existante ; sans correspondance, le manager choisit dans l'aperçu « associer à… » ou « créer ». Les champs du back office vont dans `bo`.
3. Absences : converties (`TYPES_BO` de `js/core/backoffice.js` pour les types, portion vers `portionDebut`/`portionFin`, `rec` repris, statut `validee`). Doublons : si une absence d'AgenceManager qui compte (type `absent: true`, validée) couvre tous les jours et créneaux de celle du back office pour la même personne, celle d'AgenceManager est gardée ; celle du back office est enregistrée avec `doublon: <id>`, masquée partout et utilisée seulement pour les jours passés (décision du 14 déc.). Sinon (télétravail, absence refusée, couverture partielle) celle du back office est importée ; les chevauchements sont listés dans l'aperçu (choix du constructeur).
4. `taches`, `affectations`, `ordres`, `journal`, `reglages` : copiés avec les identifiants de collaborateurs traduits.
5. Contrôle de conformité, affiché dans l'aperçu : ancien moteur (exécuté comme aujourd'hui dans le Worker, sur les données d'origine) contre nouveau moteur (sur les données migrées), du début du back office à aujourd'hui + 6 mois, jour par jour et créneau par créneau. Résultat : « 412 jours identiques, 3 différences » avec la liste et la cause probable (férié local, absence fusionnée…).
6. Bouton « Appliquer » : écrit tout en une fois et note `migreLe`. Chaque élément créé porte `origine: 'bo-migration'` ; les champs `bo` ajoutés aux fiches existantes sont listés dans `reglages.backoffice.migration`. « Annuler la migration » (Réglages, tant que le manager n'a rien modifié dans le back office fusionné) supprime ces éléments et retire ces champs, sans toucher au reste du store (choix du constructeur : une sauvegarde restaurée perdrait contre les versions plus récentes des autres appareils, la fusion étant LWW).
7. Le dépôt du back office n'est jamais modifié : il reste l'archive et permet de recommencer.

Relancer la migration n'est possible qu'avant la bascule : annuler puis reprendre. Après la bascule (première modification de données `bo*` dans AgenceManager), le bouton disparaît (choix du constructeur).

## Écrans

- **Navigation** : nouvel écran « Back office » (route `#/backoffice`) avec quatre sous-vues : Planning, Bureaux, Équité, Activité. Sur iPhone, Planning ouvre en vue semaine, comme Planning et Planifier.
- **Planning back office** : semaine (Mac : 5 colonnes, iPhone : liste), qui est de service matin et après-midi, relais, doublure, absents, fériés. Toucher un jour ouvre le choix échange / décalage avec l'aperçu des conséquences (port de `openCell` et `consequences`). Panneau « Ordre de passage à partir du… ». PDF du mois (impression navigateur).
- **Aujourd'hui** : carte « Back office du jour » : qui est de service aujourd'hui et demain, liste des tâches à cocher, volumes, compteurs de mails début et fin de journée, note.
- **Fiche collaborateur** : section Back office (dans la rotation, ordre, jours à éviter, entrée et sortie de rotation, doublure).
- **Absences** : champ « Se répète » (hebdo, une semaine sur deux, mensuel par rang) et saisie en masse (coller un tableau).
- **Planifier** : `serviceBO` et `absencesBO` de `js/ui/ctx.js` sont remplacés par le moteur interne ; « Éviter les jours de back office » fonctionne sans lien externe.
- **Exceptions de calendrier** : « Fermer ce jour » / « Ouvrir ce jour » dans le Planning back office, liste dans Réglages → Back office.

Style : composants et classes CSS existants d'AgenceManager (cartes, puces, `.sem-*`), pas de reprise du CSS de l'ancien outil.

## Rappel par mail de 17 h

`scripts/rappel.mjs` est porté dans AgenceManager. Il lit `donnees.json` du dépôt de données d'AgenceManager avec `gh` et importe `js/core/rotation.js` directement (cœur pur, utilisable dans Node). Même sortie JSON `{envoyer, sujet, texte}`. La tâche planifiée de l'app Claude sur le Mac (`rappel-back-office`) doit être modifiée par le manager pour lancer le nouveau script : instructions fournies dans le README.

## Étapes de livraison

Chaque étape est mise en ligne séparément ; l'ancien outil reste l'outil de saisie jusqu'à l'étape 4.

1. **Cœur** : `rotation.js` et ses calculs, absences répétées dans `absencesLe`, tests portés de `tests/rotation.test.mjs` (342 lignes) et test de conformité contre l'ancien moteur (`tests/fixtures/rotation-back-office.html`). Aucun changement visible.
2. **Écrans** : Back office (Planning, Bureaux, Équité, Activité), carte du jour, fiche et absences enrichies. Masqués tant que la migration n'est pas faite (lien « Reprendre les données du back office » à la place).
3. **Migration** : aperçu, contrôle de conformité, application, annulation.
4. **Bascule** : le manager migre ; Planifier passe sur le moteur interne ; le lien externe et `js/bo/` sont désactivés (pas encore supprimés).
5. **Fin** : rappel porté, README, puis après accord du manager : page de l'ancien site remplacée par un renvoi vers AgenceManager, suppression de `js/bo/`.

## Ce qui est laissé au constructeur

Découpage en fichiers des écrans, forme exacte des sous-onglets, graphiques d'Activité (SVG simple comme l'original), noms des fonctions, ordre interne des étapes 1 et 2, rédaction des textes d'aperçu.

## Décisions du manager (13 déc.)

- Seul le manager utilise les outils.
- Approche A, portage complet par étapes.
- L'agence travaille les fériés locaux ; le manager peut fermer ou ouvrir un jour à la main sur décision de la direction.
- Le manager ne prend pas de tours de back office.
