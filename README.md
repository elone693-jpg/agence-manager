# AgenceManager

Outil personnel de pilotage pour un manager d'agence : planning de la semaine, tâches, absences et présence de l'équipe, échéancier des obligations managériales, dictée depuis l'Apple Watch. Application web installable (iPhone et Mac), sans serveur et sans compte supplémentaire.

**Adresse : https://elone693-jpg.github.io/agence-manager/**

Ce dépôt public ne contient que le code. Les données sont dans un dépôt privé distinct.

## Fonctions

- **Aujourd'hui** : agenda du jour et de demain, éléments à traiter (retards, dictées à valider, obligations, jours en sous-effectif), absents, objectifs du mois par catégorie, mémos.
- **Planning** : semaine en grille horaire (vue jour sur iPhone), jours fériés, absents en tête de colonne, tâches répétées (hebdo, 2 semaines, mensuelle), conflits signalés en rouge (chevauchement ou collaborateur absent). Clic dans la grille pour créer.
- **Tâches** : à venir, en retard, sans date, terminées ; filtres par catégorie et recherche.
- **Équipe** : grille de présence sur 3 semaines (demi-journées, télétravail compté présent, seuil minimum), fiches collaborateurs, absences (demandées, validées), compteur de formation DDA.
- **Obligations** : échéancier par collaborateur (entretien de parcours professionnel, entretien annuel, double écoute…) et pour l'agence (reporting, visas, conformité). Le bouton *Planifier* propose le premier créneau libre hors absences. Règles modifiables.
- **Saisie en langage naturel** (champ du haut ou bouton + sur iPhone), avec aperçu avant validation : « Double écoute avec Marc mardi 14 h », « Carla en congés du 2 au 6 novembre », « Rappelle-moi de valider les visas », « Mémo : … ».
- **Export Calendrier** (.ics) pour l'app Calendrier de l'iPhone, du Mac et de la montre.

## Apparence

Bandeau turquoise, onglets en pastilles, police Nunito Sans, mode sombre turquoise nuit, d'après la charte de l'outil « Suivi des affaires » ([`docs/charte-design.md`](docs/charte-design.md) ; choix propres à cette app dans [`docs/decisions-design.md`](docs/decisions-design.md)). Les objectifs du mois s'affichent en 3D sur Aujourd'hui (Three.js, copie locale dans `js/vendor/`, chargé à la demande) et une célébration salue un objectif atteint par une action de l'utilisateur. Animations coupées si l'appareil demande moins de mouvement.

## Application Mac

La même page est publiée comme artefact Claude (« AgenceManager », privé), à installer depuis l’app Claude sur le Mac par « Installer l’app » : elle a alors sa fenêtre, son icône dans le Dock et ses menus (⌘1 à ⌘7, ⌘N), comme « Suivi des affaires ».

- Le cadre des artefacts bloque le réseau vers GitHub. Dans l’app installée, une fois l’accès au Mac autorisé (bouton d’état de la synchro, ou Réglages › Application Mac), ces appels passent par `curl` : synchro, back office et calendrier marchent comme sur le site (`js/ui/bureau.js`).
- L’app tient une copie des données dans `~/Library/Application Support/AgenceManager/donnees.json` (sans la clé de synchro) et enregistre les exports dans Téléchargements.
- Ses données sont celles de la fenêtre de l’app : on les reprend du site ou de l’iPhone par le jumelage.
- Sur le site, ce module ne fait rien.
- Pour republier l’artefact après une modification : republier les fichiers `index.html`, `manifest.webmanifest`, `css/`, `js/` et `icons/` (pas `sw.js`). Capacités déclarées : `desktop`, `dictation`, `sample` (consignes de planification lues par Claude, `js/ui/ia.js`).

## Analyse des dictées

Entièrement locale (`js/core/voix.js`) : aucun texte n'est envoyé à un service d'IA. Ce qui n'est pas certain n'est jamais deviné et part dans **À valider** : prénom porté par deux personnes, personne hors équipe, date récemment passée. Un clic sur le bon collaborateur suffit ensuite.

