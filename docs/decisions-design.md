# Application de la charte à AgenceManager : décisions

La charte de référence est [`charte-design.md`](charte-design.md). Ce fichier note les choix faits pour l'adapter à AgenceManager.

## Structure
- **Bandeau turquoise** (`--band` #00808C) : titre de la vue, état de synchro (pastille + texte, cliquable comme avant), champ de saisie en langage naturel, micro et roue dentée des Réglages.
- **Onglets en pastilles** dans le bandeau : Aujourd'hui, Planning, Tâches, Équipe, Obligations, puis, après un séparateur, Planifier et À valider (avec son compteur). Réglages passe sur la roue dentée.
- L'ancienne **barre latérale** et la **barre d'onglets du bas** sur iPhone sont retirées : comme dans « Suivi des affaires », les pastilles défilent horizontalement dans le bandeau (la pastille active est ramenée à l'écran). Le bouton **+** flottant reste sur iPhone et tablette pour la saisie.
- Barre d'état iOS en `black-translucent` : le bandeau passe sous l'heure et la batterie (marge `safe-area-inset-top`).

## Couleurs
- Jetons de la charte copiés tels quels, avec repli Safari < 17.5. **Ajout** : sous Safari < 17.5, le mode sombre reste disponible (valeurs turquoise nuit par `prefers-color-scheme` et le réglage Thème), là où la charte se contente des couleurs claires.
- Jetons complémentaires pour les pastilles d'état : `--warn` (orange foncé, contraste ≥ 4,5:1), `--ok` (vert), `--late-w` (fond des alertes).
- **Catégories** : palette des séries de la charte. Les anciennes couleurs par défaut sont converties **à l'affichage seulement** (`js/ui/palette.js`) : aucune donnée enregistrée ni synchronisée n'est réécrite. Une couleur choisie à la main est gardée. Correspondance : Double écoute #009CAC, Entretiens #2B5C8A, Admin #F29A38, Révision #8C6BB1, Réunions #4DAF7C, nouvelle catégorie #5F7781.
- **Avatars des collaborateurs** : variantes foncées des séries (texte blanc lisible), car #009CAC ne doit jamais porter de texte blanc.
- **Types d'absence** : couleurs des séries et turquoises ; aucune n'utilise le rouge réservé.
- **Rouge #ED1C24** : seulement le bandeau de célébration et les confettis. Les conflits du planning, retards, effectifs bas et jours fériés utilisent `--late` (#B3141A, #FF9A9D en sombre). La ligne « maintenant » du planning passe en turquoise pour ne pas ressembler à un conflit.

## Composants
- Boutons : `.btn` simple = bouton secondaire de la charte (fond carte, texte turquoise) ; `.btn.primary` = aplat #00808C. Tous à 44 px de haut, y compris `.small` (texte plus petit seulement).
- Sélecteurs segmentés (Tâches, Équipe) : pastilles, l'option active en aplat turquoise.
- Tuiles chiffres sur Aujourd'hui : à l'agenda (tuile principale), tâches en retard, dictées à valider, obligations à traiter, absents. Chaque tuile mène à la vue concernée.
- L'inclinaison au survol ne s'applique pas aux cartes contenant des champs (Réglages…).

## 3D et célébrations
- Seul endroit chiffré : **Objectifs du mois** (Aujourd'hui). Anneau du réalisé global + une colonne par catégorie (fantôme = objectif, plein = réalisé), repère « à date » (part des jours ouvrés écoulés), sur fond turquoise nuit dans les deux thèmes (textes blancs dans la scène).
- Moteur unique (`js/ui/stage.js`), Three.js 0.170.0 chargé à la demande depuis jsDelivr. **Choix** : pas de copie de Three.js dans le dépôt (≈ 680 Ko) ; hors ligne, la version à plat (anneau CSS) s'affiche et les barres de progression restent complètes.
- Célébration seulement quand une action de l'utilisateur (clic, touche, envoi de formulaire dans les 2,5 s) fait franchir l'objectif d'une catégorie : jamais au chargement, au retour au premier plan, au retour du réseau, sur une synchro, ni en baissant un objectif dans Réglages. Une seule fois par catégorie et par mois tant que l'app reste ouverte.

## Police
- Nunito Sans depuis Google Fonts (`display=swap`), repli `system-ui`. **Choix** : pas d'auto-hébergement ; hors ligne, la police système prend le relais sans gêner l'usage. Conséquence : l'adresse IP de l'appareil est vue par Google Fonts au premier chargement.

## Marque
- Pas de logo, pas de « MAAF » dans le titre ni l'interface ; l'app reste « AgenceManager », outil personnel. L'icône garde son pictogramme (calendrier coché) sur fond #00808C.
