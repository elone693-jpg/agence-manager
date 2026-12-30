// Fenêtre d'un jour du back office : qui est de service (échange ou décalage), et calendrier
// (jour fixe à partir de ce jour ; fermer un jour sur décision de la direction, ouvrir un férié, revenir au calendrier).

import { esc, ICONES, ouvrirDialogue, confirmer, toast } from './dom.js';
import { store, today, nomCollab, reglagesBO } from './ctx.js';
import { entreeBO } from './bo.js';
import { addDays, dow, fmtCourt, mondayOf, nomJour, feries } from '../core/dates.js';
import { calculerRotation, dutyIds, enRotation, ferieBO, fixeLe } from '../core/rotation.js';
import { poserAffectation, poserCalendrier, poserJourFixe, premierJour, consequences, estPasse } from '../core/boActions.js';

const MSG_PASSE = 'Ce jour est passé : modifier change l’historique et toute la file qui suit.';
const nm = ids => ids.map(id => nomCollab(id, true)).join(', ');
const jourCourt = x => `${nomJour(dow(x)).slice(0, 3)}. ${fmtCourt(x)}`;

export function listeConsequences(ch, vide = 'Aucun changement par rapport à la rotation automatique.') {
  if (!ch.length) return `<p class="tiny muted" style="margin:0">${esc(vide)}</p>`;
  return `<div class="tiny muted">Conséquences sur les 4 prochaines semaines</div><ul class="bo-conseq">${ch.map(c =>
    `<li><span class="pill">${esc(jourCourt(c.date))}</span> <s>${esc(nm(c.avant) || 'personne')}</s> → <b>${esc(c.apres.length ? nm(c.apres) : 'jour fermé')}</b></li>`).join('')}</ul>${ch.length >= 12 ? '<p class="tiny muted" style="margin:4px 0 0">12 premiers changements affichés.</p>' : ''}`;
}

const calendrier = () => Object.fromEntries(store.list('boCalendrier').map(({ id, etat, motif }) => [id, { etat, motif }]));
const ferieAvec = cal => d => ferieBO(d, { feries: reglagesBO().feries !== false, exceptions: cal });

async function ecrireAffectation(date, ids, mode) {
  const table = poserAffectation(entreeBO().affectations, date, ids, mode), m = mondayOf(date);
  if (table[m]) store.put('boAffectations', { id: m, cells: table[m].cells }); else store.remove('boAffectations', m);
}
function ecrireCalendrier(date, etat, motif = '') {
  const t = poserCalendrier(calendrier(), date, etat, motif);
  if (t[date]) store.put('boCalendrier', { id: date, ...t[date] }); else store.remove('boCalendrier', date);
}
export const ecrireJoursFixes = joursFixes => store.put('reglages', { ...store.reglages(), id: 'general', backoffice: { ...reglagesBO(), joursFixes } });

// Jours fixes à venir (6 mois) qui ne tomberont pas comme prévu : absences, et choix manuels déjà faits, qui sont gardés.
function exceptionsFixe(e, id, debut) {
  const plan = calculerRotation({ ...e, from: debut, to: addDays(debut, 182) });
  const jours = Object.keys(plan).filter(d => dow(d) === dow(debut) && !plan[d].ferie && !dutyIds(plan[d]).includes(id));
  const liste = l => l.slice(0, 6).map(fmtCourt).join(', ') + (l.length > 6 ? ` et ${l.length - 6} autre(s)` : '');
  const absent = jours.filter(d => plan[d].absents.some(a => a.id === id)), manuel = jours.filter(d => plan[d].manual && !absent.includes(d));
  return [absent.length ? `Absent(e) : ${liste(absent)}. La rotation désigne quelqu’un d’autre.` : '',
    manuel.length ? `Choix manuels gardés : ${liste(manuel)}.` : ''].filter(Boolean);
}
const okPasse = async date => !estPasse(date, today()) || confirmer(MSG_PASSE, { ok: 'Modifier quand même' });