Reconnu : aujourd'hui, demain, après-demain, jours de la semaine (« mardi » = le prochain mardi), « mardi de la semaine prochaine », « le 26 », « le 3 novembre », « 05/11 », « dans 3 jours », « dans 2 heures », « fin de semaine », matin / après-midi / midi / soir, « 14 h 30 », « de 10 h à 12 h », « pendant 30 minutes ». « À 2 h » au bureau = 14 h. Mots-clés des catégories modifiables dans Réglages.

## Synchronisation Mac ↔ iPhone ↔ Apple Watch

Les données sont gardées sur chaque appareil et fusionnées dans un fichier `donnees.json` d'un dépôt GitHub **privé** (élément par élément, la modification la plus récente gagne, les suppressions se propagent). La synchro a lieu à l'ouverture, au retour sur l'app, chaque minute tant qu'elle est affichée et 2 s après une modification.

Chaque appareil fonctionne seul, même hors ligne, et se synchronise automatiquement dès qu'il est en ligne.

Mise en place (Réglages → Synchronisation) :
1. **Premier appareil (le Mac)** : créer un dépôt privé (ex. `agence-manager-donnees`, sans accent) et une clé « fine-grained » limitée à ce dépôt (**Contents** et **Issues** en *Read and write*, **Gists** pour le calendrier), puis les saisir dans *Première mise en place*.
2. **Autres appareils (iPhone)** : sur le Mac, *Connecter un autre appareil* affiche un QR code ; dans l'app installée sur l'iPhone, *Scanner le code du Mac*. Aucune clé à taper. Si l'appareil contenait déjà des données (exemple), l'app propose de les remplacer par les données synchronisées.

Le QR code contient la clé d'accès : ne pas le montrer. Il ouvre une adresse dont le code est retiré aussitôt, et dont la partie après « # » n'est jamais envoyée au serveur qui héberge l'app.

