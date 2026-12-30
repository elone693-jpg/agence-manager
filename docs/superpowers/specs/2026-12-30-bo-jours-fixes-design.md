# Back office : jours fixes (conception)

**Besoin.** Modifier le tour de back office d'un collaborateur et que la modification vaille pour toute la suite, pas seulement pour un jour.

**Approches étudiées**
1. Jour fixe par semaine à partir d'une date (**retenue par le directeur**) : simple à lire, durable.
2. Échanger deux places dans la file : essayé sur 188 cas, l'effet disparaît souvent en une à deux semaines (la file tourne, les absences la décalent).

**Règles**
- `reglages.general.backoffice.joursFixes = [{ jour: 0..4, collab: id | '', depuis: 'AAAA-MM-JJ' }]`. Pour un jour de semaine, la dernière règle commencée s'applique ; `collab: ''` rend le jour à la rotation. L'historique est gardé : rien ne change avant `depuis`.
- Le jour fixe désigne la personne si elle est là toute la journée ; sinon la rotation désigne quelqu'un d'autre.
- Une personne qui a un jour fixe n'est prise les autres jours que s'il n'y a pas d'autre choix ; on évite aussi de la prendre la veille (mêmes réglages que « pas deux de suite »).
- Un choix manuel sur un jour (échange, décalage), un férié ou une fermeture passe avant le jour fixe.
- Les règles « pas deux lundis de suite » et « jours à éviter » ne bloquent pas un jour fixe : c'est un choix explicite.
- Une seule personne fixe par jour de semaine, même avec plusieurs personnes par jour (la rotation complète).

**Écrans.** Fenêtre « Changer » d'un jour : troisième portée « Tous les mercredis à partir de ce jour ». Planning : carte « Jours fixes » pour régler la semaine entière, avec aperçu avant d'appliquer.

**Rendez-vous.** Une double écoute ou un entretien mensuel qui tombe un jour de back office de la même personne apparaît dans « À replanifier » si une date sans back office existe dans le mois. Rien ne bouge sans clic ; « Garder cette date » retire la proposition (`gardeBO` = la date gardée).

**Hors périmètre.** Un jour fixe une semaine sur deux ; une date de fin (on rend le jour à la rotation à la date voulue).
