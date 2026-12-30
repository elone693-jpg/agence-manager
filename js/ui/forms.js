// Formulaires : tâche, absence, collaborateur.

import { store, equipe, equipeActive, cat, conflitsDe, today, nomCollab, reglagesBO, moi } from './ctx.js';
import { boActif } from './bo.js';
import { absenceDuFormulaire, analyserSaisieMasse, absencesDeSaisie, terminerLaVeille } from '../core/saisieAbsences.js';
import { esc, ouvrirDialogue, toast, confirmer, telecharger, ICONES } from './dom.js';
import { STATUTS, PRIOS, FREQS, instances, JOURS_MAX, joursTache, decalerOuvres, auAStocker } from '../core/agenda.js';
import { TYPES_ABSENCE } from '../core/defaults.js';
import { fmtLong, fmtJour, toMin, toHHMM, dow } from '../core/dates.js';
import { buildIcs } from '../core/ics.js';
import { statutGroupe, suiviInitial, absencesSaisie } from '../core/groupe.js';
import { nomComplet } from '../core/equipe.js';
import { AVATARS, teinteCollab } from './palette.js';

const opts = (list, val) => list.map(o => `<option value="${esc(o.id)}"${o.id === val ? ' selected' : ''}>${esc(o.nom)}</option>`).join('');
const PORTIONS = [{ id: 'journee', nom: 'Journée' }, { id: 'matin', nom: 'Matin' }, { id: 'apresmidi', nom: 'Après-midi' }];
const JOURS_COURTS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.'];
const REPETITIONS = [{ id: 'non', nom: 'Non' }, { id: 'hebdo', nom: 'Chaque semaine' }, { id: 'quinzaine', nom: 'Une semaine sur deux' }, { id: 'mensuel', nom: 'Chaque mois' }];
const RANGS = [1, 2, 3, 4, 5].map(n => ({ id: String(n), nom: n === 1 ? '1er' : n === 5 ? 'Dernier' : `${n}e` }));
const JOURS_LONGS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'].map((nom, i) => ({ id: String(i), nom }));

