// Exécute le moteur de rotation de l'outil back office (son index.html publié) pour savoir qui est
// de back office chaque jour. On réutilise ses propres règles plutôt que de les recopier : une règle
// changée dans le back office est prise en compte ici sans rien modifier.
// Copie de test : AgenceManager ne l'exécute plus (supprimé de l'app le 14/12/2026) ; sert aux preuves de conformité.

const MARQUEUR = '/* ---------- démarrage';

// exporter (tests de conformité) : ['deskPlan', 'effMap', 'plan'] → renvoie aussi ces calculs de l'ancien outil.
export function executerMoteur(html, payload, { today, from, to, exporter = null }) {
  const m = /<script>([\s\S]*)<\/script>/.exec(html);
  if (!m || !m[1].includes(MARQUEUR)) throw new Error('Moteur du back office introuvable dans la page publiée.');
  const js = m[1].replace(MARQUEUR, '__sortie.m={compute,state,dutyIds,deskPlan:typeof deskPlan==="function"?deskPlan:null,effMap:typeof effMap==="function"?effMap:null};return;/*');
  // Environnement minimal : le script enregistre des écouteurs d'interface à son chargement.
  const el = { innerHTML: '', contains: () => false, className: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  const document = { querySelector: () => el, addEventListener() {}, activeElement: null, getElementById: () => null };
  const memoire = new Map();
  const localStorage = { getItem: k => memoire.get(k) ?? null, setItem: (k, v) => memoire.set(k, String(v)), removeItem: k => memoire.delete(k) };
  const sortie = {};
  const avant = globalThis.__TODAY__;
  globalThis.__TODAY__ = today;
  try {
    new Function('document', 'localStorage', '__sortie', js)(document, localStorage, sortie);
  } finally {
    globalThis.__TODAY__ = avant;
  }
  if (!sortie.m?.compute) throw new Error('Moteur du back office incompatible.');
  const { compute, state } = sortie.m;
  const data = payload?.data ?? payload ?? {};
  for (const col of Object.keys(state)) state[col] = data[col] ?? {};
  const jours = compute(from, to);
  // Réponse réduite à l'utile, sans les noms.
  const reduits = Object.fromEntries(Object.entries(jours).map(([d, j]) => [d, { ferie: j.ferie || '', matin: [...j.matin], apresmidi: [...j.apresmidi] }]));
  if (!exporter) return reduits;
  const extras = {};
  for (const nom of exporter) {
    if (nom === 'plan') { extras.plan = jours; continue; } // plan complet (absents compris), pour les tests
    if (!sortie.m[nom]) throw new Error(`Moteur du back office : ${nom} introuvable.`);
    extras[nom] = sortie.m[nom](from, to);
  }
  return { jours: reduits, ...extras };
}