export function ouvrirJourBO(date) {
  const e = entreeBO(), cal = calendrier(), ex = cal[date];
  const P = calculerRotation({ ...e, from: date, to: date })[date];
  const sans = poserAffectation(e.affectations, date, null);
  const P0 = calculerRotation({ ...e, affectations: sans, from: date, to: date })[date];
  const tit = P0.ferie ? [] : dutyIds(P0), cur = P.ferie ? [] : dutyIds(P);
  const need = Math.max(1, +reglagesBO().parJour || 1), typ = need > 1 ? 'checkbox' : 'radio';
  const cell = e.affectations[mondayOf(date)]?.cells?.[date];
  const mode = cell?.mode || 'echange';
  // Jour fixe : jamais sur un jour passé, la règle commence au prochain jour de même nom.
  const debutFixe = premierJour(dow(date), estPasse(date, today()) ? today() : date);
  const tousLes = `tous les ${nomJour(dow(date)).toLowerCase()}s`;
  const listeFixes = reglagesBO().joursFixes ?? [], fixe = fixeLe(listeFixes, date);
  const avecFixe = id => ({ reglages: { ...e.reglages, joursFixes: poserJourFixe(listeFixes, debutFixe, id) }, affectations: poserAffectation(e.affectations, debutFixe, null) });
  const ferieMetropole = feries(Number(date.slice(0, 4)), { territoire: 'metropole', usages: [] })[date] || '';

  let corps;
  if (P.ferie) {
    corps = ex?.etat === 'ferme'
      ? `<p style="margin:0">Jour fermé : <b>${esc(P.ferie)}</b>. Personne de back office, la file ne bouge pas.</p>
         <div id="bo-conseq-cal">${listeConsequences(consequences(e, { date, apres: { ferie: ferieAvec(poserCalendrier(cal, date, null)) } }), 'Rouvrir ce jour ne change rien aux jours suivants.')}</div>`
      : `<p style="margin:0">Jour férié : <b>${esc(P.ferie)}</b>. Si l’agence travaille ce jour-là sur décision de la direction, ouvrez-le.</p>
         <div id="bo-conseq-cal">${listeConsequences(consequences(e, { date, apres: { ferie: ferieAvec(poserCalendrier(cal, date, 'ouvert', 'Décision de la direction')) } }))}</div>`;
  } else {
    const equipe = e.equipe.filter(c => enRotation(c, date));
    const opts = equipe.map(c => {
      const ab = P.absents.find(x => x.id === c.id), plein = ab?.p === 'journee';
      const note = plein ? 'Absent' : ab ? `Absent ${ab.p === 'matin' ? 'le matin' : 'l’après-midi'}` : tit.includes(c.id) ? 'Tour prévu' : 'Présent';
      return `<label class="check"><input type="${typ}" name="qui" value="${esc(c.id)}" ${cur.includes(c.id) ? 'checked' : ''} ${plein ? 'disabled' : ''}> ${esc(nomCollab(c.id))} <small class="muted">${esc(note)}</small></label>`;
    }).join('');
    const motif = ex?.etat === 'ouvert' ? '' : 'Décision de la direction';
    corps = `<p class="tiny muted" style="margin:0">Tour prévu${fixe && tit.includes(fixe) ? '' : ' par la rotation'} : <b>${esc(nm(tit) || 'personne')}</b></p>
      ${fixe ? `<div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill accent">Jour fixe</span><span class="small">${esc(nomCollab(fixe, true))}, ${esc(tousLes)}</span><span class="spacer"></span>
        <button type="button" class="btn small" data-bo-fixe-stop>Arrêter à partir du ${esc(fmtCourt(debutFixe))}</button></div>` : ''}
      <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="tiny muted">Qui est de back office ?</legend>${opts || '<p class="muted">Personne dans la rotation ce jour-là.</p>'}</fieldset>
      <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="tiny muted">Jours modifiés</legend>
        <label class="check"><input type="radio" name="mode" value="echange" ${mode === 'echange' ? 'checked' : ''}> Ce jour : échanger les tours <small class="muted">La personne prévue reprend le prochain tour de la personne choisie.</small></label>
        <label class="check"><input type="radio" name="mode" value="decale" ${mode === 'decale' ? 'checked' : ''}> Ce jour : avancer et décaler la suite <small class="muted">La personne prévue et les suivantes passent chacune un tour plus tard.</small></label>
        <label class="check"><input type="radio" name="mode" value="fixe"> ${esc(tousLes.charAt(0).toUpperCase() + tousLes.slice(1))} à partir du ${esc(fmtCourt(debutFixe))} <small class="muted">Jour fixe de la personne choisie. Les autres se partagent les autres jours.</small></label>
      </fieldset>
      <div id="bo-conseq"></div>
      <details class="bo-cal"${ex ? ' open' : ''}><summary>Calendrier de ce jour</summary>
        ${ex?.etat === 'ouvert'
          ? `<p class="tiny" style="margin:6px 0">Férié de métropole ouvert exceptionnellement${ex.motif ? ` (${esc(ex.motif)})` : ''}.</p><button type="button" class="btn small" data-bo-retablir>Revenir au calendrier (férié)</button>`
          : `<label class="field" style="margin-top:6px"><span>Motif</span><input type="text" name="motif" value="${esc(motif)}"></label>
             <div id="bo-conseq-cal">${listeConsequences(consequences(e, { date, apres: { ferie: ferieAvec(poserCalendrier(cal, date, 'ferme', motif)) } }))}</div>
             <button type="button" class="btn small danger" data-bo-fermer>Fermer ce jour</button>`}
      </details>`;
  }

  ouvrirDialogue(`
    <div class="dlg-head"><h2>${esc(nomJour(dow(date)))} ${esc(fmtCourt(date))}</h2>
      <button class="btn icon ghost" data-close aria-label="Fermer">${ICONES.fermer}</button></div>
    <form class="dlg-body stack" id="f-bo-jour">${corps}</form>
    <div class="dlg-foot">
      ${P.ferie ? '' : `<button class="btn ghost" data-bo-reset ${cell ? '' : 'disabled'}>Revenir à l’automatique</button>`}
      <span class="spacer"></span><button class="btn" data-close>Annuler</button>
      ${P.ferie ? (ex?.etat === 'ferme' ? '<button class="btn primary" data-bo-retablir>Rouvrir ce jour</button>' : ferieMetropole ? '<button class="btn primary" data-bo-ouvrir>Ouvrir ce jour</button>' : '')
        : '<button class="btn primary" type="submit" form="f-bo-jour">Enregistrer</button>'}
    </div>`, {
    onMount: (dlg, fermer) => {
      const f = dlg.querySelector('#f-bo-jour');
      const lire = () => ({ ids: [...f.querySelectorAll('input[name="qui"]:checked')].map(i => i.value), mode: f.querySelector('input[name="mode"]:checked')?.value || 'echange' });
      const montrer = () => {
        const zone = dlg.querySelector('#bo-conseq');
        if (!zone) return;
        const { ids, mode: md } = lire();
        if (!ids.length) { zone.innerHTML = '<p class="tiny muted" style="margin:0">Choisissez une personne.</p>'; return; }
        if (md === 'fixe') {
          if (ids.length > 1) { zone.innerHTML = '<p class="tiny muted" style="margin:0">Une seule personne pour un jour fixe.</p>'; return; }
          const apres = avecFixe(ids[0]), evite = e.equipe.find(c => c.id === ids[0])?.eviter?.includes(dow(date));
          const notes = [...(evite ? [`${nomCollab(ids[0], true)} évite normalement ce jour : votre choix passe avant.`] : []), ...exceptionsFixe({ ...e, ...apres }, ids[0], debutFixe)];
          zone.innerHTML = listeConsequences(consequences(e, { date: debutFixe, apres }), 'Aucun changement dans les 4 prochaines semaines.')
            + notes.map(n => `<p class="tiny" style="margin:6px 0 0">${esc(n)}</p>`).join('');
          return;
        }
        const aff = ids.join() === tit.join() ? sans : poserAffectation(sans, date, ids, md);
        zone.innerHTML = listeConsequences(consequences(e, { date, avant: { affectations: sans }, apres: { affectations: aff } }));
      };
      f.addEventListener('change', montrer); montrer();
      f.onsubmit = async ev => {
        ev.preventDefault();
        const { ids, mode: md } = lire();
        if (!ids.length) return toast('Choisissez une personne.');
        if (ids.length > need) return toast(`${need} personne(s) au plus.`);
        if (md === 'fixe') {
          if (ids.length > 1) return toast('Une seule personne pour un jour fixe.');
          fermer();
          return appliquerFixe(ids[0], `Back office ${tousLes} : ${nomCollab(ids[0], true)}, à partir du ${fmtCourt(debutFixe)}`);
        }
        if (ids.join() === tit.join() && !cell) { fermer(); return; }
        fermer();
        if (!(await okPasse(date))) return;
        await ecrireAffectation(date, ids.join() === tit.join() ? null : ids, md);
        toast(ids.join() === tit.join() ? 'Jour rendu à la rotation automatique.' : md === 'decale' ? 'Tour avancé, la suite est décalée.' : 'Tours échangés.');
      };
      const appliquerFixe = (id, message) => {
        const celluleAvant = entreeBO().affectations[mondayOf(debutFixe)]?.cells?.[debutFixe];
        store.lot(() => { if (celluleAvant) ecrireAffectation(debutFixe, null); ecrireJoursFixes(poserJourFixe(listeFixes, debutFixe, id)); });
        toast(message, { action: 'Annuler', onAction: () => store.lot(() => {
          ecrireJoursFixes(listeFixes);
          if (celluleAvant) ecrireAffectation(debutFixe, celluleAvant.ids ?? celluleAvant, celluleAvant.mode ?? 'decale');
        }) });
      };
      dlg.querySelector('[data-bo-fixe-stop]')?.addEventListener('click', () => { fermer(); appliquerFixe('', `Le ${nomJour(dow(date)).toLowerCase()} revient à la rotation à partir du ${fmtCourt(debutFixe)}`); });
      const agir = async fn => { fermer(); if (await okPasse(date)) fn(); };
      dlg.querySelector('[data-bo-reset]')?.addEventListener('click', () => agir(() => { ecrireAffectation(date, null); toast('Jour rendu à la rotation automatique.'); }));
      dlg.querySelector('[data-bo-fermer]')?.addEventListener('click', () => {
        const motif = f.querySelector('input[name="motif"]')?.value.trim() || 'Décision de la direction';
        agir(() => { ecrireCalendrier(date, 'ferme', motif); toast('Jour fermé : la file passe au jour suivant.'); });
      });
      dlg.querySelector('[data-bo-ouvrir]')?.addEventListener('click', () => agir(() => { ecrireCalendrier(date, 'ouvert', 'Décision de la direction'); toast('Jour ouvert : rotation normale ce jour-là.'); }));
      dlg.querySelectorAll('[data-bo-retablir]').forEach(b => b.addEventListener('click', () => agir(() => { ecrireCalendrier(date, null); toast('Calendrier normal rétabli.'); })));
    },
  });
}

