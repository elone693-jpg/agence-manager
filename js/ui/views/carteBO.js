// Carte « Back office du jour » d'Aujourd'hui : qui est de service aujourd'hui et le prochain jour,
// programme du jour à cocher, volumes, compteurs de mails et d'appels, note.

import { esc } from '../dom.js';
import { nomCollab } from '../ctx.js';
import { boActif, planBO, journalBO, tachesBO, ecrireJournal } from '../bo.js';
import { addDays, dow, fmtCourt, nomJour } from '../../core/dates.js';
import { dutyIds } from '../../core/rotation.js';
import { basculerTache, progression } from '../../core/boStats.js';
import { majuscule } from './commun.js';

const CRENEAUX = [['matin', 'Matin'], ['apresmidi', 'Après-midi']];
const CPT = [['md', 'Mails en début de journée'], ['mf', 'Mails en fin de journée'], ['ap', 'Appels émis']];
const noms = ids => ids.map(id => nomCollab(id, true)).join(', ') || 'personne';
const quiDe = P => (P.relais ? `matin ${noms(P.matin)}, après-midi ${noms(P.apresmidi)}` : noms(dutyIds(P)));

export function carteBO(d) {
  if (!boActif()) return '';
  const plan = planBO(d, addDays(d, 10));
  const P = plan[d];
  const suivant = Object.keys(plan).sort().find(x => x > d && !plan[x].ferie);
  const ligneSuivant = suivant ? `<p class="tiny muted" style="margin:4px 0 0">${esc(majuscule(nomJour(dow(suivant))))} ${esc(fmtCourt(suivant))} : ${esc(quiDe(plan[suivant]))}</p>` : '';
  const tete = t => `<header><h2>Back office du jour</h2>${t}</header>`;
  if (!P || P.ferie) {
    return `<section class="card bo-carte">${tete('')}<p style="margin:0">Pas de back office aujourd’hui${P?.ferie ? ` (${esc(P.ferie)})` : ''}.</p>${ligneSuivant}</section>`;
  }
  const ts = tachesBO(), j = journalBO(d), g = progression(j, ts);
  const tache = t => {
    const fait = j.done[t.id];
    return `<div class="row bo-tache${fait ? ' fait' : ''}">
      <label class="check" style="flex:1;min-width:0"><input type="checkbox" data-change="bo-journal" data-bo-tache="${esc(t.id)}" data-date="${d}" ${fait ? 'checked' : ''}>
        <span><b>${esc(t.nom)}</b>${t.desc ? ` <small class="muted">${esc(t.desc)}</small>` : ''}${fait?.at ? ` <small class="pill ok">${esc(fait.at)}</small>` : ''}</span></label>
      <input type="number" inputmode="numeric" min="0" max="9999" class="bo-vol" data-change="bo-journal" data-bo-vol="${esc(t.id)}" data-date="${d}" value="${esc(j.vol[t.id] ?? '')}" placeholder="Nb" aria-label="Nombre traité : ${esc(t.nom)}"></div>`;
  };
  const groupes = CRENEAUX.map(([c, lib]) => {
    const l = ts.filter(t => (t.creneau || 'matin') === c);
    return l.length ? `<div class="tiny muted" style="margin-top:8px">${lib}${P.relais ? ` · ${esc(noms(P[c]))}` : ''}</div>${l.map(tache).join('')}` : '';
  }).join('');
  const compteurs = `<div class="row bo-cpts" style="flex-wrap:wrap;gap:8px;margin-top:10px">${CPT.map(([k, lib]) =>
    `<label class="field" style="flex:1 1 120px"><span>${lib}</span><input type="number" inputmode="numeric" min="0" data-change="bo-journal" data-bo-cpt="${k}" data-date="${d}" value="${esc(j.cpt[k] ?? '')}"></label>`).join('')}</div>`;
  return `<section class="card bo-carte">${tete(`<span class="pill ${g.n === g.total && g.total ? 'ok' : ''}">${g.n}/${g.total}</span>`)}
    <p style="margin:0"><b>${esc(quiDe(P))}</b>${P.doublure.length ? ` <small class="muted">avec ${esc(noms(P.doublure))} en doublure</small>` : ''}</p>${ligneSuivant}
    ${groupes}${compteurs}
    <label class="field" style="margin-top:8px"><span>Note</span><textarea rows="2" data-change="bo-journal" data-bo-note="1" data-date="${d}" placeholder="ex. alerte en attente de retour client">${esc(j.note || '')}</textarea></label>
  </section>`;
}

// Saisie dans la carte (évènement « change » délégué par app.js).
export function saisirJournal(el) {
  const d = el.dataset.date, j = journalBO(d);
  if (el.dataset.boTache) {
    const n = new Date();
    ecrireJournal(d, basculerTache(j, el.dataset.boTache, el.checked, `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`));
  } else if (el.dataset.boVol) {
    const vol = { ...j.vol };
    if (el.value === '') delete vol[el.dataset.boVol]; else vol[el.dataset.boVol] = Number(el.value);
    ecrireJournal(d, { vol });
  } else if (el.dataset.boCpt) {
    const cpt = { ...j.cpt };
    if (el.value === '') delete cpt[el.dataset.boCpt]; else cpt[el.dataset.boCpt] = Number(el.value);
    ecrireJournal(d, { cpt });
  } else if (el.dataset.boNote) ecrireJournal(d, { note: el.value });
}
