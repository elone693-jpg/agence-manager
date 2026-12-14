# Planning : déplacer ou échanger une plage par glisser-déposer

Design court, approuvé par le manager le 14/12/2026 (« lance »).

## Intention

Dans l'onglet Planning (grille horaire de la semaine, sur Mac), réorganiser la semaine à la souris : prendre un bloc et le poser ailleurs, ou intervertir deux blocs, sans ouvrir la fiche de la tâche.

## Comportement

- Lâcher un bloc dans un vide d'une colonne : la tâche va à ce jour, à cette heure arrondie au quart d'heure, même durée.
- Lâcher un bloc sur la ligne « Journée » d'un jour : la tâche devient sans heure, à ce jour.
- Lâcher un bloc sur un autre bloc : les deux échangent date et heure de début ; chacun garde sa durée.
- Tâche répétée (↻) : seule l'occurrence glissée bouge (mécanisme existant `deplacerOccurrence`) ; la série ne change pas. Dans un échange, idem pour chaque côté répété.
- Rendez-vous de l'iPhone (📅) : ni déplaçables, ni cibles d'un échange (lecture seule).
- Après chaque dépôt : message « Déplacé au mar. 15 déc. à 14 h 30 » ou « Échangé avec « … » », bouton « Annuler » qui remet tout, et « Attention : … » si le nouveau créneau crée un conflit (collaborateur absent, chevauchement). Le dépôt n'est jamais bloqué.
- Un clic simple garde son effet actuel (ouvrir la tâche ; clic dans le vide = créer à cette heure).
- iPhone : inchangé (liste, glisser-déposer peu fiable au doigt).

## Approches

1. Glisser-déposer HTML natif, comme Planifier (retenu) : déjà en place dans l'app (`dragstart`/`drop` dans `js/app.js`), fiable à la souris sur Mac, testable avec Playwright `dragTo`.
2. Événements pointeur maison : marcherait aussi au doigt, mais plus de code (fantôme, défilement automatique) pour un besoin Mac.
3. Boutons « Déplacer » dans la fiche : pas de glisser, ne répond pas à la demande.

## Choix laissés au constructeur (décidés)

- Calcul pur dans `js/core/glisser.js` (heure depuis la position, écritures d'un déplacement ou d'un échange), testé en Node ; l'interface applique les écritures et l'annulation.
- Entretiens d'obligation (`oblig`) changés de mois : même règle `moisRattache` que dans Planifier.
- Pas de version iPhone dans cette livraison.