// ---------- Tâche ----------
// id : tâche existante ; occ : date de l'occurrence ouverte (tâche récurrente) ; preset : valeurs initiales.
export function ouvrirTache({ id = null, occ = null, preset = {}, onSave } = {}) {
  const existante = id ? store.get('taches', id) : null;
  const t = existante ? { ...existante } : {
    titre: '', cat: store.reglages().categorieDefaut, date: today(), debut: '', fin: '', collabs: [], statut: 'afaire', prio: 'normale', notes: '', ...preset,
  };
  if (!existante && t.debut && !t.fin) t.fin = toHHMM(toMin(t.debut) + (cat(t.cat).duree ?? 60));
  const recurrente = !!existante?.rec?.freq;
  const occStatut = recurrente && occ ? (existante.occ?.[occ]?.statut ?? 'afaire') : null;
  const obligations = store.list('obligations').filter(o => o.actif);

  const html = `
    <div class="dlg-head"><h2>${existante ? 'Modifier la tâche' : 'Nouvelle tâche'}</h2>
      <button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <form class="dlg-body" id="f-tache" autocomplete="off">
      ${recurrente && occ ? `<div class="alert info">${ICONES.repete.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} Occurrence du ${esc(fmtLong(occ))}.
        <div class="row" style="margin-top:8px">
          <button type="button" class="btn small" data-occ="fait">${occStatut === 'fait' ? 'Marquer à faire' : 'Marquer terminée'}</button>
          <button type="button" class="btn small" data-occ="detacher">Modifier seulement celle-ci</button>
          <button type="button" class="btn small danger" data-occ="annuler">Annuler cette occurrence</button>
        </div><div class="tiny" style="margin-top:6px">Les champs ci-dessous modifient toute la série.</div></div>` : ''}
      <div class="fields">
        <label class="field f-6"><span>Titre</span><input type="text" name="titre" value="${esc(t.titre)}" required autofocus placeholder="Ex. Double écoute"></label>
        <label class="field f-3"><span>Catégorie</span><select name="cat">${opts(store.categories(), t.cat)}</select></label>
        <label class="field f-3"><span>Date <span class="faint">(vide = à planifier)</span></span><input type="date" name="date" value="${esc(t.date)}"></label>
        <label class="field f-3" data-au><span>Dernier jour (inclus) <span class="faint">(${JOURS_MAX} jours ouvrés au plus)</span></span><input type="date" name="au" value="${esc(t.au ?? '')}"></label>
        <label class="field f-2"><span>Début</span><input type="time" name="debut" value="${esc(t.debut)}" step="300"></label>
        <label class="field f-2"><span>Fin</span><input type="time" name="fin" value="${esc(t.fin)}" step="300"></label>
        <label class="field f-2"><span>Priorité</span><select name="prio">${opts(PRIOS, t.prio)}</select></label>
      </div>
      <div class="stack"><span class="small muted" style="font-weight:600">Collaborateurs concernés</span>
        <div class="chips" id="t-collabs">${equipeActive().map(c => `<button type="button" class="chip" data-collab="${esc(c.id)}" aria-pressed="${t.collabs?.includes(c.id)}"><span class="dot" style="--c:${esc(teinteCollab(c.couleur))}"></span>${esc(nomComplet(c))}</button>`).join('') || '<span class="small faint">Ajoutez votre équipe dans l’onglet Équipe.</span>'}</div>
        <label class="check" data-retire-bo><input type="checkbox" name="retireBO" ${t.retireBO ? 'checked' : ''}> Formation : retirer du back office
          <span class="tiny faint">(les collaborateurs cochés sont absents « Formation » sur cette plage)</span></label>
        <div id="t-suivi"></div>
      </div>
      <div class="fields">
        <label class="field f-2"><span>Statut</span><select name="statut">${opts(STATUTS, t.statut)}</select></label>
        <label class="field f-2"><span>Répétition</span><select name="freq">${opts(FREQS, t.rec?.freq ?? '')}</select></label>
        <label class="field f-2"><span>Jusqu’au</span><input type="date" name="jusqu" value="${esc(t.rec?.jusqu ?? '')}"></label>
        <label class="field f-6"><span>Obligation suivie</span><select name="oblig"><option value="">Aucune</option>${opts(obligations.map(o => ({ id: o.id, nom: o.titre })), t.oblig)}</select></label>
        <label class="field f-6"><span>Notes</span><textarea name="notes" placeholder="Points à aborder… (pas de données de santé)">${esc(t.notes)}</textarea></label>
      </div>
      <div id="t-conflits"></div>
    </form>
    <div class="dlg-foot">
      ${existante ? `<button class="btn danger" data-act-local="suppr">Supprimer</button><button class="btn" data-act-local="ics" title="Ajouter au Calendrier">${ICONES.calendrier}</button>` : ''}
      <span class="spacer"></span>
      <button class="btn" data-close>Annuler</button>
      <button class="btn primary" type="submit" form="f-tache">Enregistrer</button>
    </div>`;

  ouvrirDialogue(html, {
    onMount: (dlg, fermer) => {
      const f = dlg.querySelector('#f-tache');
      const collabs = new Set(t.collabs ?? []);
      const faitPar = new Set(suiviInitial(t));
      // Retrait du back office et suivi par personne : tâche datée, non répétée ; suivi à partir de 2 collaborateurs.
      const suiviVisible = () => collabs.size >= 2 && !f.elements.freq.value;
      const majGroupe = () => {
        dlg.querySelector('[data-retire-bo]').hidden = !f.elements.date.value || !!f.elements.freq.value;
        dlg.querySelector('[data-au]').hidden = !!f.elements.freq.value;
        const noms = new Map(equipe().map(c => [c.id, nomComplet(c)]));
        dlg.querySelector('#t-suivi').innerHTML = suiviVisible() ? `<div class="stack" style="margin-top:6px"><span class="small muted" style="font-weight:600">Suivi par personne</span>
          <div class="row" style="flex-wrap:wrap;gap:4px 12px">${[...collabs].map(c => `<label class="check"><input type="checkbox" name="faitPar" value="${esc(c)}" ${faitPar.has(c) ? 'checked' : ''}> ${esc(noms.get(c) ?? c)}</label>`).join('')}</div></div>` : '';
      };
      const lireForm = () => {
        const v = Object.fromEntries(new FormData(f));
        return { ...t, titre: v.titre.trim(), cat: v.cat, date: v.date, au: v.au && v.date && v.au > v.date && !v.freq ? v.au : undefined, debut: v.debut, fin: v.fin, prio: v.prio, statut: v.statut,
          notes: v.notes, oblig: v.oblig || undefined, collabs: [...collabs], retireBO: v.retireBO === 'on' && !v.freq && v.date ? true : undefined,
          faitPar: suiviVisible() ? [...faitPar] : undefined,
          rec: v.freq ? { freq: v.freq, ...(v.jusqu ? { jusqu: v.jusqu } : {}) } : undefined, id: existante ? id : undefined };
      };
      const majConflits = () => {
        const cand = lireForm();
        const cs = conflitsDe({ ...cand, key: existante ? (recurrente ? `${id}@${occ}` : id) : '__new' });
        dlg.querySelector('#t-conflits').innerHTML = cs.length ? `<div class="alert warn">${cs.map(c => esc(c.texte)).join('<br>')}</div>` : '';
      };
      f.addEventListener('input', e => {
        if (e.target.name === 'debut' && e.target.value) {
          const fin = f.elements.fin; const d = toMin(e.target.value);
          if (!fin.value || toMin(fin.value) <= d) fin.value = toHHMM(Math.min(d + (cat(f.elements.cat.value).duree ?? 60), 23 * 60 + 55));
        }
        if (e.target.name === 'faitPar') e.target.checked ? faitPar.add(e.target.value) : faitPar.delete(e.target.value);
        if (['date', 'freq'].includes(e.target.name)) majGroupe();
        majConflits();
      });
      dlg.querySelector('#t-collabs').addEventListener('click', e => {
        const b = e.target.closest('[data-collab]'); if (!b) return;
        const c = b.dataset.collab;
        collabs.has(c) ? collabs.delete(c) : collabs.add(c);
        b.setAttribute('aria-pressed', collabs.has(c));
        majGroupe();
        majConflits();
      });
      majGroupe();
      majConflits();

      f.addEventListener('submit', e => {
        e.preventDefault();
        const v = lireForm();
        if (!v.titre) return toast('Le titre est obligatoire.');
        if (v.debut && v.fin && toMin(v.fin) <= toMin(v.debut)) return toast('La fin doit être après le début.');
        if (v.rec && !v.date) return toast('Une tâche répétée a besoin d’une date de départ.');
        const auSaisi = f.elements.au.value;
        if (auSaisi && !v.rec && v.date && auSaisi < v.date) return toast('Le dernier jour doit être après la date.');
        const jours = v.au ? joursTache({ date: v.date, au: v.au }) : [];
        if (jours.length === JOURS_MAX && decalerOuvres(jours.at(-1), 1) <= v.au) return toast(`${JOURS_MAX} jours ouvrés au plus : faites plusieurs tâches.`);
        if (v.au && dow(v.date) > 4) return toast('Une tâche sur plusieurs jours commence un jour ouvré.');
        v.au = v.au ? auAStocker(v) : undefined;
        if (!v.au) delete v.au;
        if (!v.debut) v.fin = '';
        if (v.faitPar) Object.assign(v, statutGroupe({ statut: v.statut, ancien: existante?.statut ?? 'afaire', faitPar: v.faitPar, collabs: v.collabs }));
        else delete v.faitPar;
        if (!v.retireBO) delete v.retireBO;
        if (v.statut === 'fait' && existante?.statut !== 'fait') v.faitLe = today();
        if (!v.rec) delete v.rec;
        if (!v.oblig) delete v.oblig;
        const newId = store.put('taches', v);
        fermer();
        toast(existante ? 'Tâche modifiée' : 'Tâche ajoutée');
        onSave?.(newId);
      });

      dlg.querySelectorAll('[data-occ]').forEach(b => b.onclick = () => {
        const occs = { ...(existante.occ ?? {}) };
        if (b.dataset.occ === 'fait') occs[occ] = { ...occs[occ], statut: occStatut === 'fait' ? 'afaire' : 'fait' };
        if (b.dataset.occ === 'annuler') occs[occ] = { ...occs[occ], annule: true };
        if (b.dataset.occ === 'detacher') {
          occs[occ] = { ...occs[occ], annule: true };
          store.patch('taches', id, { occ: occs });
          const { id: _x, rec: _r, occ: _o, _t: _tt, ...base } = existante;
          const nid = store.put('taches', { ...base, date: occ, statut: occStatut ?? 'afaire' });
          fermer();
          return ouvrirTache({ id: nid });
        }
        store.patch('taches', id, { occ: occs });
        fermer();
        toast(b.dataset.occ === 'annuler' ? 'Occurrence annulée' : 'Occurrence mise à jour');
      });

      dlg.querySelector('[data-act-local="suppr"]')?.addEventListener('click', async () => {
        fermer();
        if (!(await confirmer(recurrente ? 'Supprimer toute la série ?' : 'Supprimer cette tâche ?', { ok: 'Supprimer', danger: true }))) return;
        const sauvegarde = store.get('taches', id);
        store.remove('taches', id);
        toast('Tâche supprimée', { action: 'Annuler', onAction: () => store.put('taches', { ...sauvegarde, id }) });
      });
      dlg.querySelector('[data-act-local="ics"]')?.addEventListener('click', () => {
        const d = occ ?? existante.date;
        if (!d) return toast('Donnez une date à la tâche d’abord.');
        // Tâche sur plusieurs jours (fiche ouverte sans occurrence) : tous ses jours.
        const inst = instances([{ ...existante, id, rec: undefined, date: d }], d, occ ? d : (joursTache(existante).at(-1) ?? d));
        telecharger(`${existante.titre.replace(/[^\p{L}\d -]/gu, '').slice(0, 40) || 'tache'}.ics`,
          buildIcs({ insts: inst, equipe: equipe(), categorie: cat, rappelMinutes: store.reglages().rappelMinutes }), 'text/calendar');
      });
    },
  });
}

