// Back office : sous-vues Bureaux, Équité et Activité (enregistrées dans SOUS_VUES de backoffice.js).

import { esc } from '../dom.js';
import { ui, today, nomCollab, reglagesBO, collab, choisirVue } from '../ctx.js';
import { planBO, entreeBO, journalBO, tachesBO } from '../bo.js';
import { addDays, dow, fmtCourt, isoWeek, mondayOf, nomJour } from '../../core/dates.js';
import { BUREAUX, ROT, EXT, planBureaux } from '../../core/bureaux.js';
import { equite, activite, PERIODES_EQUITE, PERIODES_ACTIVITE } from '../../core/boStats.js';
import { SOUS_VUES, barreSemaine } from './backoffice.js';
import { majuscule } from './commun.js';

const fmtN = v => (Math.round(v * 10) / 10).toLocaleString('fr-FR');
const couleur = id => collab(id)?.couleur || 'var(--acc)';

// ---------- Bureaux ----------
export function bureauxSemaine(lundi) {
  const R = reglagesBO(), e = entreeBO(), debut = R.debut || lundi;
  const plan = planBO(mondayOf(debut < lundi ? debut : lundi), addDays(lundi, 4));
  return planBureaux(plan, e.equipe, { debut, rythme: R.bureauxRythme === 'jour' ? 'jour' : 'semaine', from: lundi });
}

function planSvg(jour) {
  const occ = jour?.desks ?? {}, pool = jour?.pool ?? [];
  const piece = (x, y, w, h, l) => `<g class="bo-piece"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/><text x="${x + w / 2}" y="${y + h / 2 + 6}" text-anchor="middle">${l}</text></g>`;
  let s = `<svg viewBox="0 0 870 730" class="bo-plan" role="img" aria-label="Plan du rez-de-chaussée avec les bureaux et leurs occupants">
    <rect x="10" y="20" width="850" height="700" rx="10" class="bo-mur"/>
    ${piece(20, 40, 130, 320, 'Hall')}${piece(400, 40, 190, 150, 'Accueil')}${piece(150, 360, 250, 200, 'Sanitaires')}${piece(590, 360, 260, 200, 'Espace commun')}${piece(20, 560, 380, 150, 'Détente')}`;
  for (const [id, D] of Object.entries(BUREAUX)) {
    const qui = occ[id], utilise = D.bo || pool.includes(id), cx = D.x + D.w / 2;
    const cls = D.hors ? 'hors' : D.bo ? 'bo' : utilise ? (qui ? 'occ' : 'libre') : 'renfort';
    s += `<g class="bo-bureau ${cls}"${qui ? ` style="--c:${esc(couleur(qui))}"` : ''}><rect x="${D.x + 4}" y="${D.y + 4}" width="${D.w - 8}" height="${D.h - 8}" rx="10"/>
      <text x="${cx}" y="${D.y + 36}" text-anchor="middle" class="n">${D.hors ? '✕' : D.bo ? 'BO' : D.n}</text>
      <text x="${cx}" y="${D.y + 62}" text-anchor="middle">${esc(D.nom)}</text>
      ${qui ? `<text x="${cx}" y="${D.y + D.h / 2 + 38}" text-anchor="middle" class="qui">${esc(nomCollab(qui, true))}</text>` : D.hors ? `<text x="${cx}" y="${D.y + 100}" text-anchor="middle" class="sub">hors rotation</text>` : ''}</g>`;
  }
  return `${s}</svg>`;
}

