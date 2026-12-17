# Tâches sur plusieurs jours consécutifs : design

Choix du manager le 17/12/2026 : mêmes horaires chaque jour (pas de bloc continu d'un jour sur l'autre).

## Comportement

- Fiche tâche : champ « Dernier jour (inclus) », stocké dans `au`. Vide ou égal à la date : un seul jour. Le champ est masqué pour une tâche répétée et refusé avant la date.
- Jours de la tâche : jours ouvrés (lundi à vendredi) de `date` à `au`, 5 au plus. Du vendredi au lundi, ça fait 2 jours.
- Planning : un bloc par jour, aux mêmes horaires, avec « 1/2 », « 2/2 ». Cliquer n'importe quel bloc ouvre la tâche.
- Glisser : poser le bloc du jour n sur un jour X fait commencer la tâche n jours ouvrés avant X. La durée en jours est gardée. L'échange marche de la même façon.
- Formation (« retirer du back office ») : une absence par participant et par jour (id `tache:<tâche>:<collab>:<date>`), même portion chaque jour, heures DDA par jour.
- Conflits : vérifiés jour par jour. Une tâche n'est jamais en conflit avec ses autres jours.
- Ce qui reste unique : une seule tâche, un statut, un suivi par personne. L'obligation compte à la date du premier jour. Une tâche en cours n'est pas « en retard » sur ses jours passés tant que son dernier jour n'est pas passé.
- Export .ics : un événement par jour, avec un UID distinct.

## Approches

1. Champ `au` sur la tâche, les jours étant générés à la lecture par `occurrences()` (retenue). Tous les écrans qui passent par `instances()` suivent sans changement.
2. Deux tâches liées par un identifiant de groupe. Rejetée : le statut, le suivi par personne et le glisser seraient à synchroniser entre les deux.
3. Réutiliser la répétition hebdomadaire. Rejetée : ce n'est pas une répétition, et les jours ne sont pas consécutifs.

## Limites

- Pas de répétition pour une tâche sur plusieurs jours, et 5 jours ouvrés au plus.
- Les jours fériés ne sont pas sautés (seulement le week-end).
- Planifier ne montre un rendez-vous d'obligation qu'à son premier jour.