**Dictée depuis la montre** : un Raccourci Apple (*Dicter le texte* puis *Obtenir le contenu de l'URL* en POST sur `https://api.github.com/repos/<compte>/<dépôt>/issues`, corps `{"title": "Dictée", "body": <texte>}`) dépose la phrase dans le dépôt. L'app la récupère à la synchro suivante, l'analyse puis ferme l'issue. Les étapes détaillées sont affichées dans Réglages.

## Planification des moments managériaux

Écran **Planifier** : pour un mois donné, une double écoute et un entretien mensuel sont proposés pour chaque collaborateur concerné, puis créés en un clic après ajustement éventuel (date, heure, retrait).

Ordre de préférence : les N premiers jours ouvrés du mois (10 par défaut) sans back office, puis le reste du mois, puis les jours de back office en dernier recours. Jamais pendant une absence (journée ou demi-journée, absences demandées comprises), ni sur un rendez-vous du manager (tâches et rendez-vous importés de l'iPhone). Au plus N moments par jour (3 par défaut). La double écoute et l'entretien d'une même personne tombent des jours différents quand c'est possible. Un moment déjà prévu dans le mois n'est pas reproposé.

**Vos congés** : votre fiche (Réglages → Profil, détectée d'après un poste « directeur » ou « manager ») est le manager qui mène ces moments. Ses absences, journée ou demi-journée, bloquent les dates proposées, sont signalées en conflit dans le formulaire d'une tâche et écartent les créneaux proposés par « Planifier » dans Obligations. Elle apparaît en tête de la grille de présence sans compter dans l'effectif. Ajout rapide depuis l'écran Planifier (« + Ajouter un congé »).

**Replanification** : quand une absence (d'un collaborateur, saisie ici ou dans le back office, ou la vôtre) tombe sur un moment prévu, il apparaît dans « À replanifier » (écran Planifier et Aujourd'hui), avec une autre date proposée et un bouton *Déplacer*.

## Lien avec l'outil back office

Réglages → **Outil back office** : AgenceManager lit en lecture seule le fichier `donnees.json` du dépôt privé `rotation-back-office-donnees` (la clé d'accès doit inclure ce dépôt, *Contents* en lecture).
- **Absences** du back office, récurrences comprises (temps partiel…), reprises partout : présence, conflits, créneaux libres, planificateur. Elles se modifient dans l'outil back office.
- **Jours de back office** : calculés par le moteur de rotation du back office lui-même (sa page publiée, relue chaque jour), exécuté dans un Worker isolé. Une règle de rotation modifiée là-bas est prise en compte sans rien changer ici. Repère « BO » dans la grille de présence.
- **Correspondance des collaborateurs** : proposée automatiquement (prénom, nom, orthographe voisine signalée « à vérifier »), modifiable. Un collaborateur non relié n'apporte ni absence ni jour de back office.

## Fusion du back office dans AgenceManager : état

Conception : `docs/superpowers/specs/2026-12-13-fusion-back-office-design.md`. Livraison en 5 étapes ; l'ancien outil reste l'outil de saisie jusqu'à l'étape 4.

- Étape 1 (version 1.13.0, faite) : cœur sans changement visible. `js/core/rotation.js` (calendrier du back office : fériés de métropole et décisions de la direction ; moteur de rotation), `js/core/conversionBO.js` (données de l'ancien outil vers AgenceManager), `js/core/bureaux.js` (jours à risque, bureaux). Les absences acceptent une répétition (`rec`) et l'absence sans fin (`sansFin`).
- Preuve de conformité : `tests/rotation-conformite.test.mjs` compare jour par jour l'ancien moteur (`tests/fixtures/rotation-back-office.txt`) et le nouveau, sur un scénario écrit et 200 jeux aléatoires, plus les bureaux et les jours à risque.
- Étape 2 (version 1.14.0, faite) : écrans. Onglet « Back office » (Planning avec échanges, décalages, fermeture ou ouverture d'un jour sur décision de la direction, ordre de passage, jours à risque, PDF du mois ; Bureaux ; Équité ; Activité), carte « Back office du jour » dans Aujourd'hui, section Back office de la fiche collaborateur, Réglages → Back office. Ces écrans restent masqués tant que les données du back office n'ont pas été reprises (étape 3) ; les données d'exemple permettent de les essayer. Déjà utilisables : absences répétées (chaque semaine, une semaine sur deux, chaque mois), absences sans date de fin, saisie en masse (Équipe → Saisie en masse).
- Version 1.14.1 : dans la rotation, seule une absence validée retire quelqu'un d'un tour ; une absence demandée ne compte plus.
- Étape 3 (version 1.15.0, faite) : reprise des données. Réglages › Back office › « Reprendre les données du back office » ouvre un aperçu : contrôle ancien outil contre AgenceManager du début du back office à aujourd'hui + 6 mois (un écart sur un jour passé bloque, les écarts futurs demandent « J'ai vu ces écarts »), équipe (associer à une fiche ou créer), absences en double et chevauchements. « Appliquer » écrit tout en une fois ; « Annuler la reprise » remet tout comme avant tant que rien n'a été modifié depuis. Avant la date de reprise, la rotation ne compte que les absences venues du back office : le passé reste celui de l'ancien outil. Une absence du back office déjà saisie dans AgenceManager est gardée mais masquée. La reprise utilise la dernière copie lue par la synchro (« Relire maintenant » pour la rafraîchir).
- Version 1.15.1 : le numéro affiché dans Réglages (resté à 1.7.1) suit désormais la version du cache ; la CI refuse un écart entre les deux.
- Étape 4 (version 1.16.0, faite) : bascule. Dès que la reprise est appliquée, Planifier (« Éviter les jours de back office ») et la grille de présence d'Équipe lisent les jours de back office dans AgenceManager ; l'ancien outil n'est plus lu que pour signaler ses changements (bandeau), sans sa page ni son moteur. Une absence commencée avant aujourd'hui propose « Terminer hier » (fin à la veille, les jours passés ne changent pas) ; la supprimer demande confirmation. Avant la reprise, rien ne change.
  Marche à suivre (faite le 14/12/2026, historique) : 1. ouvrir l'app sur l'iPhone en ligne pour qu'elle passe en 1.16.0 ; 2. sur le Mac, synchroniser puis Réglages › Back office › « Reprendre les données du back office » ; 3. vérifier le contrôle (aucun écart passé), associer l'équipe, « Appliquer » ; 4. saisir ensuite absences et échanges dans AgenceManager seulement.
- Étape 5 (version 1.16.1) : le rappel de 17 h lit AgenceManager (section suivante). L'ancien site renvoie vers AgenceManager depuis le 14/12/2026.
- Version 1.17.0 (fin de la fusion) : l'ancien moteur est retiré (`js/bo/`, le dialogue de reprise et « Annuler la reprise ») ; la page de l'ancien site n'est plus qu'un renvoi. L'ancien outil n'est plus lu que pour signaler un changement dans ses données (bandeau). Un appareil pas encore synchronisé affiche les écrans du back office dès la synchro avec le Mac. Le moteur de l'ancien outil ne sert plus qu'aux tests de conformité (`tests/fixtures/moteurAncien.mjs` et `tests/fixtures/rotation-back-office.txt`).

## Jours fixes de back office (version 1.23.0)

« Tous les mercredis, c'est X », à partir d'une date : toutes les semaines suivantes changent d'un coup, rien ne change avant. Deux façons : Back office › Planning › *Changer* sur un jour, puis « Tous les mercredis à partir du… » ; ou la carte **Jours fixes**, pour régler la semaine entière avec les conséquences avant d'appliquer.

- La personne passe ce jour-là si elle est présente toute la journée ; absente, la rotation désigne quelqu'un d'autre. Les autres jours se partagent entre les autres ; elle n'y est prise qu'en dernier recours.
- Un échange, un décalage, un férié ou une fermeture passe avant le jour fixe. Le choix est explicite : « pas deux lundis de suite » et « jours à éviter » ne le bloquent pas.
- Tout ce qui lit la rotation suit : présence, équité, PDF du mois, rappel de 17 h, planificateur.
- Une double écoute ou un entretien mensuel qui tombe un jour de back office de la personne apparaît dans « À replanifier » si une date sans back office existe dans le mois. *Déplacer* ou *Garder cette date* : rien ne bouge tout seul. Suit l'option « Éviter les jours de back office ».
- Données : `reglages.general.backoffice.joursFixes`, liste de `{ jour, collab, depuis }`. Conception : `docs/superpowers/specs/2026-12-30-bo-jours-fixes-design.md`. Tests : `tests/joursFixes.test.mjs`.

## Rappel par mail (17 h, jours ouvrés)

`scripts/rappel.mjs` prépare le mail de la veille : qui est de back office le prochain jour ouvré (week-ends, fériés de métropole et jours fermés par la direction sautés), relais, demi-journée non couverte, doublure, échange ou décalage, absents, programme, tâches cochées du jour, jours à risque sur 2 semaines. Il lit `donnees.json` du dépôt privé d'AgenceManager avec `gh` (déjà connecté sur le Mac) et calcule avec le moteur de l'app. Si le dépôt est illisible (clé `gh` expirée, GitHub indisponible), il lit la copie tenue par l'app Mac (`~/Library/Application Support/AgenceManager/donnees.json`) et le dit en fin de mail. Sortie : `{envoyer, sujet, texte}` ; `{envoyer: false, raison}` le week-end, avant la reprise du back office, sans personne dans la rotation, ou si ni le dépôt ni la copie ne sont lisibles.

À faire une fois, **après** « Appliquer » la reprise : dans l'app Claude du Mac, modifier la tâche planifiée `rappel-back-office` pour qu'elle lance, depuis le dossier d'AgenceManager :
```bash
node scripts/rappel.mjs
```
au lieu du script de l'ancien dépôt, et qu'elle envoie le résultat par Gmail quand `envoyer` vaut `true`, et vous prévienne de la `raison` quand elle n'est pas « week-end ». Le dossier doit être à jour (`git pull`). Lien en fin de mail : variable `AM_URL` (facultative). Autre dépôt de données : variable `AM_DEPOT` (`compte/depot`).

Essai à blanc, sans envoi, sur un fichier et une date :
```bash
node scripts/rappel.mjs chemin/vers/donnees.json 2026-12-18
```
Contrôle : `tests/rappel.test.mjs` vérifie, pour chaque jour ouvré d'octobre 2026 à janvier 2027, que le rappel désigne les mêmes personnes que l'ancien outil.

## Tâches sur plusieurs jours (version 1.20.0)

Dans la fiche tâche, « Dernier jour (inclus) » étend une tâche non répétée sur plusieurs jours ouvrés consécutifs (5 au plus, week-end sauté : du vendredi au lundi = 2 jours), aux mêmes horaires chaque jour. Le Planning montre un bloc par jour (« 1/2 », « 2/2 ») ; glisser le bloc d'un jour déplace toute la tâche, ce jour-là arrivant sur la cible. Avec « Formation : retirer du back office », les participants sont absents chaque jour. La tâche garde un seul statut ; une obligation suivie compte à la date du premier jour. Les jours fériés ne sont pas sautés.

## Tâches groupées et formations (version 1.19.0)

Une tâche peut concerner plusieurs collaborateurs (pastilles de la fiche tâche). Pour une formation, cochez « Formation : retirer du back office » : chaque collaborateur coché est compté absent (type Formation) le jour de la tâche, le matin si elle finit à 13 h au plus tard, l'après-midi si elle commence à 13 h ou après, la journée sinon. Ces absences ne sont pas saisies à part : elles suivent la tâche (déplacée, supprimée ou annulée, elles bougent ou disparaissent avec elle) et apparaissent dans Équipe, Présence, le back office, le rappel de 17 h et les heures de formation DDA (durée de la plage). Une formation d'une journée sans horaire compte 7 h. La saisie en masse signale en doublon une absence déjà posée par une tâche groupée. Pas de retrait pour une tâche répétée.

À partir de deux collaborateurs, la fiche montre « Suivi par personne » : une case par participant. Tous cochés, la tâche passe Terminé ; les obligations suivies ne comptent la tâche que pour les personnes cochées.

## Planning : glisser-déposer (Mac, version 1.18.0)

Dans la grille de la semaine, glisser une tâche la déplace : à l'heure où l'on lâche le haut du bloc (au quart d'heure), même durée ; sur la ligne « Journée », elle devient sans heure. La lâcher sur une autre tâche échange leurs dates et heures, chacune gardant sa durée. Une tâche répétée ne bouge que pour ce jour-là. Les rendez-vous de l'iPhone ne se déplacent pas. Chaque dépôt affiche « Annuler » et signale un conflit (absence, chevauchement) sans l'empêcher. Calcul : `js/core/glisser.js`. Sur iPhone, rien ne change.

## Agenda de l'iPhone (dans les deux sens)

**App → Calendrier.** Option *Réglages → Agenda de l'iPhone → Publier mes tâches et absences*. À chaque synchronisation, si quelque chose a changé, l'app republie un fichier `.ics` dans un **gist secret** de votre compte (non listé, lisible seulement avec son adresse). L'iPhone s'abonne une fois à ce lien (bouton *S'abonner sur cet appareil*) : le calendrier « AgenceManager » apparaît alors dans Calendrier, sur le Mac et sur l'Apple Watch, mis à jour selon le réglage *Nouvelles données* d'iOS (15 min à 1 h). La clé d'accès doit avoir l'autorisation **Gists** en lecture et écriture. Noms en initiales par défaut, aucun motif d'absence, rendez-vous importés jamais renvoyés.

**Calendrier → App.** Un Raccourci (« Agenda vers AgenceManager », étapes dans Réglages) lit les rendez-vous des 31 prochains jours, hors calendrier « AgenceManager », et les dépose dans le dépôt privé (issue « Agenda »). À la synchro, l'app remplace les rendez-vous à venir par ce nouvel instantané, ce qui reprend aussi les déplacements et suppressions. Ils apparaissent hachurés, en lecture seule, et comptent dans les conflits et la recherche de créneaux libres. Une automatisation iOS (*Heure de la journée*, *Exécuter immédiatement*) peut le lancer chaque matin.

## Fiabilité de la synchro et de la saisie (version 1.20.1)

Corrections issues d'une mise à l'épreuve de l'app :

- Une saisie faite pendant un envoi vers GitHub n'est plus écrasée par le retour de la synchro : elle est refusionnée et repart à la synchro suivante.
- Tâches, absences et fiches équipe se fusionnent champ par champ : des notes ajoutées sur le Mac et un « fait » coché sur l'iPhone sur la même tâche sont gardés tous les deux. Pour un même champ modifié des deux côtés, la modification la plus récente gagne (selon l'horloge des appareils). Coût : environ 300 octets de plus par tâche dans les données.
- La saisie rapide et la dictée refusent les dates impossibles (« 31 février », « 29/02 » hors année bissextile, « le 31 » d'un mois de 30 jours) : la saisie part dans « À valider » au lieu de créer une tâche invisible dans le Planning.
- Si le stockage de l'appareil est plein, un message reste affiché à chaque modification non enregistrée, avec « Synchroniser » ou « Exporter ».

## Android et Galaxy Z Fold8 (version 1.21.0)

Installation : ouvrir l'adresse de l'app dans Chrome sur le téléphone, menu ⋮, « Ajouter à l'écran d'accueil » puis « Installer ». Une icône adaptée aux formes d'Android (fond plein, dessin dans la zone sûre) est fournie.

Mise en page : mode téléphone sous 640 px de large ou sous 500 px de haut, mode tablette au-delà. Fold8 fermé (environ 410 à 475 px de large) : mode téléphone, comme l'iPhone. Fold8 ouvert (environ 700 à 830 px en portrait, 930 en paysage) : mode tablette, avec la grille de semaine à cinq colonnes. Plier ou déplier bascule la mise en page sans recharger. Avant cette version, le seuil était à 860 px et le Fold8 ouvert en portrait recevait la mise en page iPhone étirée. Un iPhone en paysage reste en mode téléphone (moins de 500 px de haut).

Limites : les largeurs sont estimées à partir des définitions d'écran (1848 × 2448 px à l'intérieur, 1248 × 1972 px à l'extérieur) et de la densité habituelle de Samsung, sans essai sur l'appareil. Le glisser-déposer du Planning au doigt dépend de Chrome Android (appui long) ; à défaut, toucher la tâche ouvre sa fiche pour changer le jour ou l'heure. Les Raccourcis iPhone (dictée de la montre, import de l'agenda) n'existent pas sur Android.

## Agenda sur Android, dans les deux sens : AM Agenda (version 1.24.0)

AM Agenda (`android/`), petite app sans bibliothèque externe, relie l'agenda du téléphone à AgenceManager. Google Agenda n'intervient pas.

- **Tâches :** un calendrier local « AgenceManager », rattaché à aucun compte, contient les tâches datées (14 jours passés, 1 an à venir, 90 jours pour les répétées). Déplacer, renommer, supprimer, créer ou cocher (✅ devant le titre) depuis n'importe quelle app d'agenda revient dans AgenceManager.
- **Autres rendez-vous :** ceux des 60 prochains jours apparaissent hachurés dans AgenceManager. Un clic permet de les modifier ou de les supprimer ; pour une série, seule la date choisie change. Ceux qui ont des invités, les rendez-vous répétés qui ne sont rattachés à aucun compte (Google, Samsung…) et les calendriers en lecture seule ne se modifient que sur le téléphone.
- **Délais :** un changement sur le téléphone part en quelques secondes et est pris en compte dès qu'AgenceManager est ouvert. Dans l'autre sens, le téléphone relit toutes les 15 minutes (limite d'Android), à l'ouverture d'AM Agenda ou au prochain changement dans l'agenda.
- **Conflits :** la modification la plus récente gagne, champ par champ, comme entre deux appareils.

Échange : deux issues du dépôt privé, chacune écrite par un seul côté (format en tête de `js/core/telephone.js`). Changements et ordres sont renvoyés jusqu'à leur accusé de réception. La clé d'AM Agenda n'a besoin que du droit *Issues* : elle ne peut pas lire `donnees.json`. Elle est chiffrée par le Keystore d'Android, et l'app refuse un dépôt public.

Ce que le téléphone ne reçoit pas : notes, participants, priorité, absences, tâches sans date. Les titres y sont en entier, noms compris, car on doit pouvoir les modifier : toute app autorisée à lire l'agenda les voit. GitHub garde l'historique des versions de ces issues.

Limites : une tâche couvre 5 jours ouvrés au plus ; un événement plus long créé dans le calendrier « AgenceManager » est raccourci. Une répétition inconnue d'AgenceManager (tous les jours, nombre de fois…) reste seulement sur le téléphone. La description saisie à la création devient les notes ; modifiée ensuite, elle n'est pas reprise. Un seul téléphone à la fois. L'économiseur de batterie de Samsung peut retarder la synchro (régler l'app sur « Non restreinte »).

Construction : `.github/workflows/agenda-android.yml` teste les calculs (`android/format`, mêmes fichiers d'exemple que `tests/telephone.test.mjs`), fait passer la synchro complète sur un Android simulé (`android/app/src/androidTest`), construit l'APK et le publie sur la release `agenda-android`. La publication exige les secrets `AGENDA_KEYSTORE_B64` et `AGENDA_KEYSTORE_PASSWORD` : sans la même clé de signature, Android refuse les mises à jour.

## Territoire et fuseau horaire

Le territoire de l'agence est déduit du fuseau de l'appareil (ex. Guadeloupe) et modifiable dans Réglages → Agence. Il fixe les jours fériés légaux propres (27 mai en Guadeloupe, art. L3422-2 du code du travail) et le fuseau utilisé pour l'export et l'import. Les jours chômés d'usage (jours gras, Mercredi des Cendres, Mi-Carême, Vendredi saint, 21 juillet, 2 novembre) se cochent selon l'accord d'entreprise.

## Limites connues

- La dictée de la montre est traitée à la prochaine ouverture de l'app (Mac ou iPhone), pas instantanément.
- Pas de notifications push (cela demanderait un serveur) : pour les rappels, exporter le calendrier .ics.
- Le calendrier abonné se met à jour à la fréquence choisie par iOS, pas instantanément. Le Raccourci d'import ne s'exécute que lorsque l'iPhone le lance (manuellement ou par automatisation).

## Données personnelles

Outil hébergé hors du système d'information de l'employeur : vérifier avec le DPO ou la DSI avant d'y saisir des données réelles de collaborateurs. Ne jamais saisir de motif médical (le type « Maladie » suffit). L'export calendrier affiche les noms en initiales et n'indique jamais le type d'absence.

## Sécurité (version 1.23.1)

- **Jumelage** : ouvrir un lien de jumelage demande toujours confirmation en affichant le dépôt visé ; « Annuler » ne connecte rien et n'envoie rien.
- **Données reçues** (dépôt, sauvegarde importée, copie du Mac) : nettoyées par `assainir` (`js/core/store.js`), puis échappées à l'affichage. Toute valeur insérée dans du HTML passe par `esc`, nombres et identifiants compris.
- **Scripts** : aucun script tiers en ligne. Politique de sécurité dans `js/csp.js` (site seulement ; l'artefact a la sienne).
- **Dépôt de données** : la synchro vérifie qu'il est privé au premier envoi puis chaque heure, et s'arrête sinon.
- **Calendrier publié** : prénoms et noms de l'équipe en initiales, titres compris ; décocher la publication supprime le gist.
- **Clés GitHub** : une par usage. Synchro : Contents, Issues, Gists. Raccourcis et AM Agenda : Issues seulement.
- **Limite connue** : tous les sites de `elone693-jpg.github.io` partagent le même stockage du navigateur. Une faille dans l'un donne accès à la clé de synchro des autres ; seul un domaine propre à chaque app les isole.

## Développement

```bash
npm test
```

```bash
npm start
```

Aucune dépendance : HTML, CSS et modules JavaScript natifs. `npm start` lance un petit serveur local (`scripts/serve.mjs`, port 8642), joignable depuis ce Mac seulement ; pour un essai sur téléphone en Wi-Fi : `node scripts/serve.mjs --reseau`. Le service worker (hors ligne) n'est actif qu'en HTTPS.

Publier une nouvelle version : changer `VERSION` dans `sw.js` et dans `js/app.js`, lancer les tests, puis pousser sur la branche servie par GitHub Pages.

| Dossier | Contenu |
|---|---|
| `js/core/` | Logique sans interface, testée : dates, fuseau et jours fériés par territoire, récurrences et conflits, absences et présence, obligations, analyse des dictées, import de l'agenda iPhone, export .ics, stockage et fusion |
| `js/sync/` | Synchronisation GitHub (fichier de données, dictées et imports d'agenda, calendrier publié en gist secret) |
| `js/ui/` | Interface : état partagé, formulaires, vues |
| `tests/` | Tests Node (`node --test`) |
| `docs/` | Charte de design et décisions d'application |

## Vérifications avant mise en ligne

- `npm run verifier` : tests de la logique, cache hors ligne (`scripts/verifier-cache.mjs`), parcours navigateur Mac et iPhone (`tests-e2e/parcours.cjs`).
- Les mêmes contrôles tournent sur GitHub à chaque envoi sur `main` (`.github/workflows/verifier.yml`). Un envoi qui modifie l'app sans changer `VERSION` dans `sw.js` est signalé en rouge.