function renderBureaux() {
  const l = ui.boSemaine, jours = Array.from({ length: 5 }, (_, i) => addDays(l, i));
  const bp = bureauxSemaine(l);
  const d = jours.includes(ui.boJourBureaux) && bp[ui.boJourBureaux] ? ui.boJourBureaux : jours.find(x => x >= today() && bp[x]) ?? jours.find(x => bp[x]);
  const jour = d ? bp[d] : null;
  const ordre = ['O3', ...ROT];
  const info = jour ? `<span class="pill">${jour.presents} présent${jour.presents > 1 ? 's' : ''}</span>${jour.sans.length ? `<span class="pill danger">${jour.sans.length} sans bureau</span>` : ''}<span class="pill ${jour.pool.length > 3 ? 'warn' : 'ok'}">${jour.pool.length > 3 ? `Fermés + ${EXT.filter(x => jour.pool.includes(x)).length} ouvert(s)` : 'Bureaux fermés seulement'}</span>` : '<span class="pill">Jour non travaillé</span>';
  const pdf = `<button class="btn" data-act="bo-imprimer-bureaux" data-mois="${addDays(l, 2).slice(0, 7)}">PDF du mois</button>`;
  const tableau = `<div style="overflow-x:auto"><table class="bo-table"><thead><tr><th>Bureau</th>${jours.map(x => `<th><button class="btn small ${x === d ? 'primary' : 'ghost'}" data-act="bo-jour-bureaux" data-date="${x}">${esc(majuscule(nomJour(dow(x)).slice(0, 3)))}. ${Number(x.slice(8))}</button></th>`).join('')}</tr></thead>
    <tbody>${ordre.map(id => `<tr><th>${esc(BUREAUX[id].nom)}${BUREAUX[id].bo ? ' <small class="muted">back office</small>' : ''}</th>${jours.map(x => { const y = bp[x]; if (!y) return '<td class="faint">–</td>'; const q = y.desks[id]; return `<td>${q ? esc(nomCollab(q, true)) : y.pool.includes(id) || BUREAUX[id].bo ? '<span class="faint">libre</span>' : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  return `${barreSemaine(pdf)}
    <div class="row" style="gap:6px;margin-bottom:10px;flex-wrap:wrap">${d ? `<b>${esc(majuscule(nomJour(dow(d))))} ${esc(fmtCourt(d))}</b>` : ''}${info}</div>
    <section class="card"><header><h2>Plan du rez-de-chaussée</h2></header>${planSvg(jour)}
      <p class="tiny muted" style="margin:6px 0 0">${reglagesBO().bureauxRythme === 'jour' ? 'Chacun avance d’un bureau dans le sens horaire chaque jour ouvré.' : 'Chacun garde son bureau toute la semaine et avance d’un cran dans le sens horaire chaque lundi.'} La personne de back office du jour s’installe au bureau du back office.</p></section>
    <section class="card" style="margin-top:12px"><header><h2>Semaine ${isoWeek(l)}</h2></header>${tableau}</section>`;
}

// ---------- Équité ----------
function renderEquite() {
  const P = PERIODES_EQUITE(today(), reglagesBO().debut || today());
  const per = P[ui.boPeriodeEquite] ? ui.boPeriodeEquite : '4w';
  const [from, to] = P[per];
  const rows = equite(planBO(from, to), entreeBO().equipe);
  const mx = Math.max(1, ...rows.map(r => r.bo));
  const seg = `<div class="seg" role="group" aria-label="Période">${Object.entries(P).map(([k, v]) => `<button data-act="bo-periode-equite" data-v="${k}" aria-pressed="${k === per}">${esc(v[2])}</button>`).join('')}</div>`;
  const ligne = r => {
    const ecart = r.bo - r.attendu;
    return `<tr><th>${esc(nomCollab(r.id))}</th><td class="num"><span class="bo-barre"><i style="width:${Math.round(r.bo / mx * 90)}px;background:${esc(couleur(r.id))}"></i>${fmtN(r.bo)}</span></td>
      <td class="num">${fmtN(r.pres)}</td><td class="num">${fmtN(r.attendu)} ${Math.abs(ecart) >= 1 ? `<span class="pill ${ecart > 0 ? 'warn' : 'accent'}">${ecart > 0 ? '+' : ''}${fmtN(ecart)}</span>` : ''}</td><td class="num">${fmtN(r.abs)}</td></tr>`;
  };
  return `<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px"><h2 style="margin:0">Répartition du back office</h2><span class="spacer"></span>${seg}</div>
    <p class="tiny muted" style="margin:0 0 10px">Jours de back office par personne du ${esc(fmtCourt(from))} au ${esc(fmtCourt(to))}, semaine en cours incluse. Une demi-journée de relais compte pour 0,5.</p>
    <section class="card" style="overflow-x:auto"><table class="bo-table bo-equite"><thead><tr><th>Collaborateur</th><th>Jours de back office</th><th>Jours présents</th><th>Part attendue</th><th>Absences (j)</th></tr></thead>
    <tbody>${rows.map(ligne).join('') || '<tr><td colspan="5" class="muted">Personne sur la période.</td></tr>'}</tbody></table></section>
    <p class="tiny muted">La part attendue tient compte des jours de présence. Un écart d’un jour ou plus vient en général d’une absence ou d’un choix manuel ; la rotation le rattrape d’elle-même.</p>`;
}

// ---------- Activité ----------
function barres(titre, semaines, tid) {
  const W = 320, H = 150, pl = 34, pr = 8, pt = 10, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const data = semaines.map(s => ({ m: s.lundi, ...s.parTache[tid] }));
  const max = Math.max(1, ...data.map(x => x.s));
  const pas = 10 ** Math.floor(Math.log10(max)), net = [1, 2, 2.5, 5, 10].map(k => k * pas).find(v => v * 4 >= max) || pas * 10;
  const haut = Math.ceil(max / net) * net, y = v => pt + ih - (v / haut) * ih, bw = Math.max(4, iw / data.length - 2), tous = Math.ceil(data.length / 6);
  const graduations = [];
  for (let v = 0; v <= haut + 1e-9; v += net) graduations.push(`<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${fmtN(v)}</text>`);
  const b = data.map((x, i) => {
    const X = pl + i * (iw / data.length) + 1, Y = y(x.s);
    return `<rect x="${X}" y="${Y}" width="${bw}" height="${pt + ih - Y}" rx="3" fill="var(--acc)"><title>Semaine ${isoWeek(x.m)} : ${fmtN(x.s)}${x.n ? `, ${fmtN(x.s / x.n)} par jour (${x.n} j saisi${x.n > 1 ? 's' : ''})` : ', aucune saisie'}</title></rect>${i % tous === 0 ? `<text x="${X + bw / 2}" y="${H - 6}" text-anchor="middle" class="ax">S${isoWeek(x.m)}</text>` : ''}`;
  }).join('');
  const total = data.reduce((s, x) => s + x.s, 0);
  return `<figure class="card bo-graphe" style="margin:0"><figcaption class="row"><b>${esc(titre)}</b><span class="spacer"></span><span class="tiny muted">${fmtN(total)} au total</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titre)} par semaine">${graduations.join('')}${b}</svg></figure>`;
}

function renderActivite() {
  const P = PERIODES_ACTIVITE(today(), reglagesBO().debut || today());
  const per = P[ui.boPeriodeActivite] ? ui.boPeriodeActivite : '12w';
  const [from, to] = P[per];
  const plan = planBO(from, to), ts = tachesBO();
  const journal = {};
  for (const d of Object.keys(plan)) journal[d] = journalBO(d);
  const a = activite(plan, journal, ts, { from, to });
  const seg = `<div class="seg" role="group" aria-label="Période">${Object.entries(P).map(([k, v]) => `<button data-act="bo-periode-activite" data-v="${k}" aria-pressed="${k === per}">${esc(v[2])}</button>`).join('')}</div>`;
  const tete = `<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px"><h2 style="margin:0">Activité du back office</h2><span class="spacer"></span>${seg}</div>
    <p class="tiny muted" style="margin:0 0 10px">Volumes saisis dans la carte « Back office du jour », du ${esc(fmtCourt(from))} à aujourd’hui.</p>`;
  if (!a.joursSaisis) return `${tete}<section class="card"><p style="margin:0">Pas encore de volumes saisis. Remplissez les compteurs du jour (mails en début et fin de journée, appels) ou le nombre traité pour chaque tâche dans Aujourd’hui.</p></section>`;
  const tuile = (titre, val, sous) => `<div class="card bo-tuile"><span class="tiny muted">${esc(titre)}</span><b>${esc(val)}</b><small class="muted">${esc(sous)}</small></div>`;
  const cpt = (k, lib) => tuile(`${lib} (moyenne)`, a.cpt[k] ? fmtN(a.cpt[k].moyenne) : '–', a.cpt[k] ? `${a.cpt[k].n} jour(s)` : 'aucune saisie');
  const tuiles = [
    tuile('Jours saisis', a.joursSaisis, `sur ${a.jours} jours ouvrés`), cpt('md', 'Mails en début de journée'), cpt('mf', 'Mails en fin de journée'),
    tuile('Programme complet', `${a.completPct} %`, 'des jours ouvrés'),
    ...ts.map(t => tuile(t.nom, fmtN(a.totaux[t.id]?.total ?? 0), a.totaux[t.id]?.n ? `${fmtN(a.totaux[t.id].total / a.totaux[t.id].n)} par jour en moyenne` : 'aucune saisie')),
  ].join('');
  const ids = Object.keys(a.parCollab);
  const tableau = `<section class="card" style="overflow-x:auto;margin-top:12px"><header><h2>Moyenne par jour de back office</h2></header><table class="bo-table"><thead><tr><th>Collaborateur</th><th>Jours saisis</th>${ts.map(t => `<th>${esc(t.nom)}</th>`).join('')}</tr></thead>
    <tbody>${ids.map(id => `<tr><th>${esc(nomCollab(id))}</th><td class="num">${a.parCollab[id].n}</td>${ts.map(t => `<td class="num">${a.parCollab[id].t[t.id] != null ? fmtN(a.parCollab[id].t[t.id]) : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`;
  return `${tete}<div class="bo-tuiles">${tuiles}</div>
    <h3 style="margin:16px 0 8px">Volume par semaine</h3><div class="bo-graphes">${ts.map(t => barres(t.nom, a.semaines, t.id)).join('')}</div>${tableau}
    <p class="tiny muted">Les moyennes ne comptent que les jours où un volume a été saisi. Un jour en relais est réparti entre les deux personnes.</p>`;
}

export const choisirPeriode = (quoi, v) => choisirVue(quoi === 'equite' ? 'boPeriodeEquite' : 'boPeriodeActivite', v);
export const choisirJourBureaux = d => { ui.boJourBureaux = d; };

SOUS_VUES.bureaux = { nom: 'Bureaux', render: renderBureaux };
SOUS_VUES.equite = { nom: 'Équité', render: renderEquite };
SOUS_VUES.activite = { nom: 'Activité', render: renderActivite };