// ---------- Absence ----------
export function ouvrirAbsence({ id = null, preset = {}, onSave } = {}) {
  // Absence calculée depuis une tâche groupée (formation) : elle se modifie par la tâche.
  if (id?.startsWith('tache:')) return ouvrirTache({ id: id.split(':')[1] });
  if (id?.startsWith('bo:')) {
    return toast('Absence saisie dans l’outil back office : modifiez-la là-bas.', { action: 'Ouvrir', onAction: () => { const u = reglagesBO().page; if (/^https:\/\//.test(u ?? '')) window.open(u, '_blank', 'noopener'); } });
  }
  const existante = id ? store.get('absences', id) : null;
  const a = existante ?? { collab: equipeActive()[0]?.id, type: 'conges', du: today(), au: today(), portionDebut: 'journee', portionFin: 'journee', statut: 'validee', note: '', ...preset };
  const rep = !a.rec ? 'non' : a.rec.freq === 'mensuel' ? 'mensuel' : a.rec.tous === 2 ? 'quinzaine' : 'hebdo';
  if (!equipe().length) return toast('Ajoutez d’abord un collaborateur.');
  ouvrirDialogue(`
    <div class="dlg-head"><h2>${existante ? 'Modifier l’absence' : 'Nouvelle absence'}</h2>
      <button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <form class="dlg-body" id="f-abs">
      <div class="fields">
        <label class="field f-3"><span>Collaborateur</span><select name="collab">${opts(equipe().map(c => ({ id: c.id, nom: nomComplet(c) })), a.collab)}</select></label>
        <label class="field f-3"><span>Type</span><select name="type">${opts(TYPES_ABSENCE, a.type)}</select></label>
        <label class="field f-3"><span>Du</span><input type="date" name="du" value="${esc(a.du)}" required></label>
        <label class="field f-3"><span data-lib-au>${rep === 'non' ? 'Au (inclus)' : 'Jusqu’au (facultatif)'}</span><input type="date" name="au" value="${esc(a.au || (a.rec || a.sansFin ? '' : a.du))}"></label>
        <label class="field f-3"><span data-lib-portion>${rep === 'non' ? 'Premier jour' : 'Portion'}</span><select name="portionDebut">${opts(PORTIONS, a.portionDebut)}</select></label>
        <label class="field f-3" data-portion-fin ${rep === 'non' ? '' : 'hidden'}><span>Dernier jour</span><select name="portionFin">${opts(PORTIONS, a.portionFin)}</select></label>
        <label class="field f-3"><span>Se répète</span><select name="repete">${opts(REPETITIONS, rep)}</select></label>
        <div class="field f-6" data-rep="hebdo" ${rep === 'hebdo' || rep === 'quinzaine' ? '' : 'hidden'}><span>Jours</span><div class="row" style="flex-wrap:wrap;gap:4px">${JOURS_COURTS.map((j, i) => `<label class="check"><input type="checkbox" name="jours" value="${i}" ${a.rec?.jours?.map(Number).includes(i) ? 'checked' : ''}> ${j}</label>`).join('')}</div></div>
        <label class="field f-3" data-rep="mensuel" ${rep === 'mensuel' ? '' : 'hidden'}><span>Rang dans le mois</span><select name="rang">${opts(RANGS, String(a.rec?.rang ?? 1))}</select></label>
        <label class="field f-3" data-rep="mensuel" ${rep === 'mensuel' ? '' : 'hidden'}><span>Jour</span><select name="jourMois">${opts(JOURS_LONGS, String(a.rec?.jour ?? 0))}</select></label>
        <label class="field f-3"><span>Statut</span><select name="statut">${opts([{ id: 'validee', nom: 'Validée' }, { id: 'demandee', nom: 'Demandée' }, { id: 'refusee', nom: 'Refusée' }], a.statut)}</select></label>
        <label class="field f-3" data-heures ${a.type === 'formation' ? '' : 'hidden'}><span>Heures de formation (DDA)</span><input type="number" name="heures" min="0" step="0.5" value="${esc(a.heures ?? '')}"></label>
        <label class="field f-6"><span>Commentaire</span><input type="text" name="note" value="${esc(a.note)}" placeholder="Jamais de motif médical"></label>
      </div>
      <label class="check"><input type="checkbox" name="sansFin" ${a.sansFin || (a.rec && !a.au) ? 'checked' : ''}> Sans date de fin (long arrêt, temps partiel durable)</label>
    </form>
    <div class="dlg-foot">
      ${existante ? '<button class="btn danger" data-suppr>Supprimer</button>' : ''}
      ${existante && terminerLaVeille(existante, today()) ? '<button class="btn" data-terminer title="Fin à la veille : les jours passés ne changent pas">Terminer hier</button>' : ''}
      <span class="spacer"></span><button class="btn" data-close>Annuler</button>
      <button class="btn primary" type="submit" form="f-abs">Enregistrer</button>
    </div>`, {
    onMount: (dlg, fermer) => {
      const f = dlg.querySelector('#f-abs');
      f.elements.type.onchange = () => { dlg.querySelector('[data-heures]').hidden = f.elements.type.value !== 'formation'; };
      f.elements.du.onchange = () => { if (f.elements.au.value && f.elements.au.value < f.elements.du.value) f.elements.au.value = f.elements.du.value; };
      const majRepetition = () => {
        const r = f.elements.repete.value;
        // Une répétition qui finit le jour où elle commence n'aurait qu'une occurrence : la fin redevient facultative.
        if (r !== 'non' && f.elements.au.value === f.elements.du.value) f.elements.au.value = '';
        dlg.querySelector('[data-lib-au]').textContent = r === 'non' ? 'Au (inclus)' : 'Jusqu’au (facultatif)';
        dlg.querySelectorAll('[data-rep="hebdo"]').forEach(el => { el.hidden = r !== 'hebdo' && r !== 'quinzaine'; });
        dlg.querySelectorAll('[data-rep="mensuel"]').forEach(el => { el.hidden = r !== 'mensuel'; });
        dlg.querySelector('[data-portion-fin]').hidden = r !== 'non';
        dlg.querySelector('[data-lib-portion]').textContent = r === 'non' ? 'Premier jour' : 'Portion';
        f.elements.au.disabled = f.elements.sansFin.checked;
      };
      f.elements.repete.onchange = majRepetition;
      f.elements.sansFin.onchange = majRepetition;
      majRepetition();
      f.onsubmit = e => {
        e.preventDefault();
        const fd = new FormData(f);
        const v = { ...Object.fromEntries(fd), jours: fd.getAll('jours') };
        const r = absenceDuFormulaire(v);
        if (r.erreur) return toast(r.erreur);
        store.put('absences', { ...existante, ...r, id: existante ? id : undefined });
        fermer();
        toast(existante ? 'Absence modifiée' : 'Absence ajoutée');
        onSave?.();
      };
      dlg.querySelector('[data-terminer]')?.addEventListener('click', () => {
        const t = terminerLaVeille(store.get('absences', id), today());
        if (!t) return;
        store.put('absences', { ...t, id }); fermer();
        toast(`Absence terminée le ${fmtJour(t.au)}`);
        onSave?.();
      });
      dlg.querySelector('[data-suppr]')?.addEventListener('click', async () => {
        const s = store.get('absences', id);
        // Supprimer une absence déjà commencée change aussi les jours passés (présence, back office).
        if (s.du < today() && !(await confirmer('Cette absence a commencé avant aujourd’hui. La supprimer change aussi les jours passés (présence, back office). Pour l’arrêter, préférez « Terminer hier ».', { ok: 'Supprimer', danger: true }))) {
          return ouvrirAbsence({ id, onSave });
        }
        store.remove('absences', id); fermer();
        toast('Absence supprimée', { action: 'Annuler', onAction: () => store.put('absences', { ...s, id }) });
      });
    },
  });
}

// ---------- Saisie en masse ----------
export function ouvrirSaisieMasse() {
  if (!equipe().length) return toast('Ajoutez d’abord un collaborateur.');
  ouvrirDialogue(`
    <div class="dlg-head"><h2>Saisie en masse</h2>
      <button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <form class="dlg-body stack" id="f-masse">
      <p class="tiny muted" style="margin:0">Une absence par ligne : nom, date de début, date de fin (facultative), type, portion, note. Séparateurs : tabulation (copier depuis un tableur), point-virgule, virgule ou espace.
        Exemple : <code>Marc 12/01/2027 16/01/2027 cp</code> ou <code>Carla;15/01;rtt;matin</code>. Sans année, l’année est devinée.</p>
      <label class="field"><span>Liste</span><textarea name="masse" rows="6" autofocus></textarea></label>
      <div id="masse-apercu"></div>
    </form>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" data-close>Annuler</button>
      <button class="btn primary" data-importer disabled>Importer</button></div>`, {
    onMount: (dlg, fermer) => {
      const ta = dlg.querySelector('textarea'), bouton = dlg.querySelector('[data-importer]');
      let lignes = [];
      const majApercu = () => {
        lignes = analyserSaisieMasse(ta.value, { equipe: equipe(), absences: absencesSaisie(store.list('absences'), store.list('taches')), aujourdhui: today() });
        const n = absencesDeSaisie(lignes).length;
        dlg.querySelector('#masse-apercu').innerHTML = lignes.length ? `<ul class="stack" style="list-style:none;padding:0;margin:0">${lignes.map(r => r.err
          ? `<li class="bo-masse-err"><span class="pill danger">Ligne ${r.ligne}</span> ${esc(r.err)}</li>`
          : `<li class="${r.dup ? 'bo-masse-dup' : 'bo-masse-ok'}"><span class="pill ${r.warn ? 'warn' : 'ok'}">Ligne ${r.ligne}</span> ${esc(nomCollab(r.collab))} : ${esc(fmtJour(r.du))}${r.au !== r.du ? ` → ${esc(fmtJour(r.au))}` : ''}, ${esc(TYPES_ABSENCE.find(t => t.id === r.type)?.nom ?? r.type)}${r.portion !== 'journee' ? `, ${r.portion === 'matin' ? 'matin' : 'après-midi'}` : ''}${r.warn ? ` <small class="muted">${esc(r.warn)}</small>` : ''}</li>`).join('')}</ul>` : '';
        bouton.disabled = !n;
        bouton.textContent = n ? `Importer ${n} absence${n > 1 ? 's' : ''}` : 'Importer';
      };
      ta.addEventListener('input', majApercu);
      bouton.addEventListener('click', () => {
        const abs = absencesDeSaisie(lignes);
        for (const a of abs) store.put('absences', a);
        fermer();
        toast(`${abs.length} absence${abs.length > 1 ? 's' : ''} ajoutée${abs.length > 1 ? 's' : ''}`);
      });
    },
  });
}

// ---------- Collaborateur ----------
const COULEURS = AVATARS; // charte : fonds d'avatar sous texte blanc
export function ouvrirCollab({ id = null } = {}) {
  const existant = id ? store.get('equipe', id) : null;
  const c = existant ?? { prenom: '', nom: '', poste: '', entree: '', actif: true, dda: true, couleur: COULEURS[equipe().length % COULEURS.length] };
  ouvrirDialogue(`
    <div class="dlg-head"><h2>${existant ? esc(nomComplet(c)) : 'Nouveau collaborateur'}</h2>
      <button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <form class="dlg-body" id="f-collab" autocomplete="off">
      <div class="fields">
        <label class="field f-3"><span>Prénom</span><input type="text" name="prenom" value="${esc(c.prenom)}" required autofocus></label>
        <label class="field f-3"><span>Nom</span><input type="text" name="nom" value="${esc(c.nom)}"></label>
        <label class="field f-4"><span>Poste</span><input type="text" name="poste" value="${esc(c.poste)}" placeholder="Conseiller, chargé de clientèle…"></label>
        <label class="field f-2"><span>Couleur</span><input type="color" name="couleur" value="${esc(teinteCollab(c.couleur))}" style="width:100%"></label>
        <label class="field f-3"><span>Date d’entrée</span><input type="date" name="entree" value="${esc(c.entree)}"></label>
        <label class="field f-3"><span>Date de sortie</span><input type="date" name="sortie" value="${esc(c.sortie ?? '')}"></label>
      </div>
      <label class="check"><input type="checkbox" name="dda" ${c.dda ? 'checked' : ''}> Concerné par la formation DDA (15 h/an)</label>
      <label class="check"><input type="checkbox" name="actif" ${c.actif !== false ? 'checked' : ''}> Actif dans l’équipe</label>
      ${sectionBO(c, id)}
      <p class="tiny faint" style="margin:0">La date d’entrée sert à calculer les échéances (entretien de parcours professionnel dans l’année qui suit l’embauche, puis tous les 4 ans).</p>
    </form>
    <div class="dlg-foot">
      ${existant ? '<button class="btn danger" data-suppr>Supprimer</button>' : ''}
      <span class="spacer"></span><button class="btn" data-close>Annuler</button>
      <button class="btn primary" type="submit" form="f-collab">Enregistrer</button>
    </div>`, {
    onMount: (dlg, fermer) => {
      const f = dlg.querySelector('#f-collab');
      f.onsubmit = e => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(f));
        const fd = new FormData(f);
        const bo = boDuFormulaire(c, v, fd);
        for (const k of Object.keys(v)) if (k.startsWith('bo')) delete v[k];
        store.put('equipe', { ...existant, ...v, prenom: v.prenom.trim(), nom: v.nom.trim(), dda: !!v.dda, actif: !!v.actif, sortie: v.sortie || undefined, bo, id: existant ? id : undefined });
        fermer();
        toast(existant ? 'Fiche mise à jour' : `${v.prenom} ajouté(e) à l’équipe`);
      };
      dlg.querySelector('[data-suppr]')?.addEventListener('click', async () => {
        fermer();
        const n = store.list('taches').filter(t => t.collabs?.includes(id)).length;
        if (!(await confirmer(`Supprimer ${nomCollab(id)} ?${n ? ` ${n} tâche(s) le/la mentionnent encore. Pour garder l’historique, décochez plutôt « Actif ».` : ''}`, { ok: 'Supprimer', danger: true }))) return;
        store.remove('equipe', id);
        toast('Collaborateur supprimé');
      });
    },
  });
}

// Section « Back office » de la fiche (jamais sur la fiche du manager, qui ne prend pas de tour).
function sectionBO(c, id) {
  if (!boActif() || (id && id === moi())) return '';
  const b = c.bo ?? {}, dans = !!c.bo && b.rotation !== false;
  const ordreDefaut = Math.max(0, ...store.list('equipe').map(x => x.bo?.ordre ?? 0)) + 1;
  const tuteurs = store.list('equipe').filter(x => x.bo && x.id !== id && x.id !== moi()).map(x => ({ id: x.id, nom: nomComplet(x) }));
  return `<fieldset class="card stack" style="margin-top:8px;padding:10px 12px"><legend><b>Back office</b></legend>
    <label class="check"><input type="checkbox" name="boRotation" ${dans ? 'checked' : ''}> Dans la rotation du back office</label>
    <div class="fields">
      <label class="field f-2"><span>Ordre</span><input type="number" name="boOrdre" min="1" value="${esc(b.ordre ?? ordreDefaut)}"></label>
      <label class="field f-2"><span>Entrée en rotation</span><input type="date" name="boDebut" value="${esc(b.debut ?? '')}"></label>
      <label class="field f-2"><span>Sortie de rotation</span><input type="date" name="boFin" value="${esc(b.fin ?? '')}"></label>
      <div class="field f-6"><span>Jours à éviter si possible</span><div class="row" style="flex-wrap:wrap;gap:4px">${JOURS_COURTS.map((j, i) => `<label class="check"><input type="checkbox" name="boEviter" value="${i}" ${(b.eviter ?? []).map(Number).includes(i) ? 'checked' : ''}> ${j}</label>`).join('')}</div></div>
      <label class="field f-3"><span>Doublure avec</span><select name="boTuteur"><option value="">Personne</option>${opts(tuteurs, b.doublure?.tuteur ?? '')}</select></label>
      <label class="field f-3"><span>Jusqu’au</span><input type="date" name="boJusqu" value="${esc(b.doublure?.jusqu ?? '')}"></label>
    </div>
    <p class="tiny faint" style="margin:0">L’ordre sert au début de la rotation ; pour changer l’ordre de passage en cours de route, utilisez « Ordre de passage » dans Back office.</p>
  </fieldset>`;
}

// Champ « bo » de la fiche ; une fiche jamais entrée dans la rotation n'en reçoit pas tant que la case reste décochée.
function boDuFormulaire(c, v, fd) {
  if (!('boOrdre' in v)) return c.bo;
  if (!c.bo && !v.boRotation) return undefined;
  return {
    ...(c.bo ?? {}), rotation: !!v.boRotation, ordre: Number(v.boOrdre) || 1,
    eviter: fd.getAll('boEviter').map(Number), debut: v.boDebut || '', fin: v.boFin || '',
    doublure: v.boTuteur ? { tuteur: v.boTuteur, jusqu: v.boJusqu || '' } : undefined,
  };
}
