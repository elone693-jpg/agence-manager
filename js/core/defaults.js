// Valeurs de départ, toutes modifiables dans Réglages.

export const DEFAUT_CATEGORIES = [
  { id: 'coaching', nom: 'Double écoute / Coaching', couleur: '#009CAC', duree: 60, objectifMois: 12,
    mots: ['double ecoute', 'coaching', 'ecoute', 'accompagnement terrain'] },
  { id: 'entretien', nom: 'Entretiens collaborateurs', couleur: '#2B5C8A', duree: 60, objectifMois: 8,
    mots: ['entretien', 'one to one', '1:1', '1 to 1', 'point individuel', 'bilan', 'eae', 'parcours professionnel'] },
  { id: 'admin', nom: 'Admin & conformité', couleur: '#F29A38', duree: 30, objectifMois: 8,
    mots: ['reporting', 'visa', 'conformite', 'admin', 'controle', 'dossier', 'validation', 'valider', 'tableau de bord'] },
  { id: 'revision', nom: 'Révision technique', couleur: '#8C6BB1', duree: 120, objectifMois: 4,
    mots: ['revision', 'technique', 'produit', 'tarif', 'garanties'] },
  { id: 'reunion', nom: 'Réunions', couleur: '#4DAF7C', duree: 60, objectifMois: 0,
    mots: ['reunion', 'debrief', 'brief', 'point equipe', 'comite', 'seminaire'] },
];

export const TYPES_ABSENCE = [
  // Couleurs de la charte (séries et turquoises) ; aucune ne reprend le rouge réservé.
  { id: 'conges', nom: 'Congés payés', couleur: '#2B5C8A', absent: true },
  { id: 'rtt', nom: 'RTT', couleur: '#009CAC', absent: true },
  { id: 'formation', nom: 'Formation', couleur: '#8C6BB1', absent: true },
  { id: 'maladie', nom: 'Maladie', couleur: '#F29A38', absent: true },
  { id: 'maternite', nom: 'Maternité / paternité', couleur: '#B9A3D6', absent: true },
  { id: 'recup', nom: 'Récupération', couleur: '#7FC9D1', absent: true },
  { id: 'autre', nom: 'Autre absence', couleur: '#5F7781', absent: true },
  { id: 'tempspartiel', nom: 'Temps partiel', couleur: '#A9B9BE', absent: true },
  { id: 'teletravail', nom: 'Télétravail', couleur: '#4DAF7C', absent: false },
];

// Obligations managériales récurrentes. « parCollab » : une échéance par collaborateur concerné.
// periodeMois : intervalle entre deux réalisations ; premiereMois : délai après la date d'entrée.
export const DEFAUT_OBLIGATIONS = [
  { id: 'epp', titre: 'Entretien de parcours professionnel', cat: 'entretien', parCollab: true,
    periodeMois: 48, premiereMois: 12, alerteJours: 60, duree: 90, actif: true,
    note: "Art. L6315-1 C. trav. (loi du 24/10/2025) : dans l'année suivant l'embauche, puis tous les 4 ans au plus ; état des lieux tous les 8 ans." },
  { id: 'eae', titre: "Entretien annuel d'évaluation", cat: 'entretien', parCollab: true,
    periodeMois: 12, premiereMois: 12, alerteJours: 30, duree: 60, actif: true },
  { id: 'coaching', titre: 'Double écoute / coaching', cat: 'coaching', parCollab: true,
    periodeMois: 1, premiereMois: 1, alerteJours: 7, duree: 60, actif: true },
  { id: 'mensuel', titre: 'Entretien mensuel', cat: 'entretien', parCollab: true,
    periodeMois: 1, premiereMois: 1, alerteJours: 7, duree: 45, actif: true },
  { id: 'one2one', titre: 'One-to-one', cat: 'entretien', parCollab: true,
    periodeMois: 1, premiereMois: 1, alerteJours: 7, duree: 30, actif: false },
  { id: 'reporting', titre: 'Reporting mensuel agence', cat: 'admin', parCollab: false,
    periodeMois: 1, alerteJours: 5, duree: 120, actif: true },
  { id: 'visa', titre: 'Visa des contrats', cat: 'admin', parCollab: false,
    periodeMois: 3, alerteJours: 15, duree: 120, actif: true },
  { id: 'conformite', titre: 'Revue conformité', cat: 'admin', parCollab: false,
    periodeMois: 3, alerteJours: 15, duree: 60, actif: true },
];

export const DEFAUT_REGLAGES = {
  heureDebut: '08:00',
  heureFin: '19:00',
  seuilPresents: 4,
  ddaHeures: 15,
  rappelMinutes: 10,
  categorieDefaut: 'admin',
  territoire: '',      // '' = déduit du fuseau de l'appareil
  usagesFeries: [],   // jours chômés d'usage cochés par l'agence
  // Lien avec l'outil « Rotation back office » et préférences du planificateur.
  // Back office fusionné : actif, depot, page et correspondance ne servent plus qu'à la migration (retirés à l'étape 4).
  backoffice: { actif: false, depot: 'elone693-jpg/rotation-back-office-donnees', page: 'https://elone693-jpg.github.io/rotation-back-office/', correspondance: {},
    debut: '', parJour: 1, seuil: 0, pasDeSuite: true, lundiLundi: true, vendrediLundi: true, bureauxRythme: 'semaine' },
  planif: { fenetre: 10, eviterBO: true, maxParJour: 3, activites: ['de', 'em'], exclus: [], heureEM: '14:30', seuilLongArret: 15, regles: [], consignesTexte: '' },
};

// Programme du jour du back office : les tâches de l'ancien outil, mêmes identifiants (le journal y fait référence).
export const DEFAUT_TACHES_BO = [
  { id: 't_mails', nom: 'Traitement des mails', desc: 'Boîte mail de l’agence', creneau: 'matin', ordre: 1 },
  { id: 't_alertes', nom: 'Alertes de départs', desc: 'Suivi et traitement des alertes', creneau: 'matin', ordre: 2 },
  { id: 't_perso', nom: 'Boîte mail personnel', desc: 'Gestion de la boîte du personnel', creneau: 'matin', ordre: 3 },
  { id: 't_appels', nom: 'Émission d’appels', desc: 'Appels sortants', creneau: 'apresmidi', ordre: 4 },
];
