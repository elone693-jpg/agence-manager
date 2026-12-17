# Tâches groupées (formation pour plusieurs collaborateurs) : design

Validé par le manager le 17/12/2026 (« oui retire les du back office et lance »).

## Intention

Saisir une seule fois une formation (ou tout moment collectif) pour plusieurs collaborateurs sur la même plage. Elle doit les retirer du back office ce créneau-là et les montrer absents dans Équipe / Présence, sans trois saisies d'absence à tenir à jour à la main.

Aujourd'hui une tâche accepte déjà plusieurs collaborateurs (pastilles de la fiche tâche), mais elle ne retire personne du back office. L'absence « Formation » le fait, mais pour une personne à la fois.

## Comportement

- Fiche tâche : case « Formation : retirer du back office ». Le champ stocké est `retireBO: true`. La case est visible dès qu'une date est saisie et masquée quand la tâche est répétée.
- Chaque collaborateur coché est absent, de type « Formation », le jour de la tâche, sur la portion qui couvre la plage :
  - pas d'horaire : journée ;
  - fin ≤ 13:00 : matin ;
  - début ≥ 13:00 : après-midi ;
  - sinon journée.
- Les absences restent liées à la tâche : déplacer la tâche (fiche ou glisser) les déplace, la supprimer ou l'annuler les supprime, décocher une personne retire son absence.
- Suivi par personne : avec au moins deux collaborateurs et sans répétition, la fiche montre une case « fait » par personne (champ `faitPar: [ids]`).
  - Tout le monde coché : la tâche passe « Terminé ».
  - Statut mis à « Terminé » à la main : tout le monde est coché.
  - Une partie seulement : si la tâche était « Terminé », elle repasse « En cours » ; sinon le statut reste.
- Obligations suivies : pour un collaborateur, une tâche groupée compte comme faite s'il est dans `faitPar` ; sans `faitPar`, c'est le statut de la tâche qui fait foi, comme avant.
- Planning : un seul bloc avec les prénoms, comme aujourd'hui. La tâche ne se signale pas en conflit avec les absences qu'elle crée elle-même.
- Cliquer une de ces absences (Équipe, Aujourd'hui) ouvre la tâche.
- Le rappel de 17 h (scripts/rappel.mjs) voit ces absences comme l'appli.

## Approches

1. Absences calculées à partir de la tâche, à la lecture (retenue). Une fonction pure produit les absences de toutes les tâches `retireBO`, injectées là où l'appli lit les absences : liste affichée, moteur de back office, rappel. Rien à synchroniser : le glisser, la suppression, l'annulation et la synchro entre appareils suivent d'office.
2. Vraies absences écrites dans le store et tenues à jour à chaque modification de la tâche. Rejetée : au moins six chemins d'écriture (fiche, glisser, Annuler, suppression, occurrence, synchro LWW entre Mac et iPhone) à garder cohérents, avec un risque d'absences orphelines.
3. Saisie groupée d'absences sans tâche. Rejetée : ne répond pas à « tâche groupée » et ne laisse aucune trace dans le planning du manager.

## Limites

- Pas de retrait du back office pour une tâche répétée, ni sur plusieurs jours : une tâche par jour.
- Les absences liées ne se modifient que par la tâche.
- Le seuil de 13:00 est fixe.
