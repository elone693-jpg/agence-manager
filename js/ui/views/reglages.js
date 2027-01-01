import { esc } from '../dom.js';
import { store, categories, sync, rdvs, telephone, calendrier, territoire, fuseau, reglagesBO, bo, boEquipe, equipe, moi } from '../ctx.js';
import { proposerCorrespondances } from '../../core/backoffice.js';
import { boActif, tachesBO } from '../bo.js';
import { ancienOutilModifie, repriseFaite } from '../../core/migrationBO.js';
import { htmlBoutonsJumelage } from '../jumelage.js';
import { bureau } from '../bureau.js';
import { TERRITOIRES, USAGES, territoireDuFuseau, feries, fmtJour } from '../../core/dates.js';

// APK de l'app Android « AM Agenda » (android/, construit par .github/workflows/agenda-android.yml).
const URL_APK_AGENDA = 'https://github.com/elone693-jpg/agence-manager/releases/download/agenda-android/AgenceManager-Agenda.apk';

export const titre = () => 'Réglages';

export function render() {
  const r = store.reglages();
  const cfg = sync.config() ?? {};
  const theme = (() => { try { return localStorage.getItem('am:theme') || 'auto'; } catch { return 'auto'; } })();
  const urlIssues = cfg.owner && cfg.repo ? `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/issues` : 'https://api.github.com/repos/<compte>/<dépôt>/issues';

  return `<div class="grid cols-2">
  <section class="card">
    <header><h2>Profil</h2></header>
    <div class="fields">
      <label class="field f-3"><span>Votre prénom</span><input type="text" value="${esc(r.prenom ?? '')}" data-change="reglage" data-k="prenom" placeholder="Fred"></label>
      <label class="field f-6"><span>Votre fiche dans l’équipe (vos congés bloquent doubles écoutes et entretiens)</span><select data-change="reglage" data-k="moi">
        <option value="">Aucune</option>${equipe().map(c => `<option value="${esc(c.id)}"${c.id === moi() ? ' selected' : ''}>${esc(`${c.prenom} ${c.nom ?? ''}`.trim())}${c.poste ? ` · ${esc(c.poste)}` : ''}</option>`).join('')}</select></label>
      <label class="field f-3"><span>Thème (cet appareil)</span><select data-change="theme">${['auto', 'clair', 'sombre'].map(t => `<option value="${t}"${t === theme ? ' selected' : ''}>${t === 'auto' ? 'Automatique' : t === 'clair' ? 'Clair' : 'Sombre'}</option>`).join('')}</select></label>
    </div>
  </section>

  <section class="card">
    <header><h2>Agence</h2></header>
    <div class="fields">
      <label class="field f-2"><span>Ouverture</span><input type="time" value="${esc(r.heureDebut)}" data-change="reglage" data-k="heureDebut"></label>
      <label class="field f-2"><span>Fermeture</span><input type="time" value="${esc(r.heureFin)}" data-change="reglage" data-k="heureFin"></label>
      <label class="field f-2"><span>Présents min.</span><input type="number" min="0" value="${esc(r.seuilPresents)}" data-change="reglage" data-k="seuilPresents" data-num></label>
      <label class="field f-3"><span>Formation DDA (h/an)</span><input type="number" min="0" value="${esc(r.ddaHeures)}" data-change="reglage" data-k="ddaHeures" data-num></label>
      <label class="field f-6"><span>Territoire (jours fériés et fuseau horaire)</span><select data-change="territoire">
        <option value=""${r.territoire ? '' : ' selected'}>Automatique : ${esc(TERRITOIRES[territoireDuFuseau()].nom)} (d’après cet appareil)</option>
        ${Object.entries(TERRITOIRES).map(([k, t]) => `<option value="${k}"${r.territoire === k ? ' selected' : ''}>${esc(t.nom)}</option>`).join('')}</select></label>
      ${usagesHtml(r)}
      <label class="field f-3"><span>Catégorie par défaut</span><select data-change="reglage" data-k="categorieDefaut">${store.categories().map(c => `<option value="${esc(c.id)}"${c.id === r.categorieDefaut ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></label>
    </div>
  </section>

  <section class="card span-2" id="synchro">
    <header><h2>Synchronisation Mac ↔ iPhone</h2><span class="pill ${sync.etat === 'ok' ? 'ok' : sync.etat === 'erreur' ? 'danger' : ''}">${esc(sync.message)}</span></header>
    <p class="small muted" style="margin-top:0">Chaque appareil (Mac, iPhone) fonctionne seul, même sans réseau. Dès qu’il est en ligne, il se synchronise automatiquement : à l’ouverture, après chaque modification et chaque minute. Les données sont copiées dans votre dépôt GitHub <b>privé</b>.</p>
    <div class="row" style="margin-bottom:10px">${htmlBoutonsJumelage(!!cfg.token)}${cfg.token ? '<button class="btn" type="button" data-act="sync-now">Synchroniser maintenant</button>' : ''}</div>
    ${cfg.token ? '' : '<p class="small muted" style="margin:0 0 8px">Nouvel appareil : sur le Mac déjà connecté, ouvrez Réglages → Synchronisation → <b>Connecter un autre appareil</b>, puis scannez le code ici.</p>'}
    <details><summary class="small" style="cursor:pointer;font-weight:600">${cfg.token ? 'Configuration de la connexion' : 'Première mise en place, sans autre appareil (3 minutes)'}</summary>
      <ol class="steps small">
        <li>Créez un dépôt <b>privé</b> nommé par exemple <code>agence-manager-donnees</code> (sans accent : GitHub remplace les accents par des tirets) : <a href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a>.</li>
        <li>Créez une clé d’accès : <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">nouvelle clé « fine-grained »</a> → <i>Only select repositories</i> : ce dépôt uniquement → <i>Permissions</i> : <b>Contents</b> et <b>Issues</b> en <i>Read and write</i> → expiration 1 an.</li>
        <li>Saisissez ci-dessous le compte, le dépôt et la clé. Les autres appareils se connecteront ensuite par QR code.</li>
      </ol>
    <form class="fields" id="f-sync" autocomplete="off" style="margin-top:10px">
      <label class="field f-2"><span>Compte GitHub</span><input type="text" name="owner" value="${esc(cfg.owner ?? '')}" placeholder="elone693-jpg" autocapitalize="off" spellcheck="false" required></label>
      <label class="field f-2"><span>Dépôt de données</span><input type="text" name="repo" value="${esc(cfg.repo ?? 'agence-manager-donnees')}" autocapitalize="off" spellcheck="false" required></label>
      <label class="field f-2"><span>Clé d’accès</span><input type="password" name="token" value="${cfg.token ? '••••••••' : ''}" placeholder="github_pat_…" autocomplete="off" required></label>
      <div class="row f-6">
        <button class="btn${cfg.token ? '' : ' primary'}" type="submit">Enregistrer et tester</button>
        ${cfg.token ? '<button class="btn danger" type="button" data-act="sync-off">Déconnecter cet appareil</button>' : ''}
      </div>
    </form>
    </details>
  </section>

  <section class="card span-2">
    <header><h2>Raccourci Apple Watch / Siri</h2></header>
    <p class="small muted" style="margin-top:0">Dictez sur la montre : la phrase est déposée dans le dépôt et analysée par l’app à la synchro suivante (sur le Mac ou l’iPhone). Ce qui est ambigu arrive dans « À valider ».</p>
    <ol class="steps small">
      <li>App <b>Raccourcis</b> sur l’iPhone → <b>+</b> → action <b>Dicter le texte</b> (langue : Français ; arrêt : après une courte pause).</li>
      <li>Action <b>Obtenir le contenu de l’URL</b> :
        <pre class="code">URL : ${esc(urlIssues)}
Méthode : POST
En-têtes : Authorization = Bearer &lt;clé réservée au Raccourci&gt;
           Accept = application/vnd.github+json
Corps (JSON) : title = Dictée
               body = [Texte dicté]</pre></li>
      <li>Pour ce Raccourci, créez une <b>seconde clé</b> limitée à ce dépôt, avec le seul droit <b>Issues</b> en <i>Read and write</i> : lisible dans le Raccourci, elle ne donne alors accès ni au planning ni aux absences.</li>
      <li>Action <b>Afficher le résultat</b> avec le texte « Noté ✓ ».</li>
      <li>Nommez le raccourci « <b>Agenda</b> », puis dans ses détails activez <b>Afficher sur l’Apple Watch</b>.</li>
      <li>Sur la montre : complication <i>Raccourcis</i> sur le cadran (le plus fiable), bouton Action (Ultra) ou « Dis Siri, Agenda ».</li>
    </ol>
    <p class="tiny faint" style="margin:0">Exemples : « Double écoute avec Marc mardi à 14 h » · « Carla en congés du 2 au 6 novembre » · « Rappelle-moi de valider les visas » · « Mémo : commander des fournitures ».</p>
  </section>

  ${sectionBO(cfg)}
  ${sectionBOFusion()}

  ${sectionAgenda(cfg)}

  <section class="card span-2">
    <header><h2>Catégories</h2><button class="btn small" data-act="ajout-cat">+ Catégorie</button></header>
    <div class="list">${categories().map((c, k) => `<div class="item" style="cursor:default;flex-wrap:wrap;align-items:flex-end">
      <input type="color" value="${esc(c.couleur)}" data-change="cat" data-i="${k}" data-k="couleur" aria-label="Couleur" style="width:44px;padding:2px">
      <label class="field" style="flex:2;min-width:160px"><span>Nom</span><input type="text" value="${esc(c.nom)}" data-change="cat" data-i="${k}" data-k="nom"></label>
      <label class="field" style="width:96px"><span>Durée (min)</span><input type="number" min="5" step="5" value="${esc(c.duree)}" data-change="cat" data-i="${k}" data-k="duree" data-num></label>
      <label class="field" style="width:96px"><span>Objectif/mois</span><input type="number" min="0" value="${esc(c.objectifMois ?? 0)}" data-change="cat" data-i="${k}" data-k="objectifMois" data-num></label>
      <label class="field" style="flex:3;min-width:200px"><span>Mots reconnus à la dictée</span><input type="text" value="${esc((c.mots ?? []).join(', '))}" data-change="cat" data-i="${k}" data-k="mots"></label>
    </div>`).join('')}</div>
  </section>

  <section class="card">
    <header><h2>Calendrier Apple</h2></header>
    <p class="small muted" style="margin-top:0">Exporte les 8 prochaines semaines (tâches et absences validées) en fichier .ics à ouvrir sur l’iPhone ou le Mac. Les noms sont en initiales, car ils s’affichent sur l’écran verrouillé et la montre.</p>
    <label class="check small"><input type="checkbox" id="ics-noms"> Noms complets</label>
    <div class="row" style="margin-top:10px"><button class="btn" data-act="export-ics">Exporter le calendrier</button></div>
  </section>

${carteBureau()}
  <section class="card">
    <header><h2>Sauvegarde</h2></header>
    <div class="row">
      <button class="btn" data-act="export-json">Exporter (.json)</button>
      <label class="btn">Importer<input type="file" accept="application/json,.json" data-change="import-json" hidden></label>
    </div>
    <div class="row" style="margin-top:10px">
      <button class="btn small ghost" data-act="charger-exemple">Charger l’exemple</button>
      <button class="btn small danger" data-act="tout-effacer">Tout effacer sur cet appareil</button>
    </div>
    <p class="tiny faint" style="margin:10px 0 0">Version ${esc(globalThis.AM_VERSION ?? '')} · Données sur cet appareil : ${Math.round(JSON.stringify(store.data).length / 1024)} Ko.</p>
  </section>
  </div>`;
}

function sectionAgenda(cfg) {
  const cal = store.reglages().calendrier ?? {};
  const imp = store.get('reglages', 'agendaIphone');
  const nb = rdvs().length;
  const urlIssues = cfg.owner && cfg.repo ? `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/issues` : 'https://api.github.com/repos/<compte>/<dépôt>/issues';
  // Lien lu dans les données synchronisées : jamais autre chose qu'un gist (pas de « javascript: » cliquable).
  const urlCal = /^https:\/\/gist\.githubusercontent\.com\//.test(cal.url ?? '') ? cal.url : '';
  const webcal = urlCal.replace(/^https:/, 'webcal:');
  // Android (Galaxy Fold…) : l'app AM Agenda fait les deux sens, sans calendrier publié.
  const tel = telephone();
  const android = !!tel || /Android/i.test(navigator.userAgent);
  if (android) return sectionAgendaAndroid(cfg, { cal, tel, nb });
  return `<section class="card span-2" id="agenda-iphone">
    <header><h2>Agenda de l’iPhone</h2></header>
    ${!cfg.token ? '<div class="alert info">Activez d’abord la synchronisation ci-dessus : l’agenda passe par le même dépôt.</div>' : ''}

    <h3 style="margin:6px 0 6px">1. Vos tâches dans le Calendrier (iPhone, Mac, Apple Watch)</h3>
    <label class="check"><input type="checkbox" data-change="cal-actif" ${cal.actif ? 'checked' : ''} ${cfg.token ? '' : 'disabled'}> Publier mes tâches et absences dans un calendrier « AgenceManager »</label>
    ${cal.actif ? `
      <label class="check small" style="margin-top:6px"><input type="checkbox" data-change="cal-noms" ${cal.nomsComplets ? 'checked' : ''}> Noms complets (sinon initiales, recommandé : visibles sur l’écran verrouillé)</label>
      ${calendrier.message ? `<p class="small ${calendrier.message.includes('non publié') ? '' : 'muted'}" style="${calendrier.message.includes('non publié') ? 'color:var(--danger)' : ''}">${esc(calendrier.message)}</p>` : ''}
      ${urlCal ? `<div class="row" style="margin-top:8px;flex-wrap:nowrap"><input type="text" readonly value="${esc(urlCal)}" aria-label="Lien d’abonnement" style="font-size:12px">
          <button class="btn small" data-act="cal-copier">Copier</button></div>
        <div class="row" style="margin-top:8px"><a class="btn primary small" href="${esc(webcal)}">S’abonner sur cet appareil</a></div>`
        : '<p class="small muted">Le lien d’abonnement apparaîtra après la prochaine synchronisation.</p>'}
      <ol class="steps small">
        <li>Votre clé d’accès doit aussi avoir l’autorisation <b>Gists</b> en <i>Read and write</i> (rubrique <i>Account permissions</i>).</li>
        <li>Sur l’iPhone, touchez <b>S’abonner sur cet appareil</b> (ou Réglages → Apps → Calendrier → Comptes → Ajouter un compte → Autre → <i>Ajouter un calendrier avec abonnement</i>, puis collez le lien).</li>
        <li>Pour des mises à jour rapides : Réglages → Apps → Calendrier → Comptes → <b>Nouvelles données</b> → toutes les 15 minutes.</li>
        <li>L’Apple Watch affiche automatiquement les calendriers de l’iPhone.</li>
      </ol>
      <p class="tiny faint" style="margin:0">Le lien est secret mais pas protégé par mot de passe : ne le partagez pas. Il contient vos tâches (noms en initiales) et les absences sans leur motif ; les rendez-vous importés de l’iPhone n’y sont pas renvoyés.</p>` : ''}

    <h3 style="margin:18px 0 6px">2. Vos rendez-vous de l’iPhone dans AgenceManager</h3>
    <p class="small muted" style="margin-top:0">Un Raccourci envoie les rendez-vous des 31 prochains jours. Ils apparaissent hachurés dans le planning, en lecture seule, et sont pris en compte pour les conflits et les créneaux libres.</p>
    <div class="row small" style="margin-bottom:8px">
      ${imp?.dernierImport ? `<span class="pill ok">Dernier import : ${esc(new Date(imp.dernierImport).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</span><span class="pill">${nb} rendez-vous</span>${imp.ignores ? `<span class="pill warn">${esc(imp.ignores)} ligne(s) illisible(s)</span>` : ''}` : '<span class="pill">Aucun import pour l’instant</span>'}
      ${nb ? '<button class="btn small ghost danger" data-act="agenda-effacer">Effacer les rendez-vous importés</button>' : ''}
    </div>
    <details><summary class="small" style="cursor:pointer;font-weight:600">Créer le Raccourci « Agenda vers AgenceManager » (5 minutes)</summary>
      <ol class="steps small">
        <li>App <b>Raccourcis</b> → <b>+</b> → action <b>Rechercher des évènements du calendrier</b> :
          filtre <i>Calendrier</i> <b>n’est pas</b> <i>AgenceManager</i> ; filtre <i>Date de début</i> <b>est dans les prochains</b> <i>31 jours</i> ; limite : désactivée.</li>
        <li>Action <b>Répéter avec chaque élément</b>, et dedans une action <b>Texte</b> contenant exactement :
          <pre class="code">[Date de début]|[Date de fin]|[Toute la journée]|[Calendrier]|[Titre]</pre>
          Pour chaque variable, touchez <i>Élément de la répétition</i> et choisissez la propriété. Pour les deux dates, choisissez le format <b>ISO 8601</b> avec l’heure.</li>
        <li>Après la répétition : action <b>Combiner le texte</b> (<i>Résultats de la répétition</i>, séparateur : <i>Nouvelle ligne</i>).</li>
        <li>Action <b>Texte</b> : première ligne <code>#AGENDA</code>, deuxième ligne la variable <i>Texte combiné</i>.</li>
        <li>Action <b>Obtenir le contenu de l’URL</b> :
          <pre class="code">URL : ${esc(urlIssues)}
Méthode : POST
En-têtes : Authorization = Bearer &lt;clé réservée au Raccourci&gt;
           Accept = application/vnd.github+json
Corps (JSON) : title = Agenda
               body = [Texte]</pre></li>
        <li>Nommez-le <b>Agenda vers AgenceManager</b>. À la première exécution, autorisez l’accès au Calendrier.</li>
        <li><b>Automatique</b> : onglet <i>Automatisation</i> → <b>+</b> → <i>Heure de la journée</i> (ex. 7 h 30, tous les jours) → <i>Exécuter immédiatement</i> → choisissez ce raccourci. Ajoutez-en une seconde à 13 h si vous le souhaitez.</li>
      </ol>
      <p class="tiny faint" style="margin:0">Choisissez dans le filtre les seuls calendriers utiles. Si votre iPhone contient l’agenda professionnel de l’entreprise, vérifiez que sa copie dans votre dépôt privé est autorisée.</p>
    </details>
    <details style="margin-top:8px"><summary class="small" style="cursor:pointer">Importer à la main (essai)</summary>
      <textarea id="agenda-test" placeholder="#AGENDA&#10;2026-10-20T14:00:00+02:00|2026-10-20T15:00:00+02:00|Non|Travail|Comité" style="margin-top:8px;font-family:ui-monospace,monospace;font-size:12px"></textarea>
      <button class="btn small" data-act="agenda-test" style="margin-top:6px">Importer ce texte</button>
    </details>
  </section>`;
}

function sectionAgendaAndroid(cfg, { cal, tel, nb }) {
  const depot = cfg.owner && cfg.repo ? `${cfg.owner}/${cfg.repo}` : 'compte/dépôt';
  const attente = store.list('telOrdres').length;
  return `<section class="card span-2" id="agenda-iphone">
    <header><h2>Agenda du téléphone</h2></header>
    ${!cfg.token ? '<div class="alert info">Activez d’abord la synchronisation ci-dessus : l’agenda passe par le même dépôt.</div>' : ''}
    <p class="small muted" style="margin-top:0">L’app <b>AM Agenda</b> relie l’agenda du téléphone à AgenceManager, dans les deux sens. Vos tâches datées y forment un calendrier « AgenceManager » : déplacez, renommez, supprimez ou créez depuis l’un ou l’autre. Vos autres rendez-vous apparaissent hachurés ici ; touchez-les pour les modifier.</p>
    <div class="row small" style="margin-bottom:8px">
      ${tel ? `<span class="pill ok">Dernier changement reçu : ${esc(new Date(tel.lu).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</span><span class="pill">${nb} rendez-vous</span>${attente ? `<span class="pill warn">${attente} modification(s) en attente du téléphone</span>` : ''}` : '<span class="pill">Téléphone pas encore relié</span>'}
      ${nb ? '<button class="btn small ghost danger" data-act="agenda-effacer">Effacer les rendez-vous importés</button>' : ''}
    </div>
    ${cal.actif ? `<div class="alert warn">Un calendrier est encore publié par lien. AM Agenda le remplace : décochez la case pour supprimer ce lien, et retirez l’abonnement ICSx⁵ du téléphone, sinon vos tâches y seront en double.
      <label class="check" style="margin-top:6px"><input type="checkbox" data-change="cal-actif" checked ${cfg.token ? '' : 'disabled'}> Publier mes tâches et absences par lien</label></div>` : ''}
    <details ${tel ? '' : 'open'}><summary class="small" style="cursor:pointer;font-weight:600">Installer AM Agenda sur le téléphone (5 minutes)</summary>
      <ol class="steps small">
        <li>Sur le téléphone : <a class="btn small" href="${URL_APK_AGENDA}">Télécharger AM Agenda</a>, puis ouvrez le fichier. Autorisez Chrome à installer des applications si Android le demande.</li>
        <li>Créez une <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">clé GitHub réservée à cette app</a> : dépôt de données seul, droit <i>Issues</i> en lecture et écriture, rien d’autre.</li>
        <li>Dans AM Agenda : dépôt <code>${esc(depot)}</code>, la clé, et les calendriers à relier. Touchez <b>Synchroniser maintenant</b>.</li>
        <li>Ouvrez AgenceManager, puis touchez une seconde fois <b>Synchroniser maintenant</b> : vos tâches arrivent dans l’agenda.</li>
        <li>Dans Samsung Calendar, menu ☰ : cochez le calendrier <b>AgenceManager</b>. Pour créer une tâche depuis le téléphone, choisissez ce calendrier.</li>
        <li>Paramètres de l’app AM Agenda → Batterie → <b>Non restreinte</b>, sinon Samsung peut retarder la synchro.</li>
      </ol>
      <p class="tiny faint" style="margin:0">Notes et participants ne sont pas envoyés au téléphone, mais les titres le sont en entier : évitez-y toute information sensible. Vérifiez que la copie de l’agenda professionnel dans votre dépôt privé est autorisée par l’entreprise.</p>
    </details>
  </section>`;
}

function usagesHtml(r) {
  const t = territoire();
  const dispo = USAGES.filter(u => u.territoires.includes(t));
  const an = new Date().getFullYear();
  const legaux = Object.entries(feries(an, { territoire: t, usages: [] })).filter(([d]) => !(d in feries(an, { territoire: 'metropole', usages: [] })));
  return `<div class="f-6 small">
    <div class="muted">Fuseau horaire : <b>${esc(fuseau())}</b>${legaux.length ? ` · Férié${legaux.length > 1 ? 's' : ''} propre${legaux.length > 1 ? 's' : ''} : ${legaux.map(([d, n]) => `${esc(n)} (${esc(fmtJour(d))})`).join(', ')}` : ''}</div>
    ${dispo.length ? `<div style="margin-top:8px;font-weight:600" class="muted">Jours chômés d’usage dans votre agence :</div>
      <div class="chips" style="margin-top:6px">${dispo.map(u => `<label class="chip" style="cursor:pointer"><input type="checkbox" data-change="usage-ferie" data-u="${u.id}" ${(r.usagesFeries ?? []).includes(u.id) ? 'checked' : ''} style="accent-color:var(--accent)"> ${esc(u.nom)}</label>`).join('')}</div>
      <div class="tiny faint" style="margin-top:4px">Selon votre accord d’entreprise. Ces jours sont traités comme fériés (planning, créneaux libres, effectif).</div>` : ''}
  </div>`;
}

function sectionBO(cfg) {
  const b = reglagesBO();
  // Après la reprise, l'ancien outil n'est plus lu que pour signaler ses changements (étape 4).
  if (repriseFaite(b)) {
    return `<section class="card span-2" id="back-office"><header><h2>Outil back office</h2></header>
      <p class="small bo-ancien-lien" style="margin:0">Repris dans AgenceManager le ${esc(new Date(b.migreLe).toLocaleDateString('fr-FR'))}. L’ancien outil n’est plus lu que pour signaler ses changements${b.actif ? '' : ' (lecture désactivée)'}.${b.actif && bo.message ? ` <span class="muted">${esc(bo.message)}</span>` : ''}</p></section>`;
  }
  const eqBO = Object.entries(boEquipe());
  const am = equipe();
  const sugg = Object.fromEntries(proposerCorrespondances(boEquipe(), am).map(s => [s.boId, s]));
  const nomAM = id => { const c = am.find(x => x.id === id); return c ? `${c.prenom} ${c.nom ?? ''}`.trim() : ''; };
  return `<section class="card span-2" id="back-office">
    <header><h2>Outil back office</h2>${b.actif && bo.message ? `<span class="pill ${/illisible|non lu|indisponibles/.test(bo.message) ? 'danger' : 'ok'}">${esc(bo.message.split(' : ')[0])}</span>` : ''}</header>
    <p class="small muted" style="margin-top:0">Relie AgenceManager à l’outil « Rotation back office » (lecture seule) : ses absences apparaissent ici, et ses changements sont signalés après la reprise.</p>
    ${!cfg.token ? '<div class="alert info">Activez d’abord la synchronisation ci-dessus : la lecture passe par votre clé GitHub.</div>' : ''}
    <label class="check"><input type="checkbox" data-change="bo-actif" ${b.actif ? 'checked' : ''} ${cfg.token ? '' : 'disabled'}> Lire l’outil back office</label>
    ${b.actif ? `
      ${bo.message ? `<p class="small" style="margin:8px 0;${/illisible|non lu|indisponibles/.test(bo.message) ? 'color:var(--danger)' : ''}">${esc(bo.message)}</p>` : '<p class="small muted">Lecture à la prochaine synchronisation.</p>'}
      <details ${/illisible/.test(bo.message) ? 'open' : ''}><summary class="small" style="cursor:pointer">Accès à ses données (une fois)</summary>
        <p class="small" style="margin:6px 0">Sur github.com : Settings → Developer settings → Fine-grained tokens → votre clé → <i>Repository access</i> : cochez aussi <b>${esc(b.depot.split('/')[1] ?? b.depot)}</b> → <i>Permissions</i> : <b>Contents</b> en lecture suffit pour ce dépôt → Update.</p>
        <label class="field" style="max-width:420px"><span>Dépôt de données du back office</span><input type="text" value="${esc(b.depot)}" data-change="bo-depot" autocapitalize="off" spellcheck="false"></label>
      </details>
      ${eqBO.length ? `<h3 style="margin:14px 0 6px">Correspondance des collaborateurs</h3>
        <div class="list">${eqBO.map(([boId, c]) => {
          const choisi = b.correspondance[boId] ?? '';
          const s = sugg[boId];
          const aVerifier = choisi && s?.amId === choisi && s.certitude === 'probable';
          return `<div class="item" style="cursor:default;flex-wrap:wrap">
            <div class="what" style="min-width:140px"><div class="title">${esc(c.nom)}</div><div class="meta">Back office${c.actif === false ? ' · inactif' : ''}</div></div>
            <span class="faint">→</span>
            <select data-change="bo-corr" data-bo="${esc(boId)}" style="max-width:240px" aria-label="Correspondant de ${esc(c.nom)}">
              <option value="">Non relié</option>
              ${am.map(a => `<option value="${esc(a.id)}"${a.id === choisi ? ' selected' : ''}>${esc(nomAM(a.id))}</option>`).join('')}
            </select>
            ${aVerifier ? '<span class="pill warn">orthographe différente : à vérifier</span>' : ''}
            ${!choisi && s?.amId ? `<span class="pill">suggestion : ${esc(nomAM(s.amId))}</span>` : ''}
          </div>`;
        }).join('')}</div>
        <div class="row" style="margin-top:8px"><button class="btn small" data-act="bo-suggestions">Compléter avec les suggestions</button></div>
        <p class="tiny faint" style="margin:8px 0 0">Les absences d’un collaborateur non relié ne sont pas reprises. Pour modifier une absence du back office, faites-le dans l’outil back office.</p>` : ''}` : ''}
  </section>`;
}

// Application Mac (artefact Claude) : installation, puis accès au Mac dans la fenêtre de l'app.
function carteBureau() {
  if (!bureau.artefact) return '';
  if (!bureau.app) {
    const corps = {
      available: '<p class="small muted" style="margin-top:0">Installez AgenceManager comme application Mac : une fenêtre et une icône à elle, et la synchro avec l’iPhone.</p><div class="row"><button class="btn primary" data-act="bureau-installer">Installer l’app</button></div>',
      installed: '<p class="small muted" style="margin:0">L’app est installée : ouvrez-la depuis le Dock ou depuis Applications › Claude Apps.</p>',
    }[bureau.installation] ?? '<p class="small muted" style="margin:0">Pour l’installer, ouvrez cette page dans l’app Claude sur le Mac, puis « Installer l’app ».</p>';
    return `<section class="card"><header><h2>Application Mac</h2></header>${corps}</section>`;
  }
  const ok = bureau.acces === 'granted';
  return `<section class="card">
    <header><h2>Application Mac</h2><span class="pill ${ok ? 'ok' : 'warn'}">${ok ? 'Accès autorisé' : 'Accès à autoriser'}</span></header>
    ${ok
      ? '<p class="small muted" style="margin-top:0">La synchro avec l’iPhone, le back office et le calendrier passent par le Mac. Une copie des données est tenue dans Bibliothèque › Application Support › AgenceManager, et les exports vont dans Téléchargements.</p>'
      : `<p class="small muted" style="margin-top:0">L’app a besoin de l’accès au Mac pour joindre GitHub (synchro avec l’iPhone, back office, calendrier), garder une copie des données et enregistrer les exports. Claude affiche sa propre demande.</p>
    <div class="row"><button class="btn primary" data-act="bureau-autoriser">${bureau.acces === 'denied' ? 'Ouvrir les autorisations' : 'Autoriser l’accès'}</button></div>`}
    <p class="tiny faint" style="margin:10px 0 0">Pour reprendre les données du site ou de l’iPhone : « Connecter un autre appareil » sur l’autre appareil, puis ici « Scanner le code du Mac » › « Coller le lien de jumelage ».${bureau.dictee ? '' : ' Dictée : appuyez deux fois sur la touche fn (🌐).'} Raccourcis : ⌘1 à ⌘7 pour les vues, ⌘N pour une tâche.</p>
  </section>`;
}

// Back office dans AgenceManager : réglages de la rotation, programme du jour, exceptions de calendrier.
function sectionBOFusion() {
  const b = reglagesBO();
  if (!boActif()) {
    return `<section class="card span-2" id="back-office-fusion"><header><h2>Back office dans AgenceManager</h2></header>
      <p class="small muted" style="margin:0">Les écrans du back office (planning, bureaux, équité, activité, carte du jour) apparaissent après la synchro avec l’appareil où ses données ont été reprises.</p></section>`;
  }
  const reprise = b.migration ? `<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px"><span class="pill ok">Reprise faite le ${esc(new Date(b.migreLe).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</span></div>
      ${ancienOutilModifie(b, bo.cache?.sha) ? '<div class="alert warn bo-ancien-modifie" style="margin-bottom:10px">L’ancien outil back office a changé depuis la reprise : ces changements ne sont pas lus par AgenceManager. Saisissez-les ici.</div>' : ''}`
    : '';
  const regle = (k, lib) => `<label class="check"><input type="checkbox" data-change="bo-reglage" data-k="${k}" ${b[k] !== false ? 'checked' : ''}> ${lib}</label>`;
  const tache = t => `<div class="row bo-tache-reglage" style="flex-wrap:wrap;gap:6px;margin-bottom:6px">
    <input type="text" value="${esc(t.nom)}" data-change="bo-tache" data-id="${esc(t.id)}" data-k="nom" aria-label="Nom de la tâche" style="flex:2 1 160px">
    <input type="text" value="${esc(t.desc ?? '')}" data-change="bo-tache" data-id="${esc(t.id)}" data-k="desc" placeholder="Description" aria-label="Description" style="flex:3 1 200px">
    <select data-change="bo-tache" data-id="${esc(t.id)}" data-k="creneau" aria-label="Créneau" style="flex:1 1 110px"><option value="matin"${t.creneau !== 'apresmidi' ? ' selected' : ''}>Matin</option><option value="apresmidi"${t.creneau === 'apresmidi' ? ' selected' : ''}>Après-midi</option></select>
    <input type="number" min="1" value="${esc(t.ordre ?? '')}" data-change="bo-tache" data-id="${esc(t.id)}" data-k="ordre" data-num aria-label="Ordre" style="width:70px">
    <button class="btn small ghost" data-act="bo-tache-suppr" data-id="${esc(t.id)}" aria-label="Supprimer ${esc(t.nom)}">✕</button></div>`;
  const exceptions = store.list('boCalendrier').sort((x, y) => x.id.localeCompare(y.id));
  return `<section class="card span-2" id="back-office-fusion"><header><h2>Back office</h2></header>
    ${reprise}
    <div class="fields">
      <label class="field f-2"><span>Personnes par jour</span><select data-change="bo-reglage" data-k="parJour" data-num><option value="1"${+b.parJour !== 2 ? ' selected' : ''}>1</option><option value="2"${+b.parJour === 2 ? ' selected' : ''}>2</option></select></label>
      <label class="field f-2"><span>Seuil d’effectif (jours à risque)</span><input type="number" min="1" value="${esc(b.seuil || '')}" data-change="bo-reglage" data-k="seuil" data-num></label>
      <label class="field f-2"><span>Début de la rotation</span><input type="date" value="${esc(b.debut)}" data-change="bo-reglage" data-k="debut"></label>
      <label class="field f-3"><span>Rotation des bureaux</span><select data-change="bo-reglage" data-k="bureauxRythme"><option value="semaine"${b.bureauxRythme !== 'jour' ? ' selected' : ''}>Chaque semaine</option><option value="jour"${b.bureauxRythme === 'jour' ? ' selected' : ''}>Chaque jour</option></select></label>
    </div>
    <div class="stack" style="margin-top:8px"><span class="tiny muted">Règles souples (respectées quand c’est possible)</span>
      ${regle('pasDeSuite', 'Pas deux tours de suite')}${regle('lundiLundi', 'Pas deux lundis de suite')}${regle('vendrediLundi', 'Pas le lundi après un vendredi')}</div>
    <h3 style="margin:14px 0 6px">Programme du jour</h3>
    ${tachesBO().map(tache).join('') || '<p class="small muted">Aucune tâche.</p>'}
    <button class="btn small" data-act="bo-tache-ajout">+ Tâche</button>
    <h3 style="margin:14px 0 6px">Exceptions de calendrier</h3>
    <ul class="stack bo-exceptions" style="list-style:none;padding:0;margin:0">${exceptions.map(x => `<li class="row"><b>${esc(fmtJour(x.id))} ${x.id.slice(0, 4)}</b>
      <span class="pill ${x.etat === 'ferme' ? 'danger' : 'ok'}">${x.etat === 'ferme' ? 'Fermé' : 'Ouvert'}</span><span class="small">${esc(x.motif || '')}</span><span class="spacer"></span>
      <button class="btn small ghost" data-act="bo-cal-retirer" data-date="${esc(x.id)}">Retirer</button></li>`).join('') || '<li class="small muted">Aucune. Fermez ou ouvrez un jour depuis Back office › Planning (touchez le jour).</li>'}</ul>
  </section>`;
}
