// Reprise des données de l'ancien outil « Rotation back office » : aperçu, contrôle de conformité, application.
// Lit la dernière copie lue par la synchro (bo.cache) et le moteur de l'ancien outil (moteurBO), sans accès réseau.

import { store, bo, boEquipe, equipe, moi, reglagesBO, today, sync, nomCollab, moteurAncien, moteurBO } from './ctx.js';
import { esc, ouvrirDialogue, toast, ICONES } from './dom.js';
import { planReprise, entreeDeReprise, comparer, versAM, ecrireReprise } from '../core/migrationBO.js';
import { calculerRotation } from '../core/rotation.js';
import { addDays, fmtJour } from '../core/dates.js';

const MAX_ECARTS = 40;
// pluriel(5, 'fiche créée', 'fiches créées') → « 5 fiches créées » ; sans forme plurielle donnée, ajoute un s au dernier mot.
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

function ecrireCorrespondance(boId, amId) {
  const b = store.reglages().backoffice ?? {};
  const corr = { ...(b.correspondance ?? {}) };
  if (amId) corr[boId] = amId; else delete corr[boId];
  store.put('reglages', { ...store.reglages(), id: 'general', backoffice: { ...b, correspondance: corr } });
}

export function ouvrirReprise() {
  if (!bo.cache?.payload) return toast('Lisez d’abord l’outil back office (Réglages › Outil back office), puis synchronisez.');
  const membres = Object.entries(boEquipe()).filter(([, v]) => v && !v._del)
    .sort(([, a], [, b]) => (a.ordre ?? 99) - (b.ordre ?? 99) || String(a.nom).localeCompare(String(b.nom)));
  const nomBO = id => boEquipe()[id]?.nom ?? id;
  const nom = id => (store.get('equipe', id) ? nomCollab(id) : nomBO(id.replace(/^bo-/, '')));
  // Copie figée à l'ouverture : une synchro pendant l'aperçu ne mélange pas deux copies (plan, contrôle et sha).
  const payload = bo.cache.payload, sha = bo.cache.sha ?? '';
  let ancien = null, erreurMoteur = '';

  ouvrirDialogue(`
    <div class="dlg-head"><h2>Reprendre les données du back office</h2>
      <button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <div class="dlg-body stack" id="f-reprise">
      <div class="row" style="flex-wrap:wrap;gap:6px"><span class="small muted">Copie du back office lue le ${esc(new Date(bo.cache.lu).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}. Son dépôt n’est jamais modifié.</span>
        <button class="btn small ghost" data-rep-relire>Relire maintenant</button></div>
      <h3 style="margin:6px 0 0">Contrôle : ancien outil contre AgenceManager</h3>
      <div class="rep-conformite small">Calcul en cours…</div>
      <div id="rep-ecarts"></div>
      <label class="check rep-vu" hidden><input type="checkbox" name="vu"> J’ai vu ces écarts</label>
      <div class="alert info small">Après « Appliquer », saisissez les absences dans AgenceManager : ce qui sera ajouté ensuite dans l’ancien outil ne sera plus lu. Pour reprendre une copie plus récente, annulez puis reprenez (tant que rien n’a été modifié).</div>
      <h3 style="margin:6px 0 0">Équipe</h3>
      <div class="list rep-equipe">${membres.map(([id, m]) => `<div class="item" style="cursor:default;flex-wrap:wrap">
        <div class="what" style="min-width:140px"><div class="title">${esc(m.nom)}</div><div class="meta">Back office${m.actif === false ? ' · hors rotation' : ''}</div></div>
        <span class="faint">→</span>
        <select data-rep-corr data-bo="${esc(id)}" aria-label="Fiche de ${esc(m.nom)}" style="max-width:240px">
          <option value="">Créer une fiche</option>
          ${equipe().filter(c => c.origine !== 'bo-migration').map(c => `<option value="${esc(c.id)}"${reglagesBO().correspondance?.[id] === c.id ? ' selected' : ''}>${esc(nomCollab(c.id))}</option>`).join('')}
        </select></div>`).join('')}</div>
      <div id="rep-alertes"></div>
      <div id="rep-donnees"></div>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" data-close>Annuler</button>
      <button class="btn primary" data-rep-appliquer disabled>Appliquer</button></div>`, {
    onMount: (dlg, fermer) => {
      const racine = dlg.firstElementChild; // recréé à chaque ouverture, contrairement à #dlg
      const $ = s => racine.querySelector(s);
      let plan = null;
      const majApercu = () => {
        const corr = reglagesBO().correspondance ?? {};
        const collabsAM = store.list('equipe'), absencesAM = store.list('absences');
        plan = planReprise(payload, { correspondance: corr, collabsAM, absencesAM, moi: moi() });
        const r = plan.rapport;
        $('#rep-alertes').innerHTML = [
          ...r.conflits.map(c => `<div class="alert danger rep-conflit">${esc(nomCollab(c.amId))} est choisi pour ${c.boIds.map(b => esc(nomBO(b))).join(' et ')}. Une fiche ne peut correspondre qu’à une personne du back office.</div>`),
          ...r.moi.map(b => `<div class="alert warn">${esc(nomBO(b))} est relié à votre fiche : vous ne prenez pas de tours, cette personne sortirait de la rotation.</div>`),
        ].join('');
        const nbAbs = plan.absences.length - r.doublons.length;
        const absNom = id => { const a = plan.absences.find(x => x.id === id) ?? store.get('absences', id); return a ? `${nom(a.collab)}, ${fmtJour(a.du)}${a.au && a.au !== a.du ? ` → ${fmtJour(a.au)}` : a.au ? '' : ', sans fin'}` : id; };
        $('#rep-donnees').innerHTML = `<p class="small" style="margin:0">${pluriel(plan.collabs.length - r.crees.length, 'fiche complétée', 'fiches complétées')}, ${pluriel(r.crees.length, 'fiche créée', 'fiches créées')} ;
          ${pluriel(nbAbs, 'absence reprise', 'absences reprises')}, ${pluriel(Object.keys(plan.boJournal).length, 'jour')} de journal, ${pluriel(Object.keys(plan.boTaches).length, 'tâche')} du programme.</p>
          ${r.doublons.length ? `<details class="rep-doublons"><summary class="small">${pluriel(r.doublons.length, 'absence')} déjà dans AgenceManager (celle d’AgenceManager est gardée)</summary>
            <ul class="small">${r.doublons.map(d => `<li>${esc(absNom(d.bo))}</li>`).join('')}</ul></details>` : ''}
          ${r.chevauchements.length ? `<details class="rep-chev" open><summary class="small">${pluriel(r.chevauchements.length, 'chevauchement')} à vérifier après la reprise (les deux absences sont gardées)</summary>
            <ul class="small">${r.chevauchements.map(c => `<li>Back office : ${esc(absNom(c.bo))} · AgenceManager : ${esc(absNom(c.am))}</li>`).join('')}</ul></details>` : ''}`;
        majConformite();
      };
      const majConformite = () => {
        const bouton = $('[data-rep-appliquer]'), vu = $('.rep-vu');
        let bloque = plan.rapport.conflits.length > 0;
        if (erreurMoteur) {
          $('.rep-conformite').innerHTML = `<div class="alert danger">Contrôle impossible : ${esc(erreurMoteur)}. La reprise reste bloquée tant que le contrôle n’a pas été fait.</div>`;
          $('#rep-ecarts').innerHTML = ''; vu.hidden = true; bouton.disabled = true; return;
        }
        if (!ancien) { bouton.disabled = true; return; }
        const corr = reglagesBO().correspondance ?? {};
        const nouveau = calculerRotation({ ...ancien.periode, ...entreeDeReprise(plan, { collabsAM: store.list('equipe'), absencesAM: store.list('absences'), moi: moi(), coupure: today() }) });
        const r = comparer(ancien.jours, nouveau, { vers: versAM(corr), aujourdhui: today() });
        const passes = r.diffs.filter(d => d.passe), futurs = r.diffs.length - passes.length;
        $('.rep-conformite').innerHTML = `<b>${pluriel(r.identiques, 'jour identique', 'jours identiques')}, ${pluriel(r.diffs.length, 'différence')}</b>
          <span class="muted">(du ${esc(fmtJour(ancien.periode.from))} ${ancien.periode.from.slice(0, 4)} au ${esc(fmtJour(ancien.periode.to))} ${ancien.periode.to.slice(0, 4)})</span>
          ${passes.length ? `<div class="alert danger" style="margin-top:6px">${pluriel(passes.length, 'jour passé', 'jours passés')} changerai${passes.length > 1 ? 'ent' : 't'} : la reprise est bloquée.</div>` : ''}`;
        const qui = ids => ids.map(nom).join(', ') || 'personne';
        const ligne = d => `<li class="rep-diff"><b>${esc(fmtJour(d.date))} ${d.date.slice(0, 4)}</b>${d.passe ? ' <span class="pill danger">passé</span>' : ''}
          ${esc(qui([...new Set([...d.ancien.matin, ...d.ancien.apresmidi])]))} → ${esc(d.nouveau ? qui([...new Set([...d.nouveau.matin, ...d.nouveau.apresmidi])]) : '?')}
          <span class="small muted">${esc(d.cause)}</span></li>`;
        $('#rep-ecarts').innerHTML = r.diffs.length ? `<ul class="stack small" style="list-style:none;padding:0;margin:0">${r.diffs.slice(0, MAX_ECARTS).map(ligne).join('')}</ul>
          ${r.diffs.length > MAX_ECARTS ? `<p class="small muted">et ${r.diffs.length - MAX_ECARTS} autres.</p>` : ''}` : '';
        vu.hidden = !futurs;
        bloque ||= passes.length > 0 || (futurs > 0 && !vu.querySelector('input').checked);
        bouton.disabled = bloque;
      };
      racine.addEventListener('change', e => {
        if (e.target.matches('[data-rep-corr]')) { ecrireCorrespondance(e.target.dataset.bo, e.target.value); majApercu(); }
        if (e.target.name === 'vu') majConformite();
      });
      $('[data-rep-relire]').addEventListener('click', async () => {
        toast('Lecture du back office…');
        await sync.lancer();
        fermer(); ouvrirReprise();
      });
      $('[data-rep-appliquer]').addEventListener('click', () => {
        if ($('[data-rep-appliquer]').disabled) return;
        try {
          ecrireReprise(store, plan, { quand: new Date().toISOString().slice(0, 16), coupure: today(), source: { depot: reglagesBO().depot ?? '', sha } });
        } catch (e) { return toast(e.message); }
        fermer();
        toast(`Back office repris : ${pluriel(plan.absences.length - plan.rapport.doublons.length, 'absence')}, ${pluriel(Object.keys(plan.boJournal).length, 'jour')} de journal.`);
        location.hash = '#/backoffice';
      });
      majApercu();
      // Ancien moteur : une fois par ouverture (ses résultats ne dépendent pas de la correspondance).
      const m = moteurBO();
      const from = plan.reglagesBO.debut || addDays(today(), -365), to = addDays(today(), 183);
      if (!m?.html) { erreurMoteur = 'le moteur de l’ancien outil n’a pas encore été lu (synchronisez en ligne une fois)'; majConformite(); return; }
      moteurAncien(m.html, payload, { from, to })
        .then(jours => { ancien = { jours, periode: { from, to } }; })
        .catch(e => { erreurMoteur = e.message; })
        .finally(() => { if (racine.isConnected) majConformite(); });
    },
  });
}
