// PDF du back office : un tableau du mois, imprimé par le navigateur (« Enregistrer en PDF »).

import { esc } from './dom.js';
import { nomCollab } from './ctx.js';
import { planBO } from './bo.js';
import { addDays, fmtMois, mondayOf } from '../core/dates.js';
import { dutyIds } from '../core/rotation.js';
import { BUREAUX, ROT } from '../core/bureaux.js';
import { bureauxSemaine } from './views/boAnalyses.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
const STYLE = `body{font:12px -apple-system,Helvetica,Arial,sans-serif;margin:16mm;color:#111}h1{font-size:18px;margin:0 0 10px}
table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #999;padding:5px;vertical-align:top}
th{background:#eee}td.hors{color:#aaa}td.ferie{background:#f3f3f3;font-style:italic}.d{font-weight:700;display:block}
@page{size:A4 landscape;margin:10mm}`;

export function imprimer(titre, corps) {
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(titre)}</title><style>${STYLE}</style></head><body>${corps}</body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 250); return; }
  // App Mac : fenêtres bloquées, on imprime depuis un cadre caché.
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.append(f);
  f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1000); }, 250);
}

// Semaines du mois (lundi au vendredi), jours hors du mois grisés.
export function semainesDuMois(ym) {
  const premier = `${ym}-01`, [y, m] = ym.split('-').map(Number);
  const dernier = addDays(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
  const out = [];
  for (let l = mondayOf(premier); l <= dernier; l = addDays(l, 7)) out.push(Array.from({ length: 5 }, (_, i) => addDays(l, i)));
  return { premier, dernier, semaines: out };
}

export function imprimerMois(ym) {
  const { semaines } = semainesDuMois(ym);
  const plan = planBO(semaines[0][0], semaines.at(-1)[4]);
  const cellule = d => {
    const P = plan[d], hors = d.slice(0, 7) !== ym;
    if (!P) return '<td></td>';
    if (P.ferie) return `<td class="ferie${hors ? ' hors' : ''}"><span class="d">${Number(d.slice(8))}</span>${esc(P.ferie)}</td>`;
    const qui = P.relais ? `Matin : ${esc(P.matin.map(id => nomCollab(id)).join(', '))}<br>Après-midi : ${esc(P.apresmidi.map(id => nomCollab(id)).join(', '))}` : esc(dutyIds(P).map(id => nomCollab(id)).join(', ') || 'personne');
    return `<td class="${hors ? 'hors' : ''}"><span class="d">${Number(d.slice(8))}</span>${qui}</td>`;
  };
  imprimer(`Back office ${fmtMois(`${ym}-01`)}`, `<h1>Back office : ${esc(fmtMois(`${ym}-01`))}</h1>
    <table><thead><tr>${JOURS.map(j => `<th>${j}</th>`).join('')}</tr></thead>
    <tbody>${semaines.map(s => `<tr>${s.map(cellule).join('')}</tr>`).join('')}</tbody></table>`);
}

// Bureaux du mois : un tableau par semaine, une ligne par bureau.
export function imprimerBureaux(ym) {
  const { semaines } = semainesDuMois(ym), ordre = ['O3', ...ROT];
  const bloc = jours => {
    const bp = bureauxSemaine(jours[0]);
    return `<h2 style="font-size:14px;margin:14px 0 6px">Semaine du ${Number(jours[0].slice(8))}/${jours[0].slice(5, 7)}</h2><table><thead><tr><th>Bureau</th>${jours.map((d, i) => `<th>${JOURS[i]} ${Number(d.slice(8))}</th>`).join('')}</tr></thead>
      <tbody>${ordre.map(id => `<tr><th>${esc(BUREAUX[id].nom)}</th>${jours.map(d => { const y = bp[d]; return y ? `<td>${y.desks[id] ? esc(nomCollab(y.desks[id])) : ''}</td>` : '<td class="ferie">–</td>'; }).join('')}</tr>`).join('')}</tbody></table>`;
  };
  imprimer(`Bureaux ${fmtMois(`${ym}-01`)}`, `<h1>Bureaux : ${esc(fmtMois(`${ym}-01`))}</h1>${semaines.map(bloc).join('')}`);
}
