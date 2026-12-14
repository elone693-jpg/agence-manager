// Parcours dans un vrai navigateur (Chromium), en taille Mac et en taille iPhone, avec les données
// d'exemple. Vérifie que chaque écran s'affiche sans erreur JavaScript et rejoue les régressions
// déjà rencontrées (navigation semaine sur iPhone, vues par défaut).
// Usage : node tests-e2e/parcours.cjs   (lance son propre serveur local)

const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 8700 + Math.floor(Math.random() * 200);
const URL = `http://localhost:${PORT}/`;
const ECRANS = ['aujourdhui', 'planning', 'taches', 'equipe', 'backoffice', 'obligations', 'planifier', 'avalider', 'reglages'];
const echecs = [];
let nb = 0;

async function etape(nom, fn) {
  nb++;
  try { await fn(); console.log(`ok - ${nom}`); } catch (e) { echecs.push(nom); console.log(`ÉCHEC - ${nom}\n    ${String(e.message).split('\n')[0]}`); }
}
const verifier = (cond, msg) => { if (!cond) throw new Error(msg); };

async function ouvrir(navigateur, options) {
  const ctx = await navigateur.newContext(options);
  const page = await ctx.newPage();
  page.erreurs = [];
  page.on('pageerror', e => page.erreurs.push(e.message));
  await page.goto(`${URL}#/aujourdhui`);
  await page.waitForSelector('[data-act="charger-exemple"]', { timeout: 10000 });
  await page.click('[data-act="charger-exemple"]');
  await page.waitForTimeout(300);
  return page;
}
const aller = async (page, ecran) => { await page.goto(`${URL}#/${ecran}`); await page.waitForTimeout(350); };
const titre = page => page.locator('.plan-bar h2').first().innerText();
const actif = (page, act) => page.locator(`[data-act="${act}"][aria-pressed="true"]`).first().innerText();

// Point 4 : semaine de Planifier avec au moins un moment déplaçable (on avance de semaine si besoin).
async function semaineAvecMoment(page, selecteur) {
  await aller(page, 'planifier');
  if (await actif(page, 'vue-planif') !== 'Semaine') { await page.click('[data-act="vue-planif"][data-v="semaine"]'); await page.waitForTimeout(250); }
  // On cherche de 2 semaines avant à 4 semaines après la semaine affichée.
  const pas = async d => { await page.click(`[data-act="planif-semaine"][data-delta="${d}"]`); await page.waitForTimeout(250); };
  if (!(await page.locator(selecteur).count())) { await pas(-7); await pas(-7); }
  for (let i = 0; i < 6 && !(await page.locator(selecteur).count()); i++) await pas(7);
  verifier(await page.locator(selecteur).count() > 0, 'aucun moment déplaçable sur 6 semaines');
}
// Déplace par ⇄ puis « Déplacer ici » vers un autre jour ; renvoie [jour de départ, jour d'arrivée].
async function deplacerParBouton(page, selecteur) {
  const ev = page.locator(selecteur).first();
  const depart = await ev.evaluate(e => e.closest('.sem-jour').dataset.date);
  const nomCible = await ev.evaluate(e => e.dataset.k || e.dataset.id);
  await ev.locator('[data-act="sem-choisir"]').click(); await page.waitForTimeout(200);
  const ici = page.locator(`.sem-jour:not([data-date="${depart}"]) [data-act="sem-deposer"]`).first();
  const arrivee = await ici.getAttribute('data-date');
  await ici.click(); await page.waitForTimeout(300);
  const ou = await page.locator(`[data-drag][data-k="${nomCible}"], [data-drag][data-id="${nomCible}"]`).first().evaluate(e => e.closest('.sem-jour').dataset.date);
  verifier(ou === arrivee, `attendu le ${arrivee}, trouvé le ${ou}`);
  return [depart, arrivee];
}

(async () => {
  const serveur = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const navigateur = await chromium.launch();
  try {
    // ---------- Mac ----------
    await etape('Mac : onglet Back office absent sans migration', async () => {
      const ctx = await navigateur.newContext({ viewport: { width: 1400, height: 900 } }), page = await ctx.newPage();
      await page.goto(`${URL}#/aujourdhui`); await page.waitForSelector('#nav a');
      verifier(await page.locator('#nav a[href="#/backoffice"]').count() === 0, 'onglet présent');
      await ctx.close();
    });

    // ---------- Reprise du back office (étape 3) : copie du back office déjà lue, deux fiches existantes ----------
    const { scenario } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'tests', 'fixtures', 'scenarioBO.mjs')).href);
    const graine = {
      bo: JSON.stringify({ payload: scenario(1), sha: 'e2e', lu: '2026-12-15T09:00:00.000Z', jours: null, calculeLe: '' }),
      moteur: JSON.stringify({ html: require('node:fs').readFileSync(path.join(__dirname, '..', 'tests', 'fixtures', 'rotation-back-office.html'), 'utf8'), lu: Date.now() }),
      donnees: JSON.stringify({ equipe: { x: { prenom: 'Léa', nom: 'Martin', actif: true, _t: 1 }, y: { prenom: 'Bastien', nom: 'Roux', actif: true, _t: 1 } } }),
    };
    const ouvrirReprise = async options => {
      const ctx = await navigateur.newContext(options), page = await ctx.newPage();
      await ctx.addInitScript(g => {
        // Compte les écouteurs « change » posés sur l'élément #dlg lui-même (ils survivent à la fermeture).
        window.__changeSurDlg = 0;
        const ajouter = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (type, ...r) { if (type === 'change' && this.id === 'dlg') window.__changeSurDlg++; return ajouter.call(this, type, ...r); };
        if (localStorage.getItem('am:e2e-graine')) return;
        localStorage.setItem('am:bo', g.bo); localStorage.setItem('am:bo-moteur', g.moteur); localStorage.setItem('am:donnees', g.donnees);
        localStorage.setItem('am:e2e-graine', '1');
      }, graine);
      page.erreurs = []; page.on('pageerror', e => page.erreurs.push(e.message));
      await page.clock.setFixedTime(new Date('2026-12-15T10:00:00'));
      await page.goto(`${URL}#/reglages`); await page.waitForSelector('[data-act="bo-reprise"]');
      await page.click('[data-act="bo-reprise"]');
      await page.waitForFunction(() => /jours identiques/.test(document.querySelector('.rep-conformite')?.innerText ?? ''), null, { timeout: 30000 });
      return { ctx, page };
    };
    const rep = await ouvrirReprise({ viewport: { width: 1400, height: 900 } }).catch(e => ({ erreur: e }));
    await etape('Mac : reprise, aperçu et conformité', async () => {
      verifier(!rep.erreur, String(rep.erreur?.message).split('\n')[0]);
      const t = await rep.page.locator('.rep-conformite').innerText();
      verifier(/0 différence/.test(t), t);
      verifier(await rep.page.locator('.rep-equipe select').count() === 6, 'six membres attendus');
      verifier(!(await rep.page.locator('[data-rep-appliquer]').isDisabled()), 'Appliquer désactivé sans raison');
    });
    await etape('Mac : reprise, un conflit bloque Appliquer', async () => {
      const s = rep.page.locator('.rep-equipe select');
      await s.nth(0).selectOption('x'); await s.nth(1).selectOption('x'); await rep.page.waitForTimeout(300);
      verifier(await rep.page.locator('[data-rep-appliquer]').isDisabled(), 'Appliquer actif malgré le conflit');
      verifier(await rep.page.locator('.rep-conflit').isVisible(), 'message de conflit absent');
      await s.nth(1).selectOption(''); await rep.page.waitForTimeout(300);
      verifier(!(await rep.page.locator('[data-rep-appliquer]').isDisabled()), 'Appliquer reste désactivé');
    });
    await etape('Mac : reprise, rouvrir n’accumule pas les écouteurs ; l’ancien outil est signalé', async () => {
      const p = rep.page;
      verifier(/saisissez les absences dans AgenceManager/.test(await p.locator('#f-reprise').innerText()), 'avertissement sur l’ancien outil absent');
      await p.click('#dlg [data-close]'); await p.waitForTimeout(200);
      await p.click('[data-act="bo-reprise"]');
      await p.waitForFunction(() => /jours identiques/.test(document.querySelector('.rep-conformite')?.innerText ?? ''), null, { timeout: 30000 });
      const n = await p.evaluate(() => window.__changeSurDlg);
      verifier(n === 0, `${n} écouteur(s) posé(s) sur #dlg`);
    });
    await etape('Mac : reprise, appliquer', async () => {
      const p = rep.page;
      await p.click('[data-rep-appliquer]'); await p.waitForTimeout(500);
      verifier(await p.locator('#nav a[href="#/backoffice"]').count() > 0, 'onglet Back office absent après reprise');
      await p.goto(`${URL}#/reglages`); await p.waitForTimeout(400);
      verifier(/Reprise faite/.test(await p.locator('#back-office-fusion').innerText()), 'Réglages sans « Reprise faite »');
    });
    await etape('Mac : bascule, Planifier et Équipe lisent le back office repris', async () => {
      const p = rep.page;
      await p.goto(`${URL}#/planifier`); await p.waitForTimeout(400);
      verifier(!(await p.locator('[data-o="eviterBO"]').isDisabled()), 'case « Éviter les jours de back office » désactivée');
      await p.goto(`${URL}#/equipe`); await p.waitForTimeout(400);
      verifier(await p.locator('.bo-tag').count() > 1, 'aucune étiquette BO dans la grille de présence');
    });
    await etape('Mac : bascule, ancien outil réduit à une ligne', async () => {
      const p = rep.page;
      await p.goto(`${URL}#/reglages`); await p.waitForTimeout(400);
      verifier(await p.locator('#back-office .bo-ancien-lien').isVisible(), 'ligne « repris dans AgenceManager » absente');
      verifier(await p.locator('[data-change="bo-actif"]').count() === 0, 'case « Lire l’outil back office » encore là');
    });
    await etape('Mac : reprise, annuler', async () => {
      const p = rep.page;
      await p.goto(`${URL}#/reglages`); await p.waitForTimeout(400);
      await p.click('[data-act="bo-reprise-annuler"]'); await p.waitForTimeout(200);
      await p.click('[data-ok]'); await p.waitForTimeout(500);
      verifier(await p.locator('#nav a[href="#/backoffice"]').count() === 0, 'onglet encore présent après annulation');
      verifier(await p.locator('[data-act="bo-reprise"]').count() === 1, 'bouton de reprise absent après annulation');
      verifier(!p.erreurs.length, p.erreurs.join(' | '));
    });
    if (rep.ctx) await rep.ctx.close();
    await etape('iPhone : reprise, dialogue lisible', async () => {
      const r = await ouvrirReprise({ ...devices['iPhone 13'] });
      const deborde = await r.page.evaluate(() => document.querySelector('#dlg').scrollWidth > document.querySelector('#dlg').clientWidth + 1);
      verifier(!deborde, 'débordement horizontal');
      await r.page.click('#dlg [data-close]'); await r.page.waitForTimeout(200);
      verifier(!r.page.erreurs.length, r.page.erreurs.join(' | '));
      await r.ctx.close();
    });

    const mac = await ouvrir(navigateur, { viewport: { width: 1400, height: 900 } });
    for (const e of ECRANS) {
      await etape(`Mac : écran ${e} affiché sans erreur`, async () => {
        await aller(mac, e);
        verifier((await mac.locator('#view').innerText()).trim().length > 20, 'écran vide');
        verifier(!mac.erreurs.length, mac.erreurs.join(' | '));
      });
    }
    await etape('Mac : absence commencée, « Terminer hier » et suppression confirmée', async () => {
      const r = await mac.evaluate(async () => {
        const { store, today } = await import('/js/ui/ctx.js');
        const { addDays } = await import('/js/core/dates.js');
        const c = store.list('equipe')[0].id, t = today();
        store.put('absences', { id: 'e2e-en-cours', collab: c, type: 'maladie', du: addDays(t, -10), au: addDays(t, 5), portionDebut: 'journee', portionFin: 'journee', statut: 'validee', note: '' });
        store.put('absences', { id: 'e2e-passee', collab: c, type: 'conges', du: addDays(t, -20), au: addDays(t, -18), portionDebut: 'journee', portionFin: 'journee', statut: 'validee', note: '' });
        (await import('/js/ui/forms.js')).ouvrirAbsence({ id: 'e2e-en-cours' });
        return { hier: addDays(t, -1) };
      });
      await mac.waitForTimeout(250);
      await mac.click('#dlg [data-terminer]'); await mac.waitForTimeout(250);
      const au = await mac.evaluate(async () => (await import('/js/ui/ctx.js')).store.get('absences', 'e2e-en-cours').au);
      verifier(au === r.hier, `fin ${au}, attendu ${r.hier}`);
      await mac.evaluate(async () => (await import('/js/ui/forms.js')).ouvrirAbsence({ id: 'e2e-passee' }));
      await mac.waitForTimeout(250);
      verifier(await mac.locator('#dlg [data-terminer]').count() === 0, '« Terminer hier » proposé pour une absence finie');
      await mac.click('#dlg [data-suppr]'); await mac.waitForTimeout(250);
      verifier(await mac.locator('#dlg [data-ok]').count() === 1, 'pas de confirmation avant de supprimer une absence passée');
      await mac.click('#dlg [data-close]'); await mac.waitForTimeout(250);
      const reste = await mac.evaluate(async () => !!(await import('/js/ui/ctx.js')).store.get('absences', 'e2e-passee'));
      verifier(reste, 'absence supprimée malgré « Annuler »');
      verifier(await mac.locator('#dlg [data-suppr]').count() === 1, 'la fiche de l’absence ne s’est pas rouverte après « Annuler »');
      await mac.click('#dlg [data-close]'); await mac.waitForTimeout(250);
      await mac.evaluate(async () => { const { store } = await import('/js/ui/ctx.js'); store.remove('absences', 'e2e-en-cours'); store.remove('absences', 'e2e-passee'); });
      verifier(!mac.erreurs.length, mac.erreurs.join(' | '));
    });
    await etape('Mac : Planning, semaine suivante puis Aujourd’hui', async () => {
      await aller(mac, 'planning');
      const t0 = await titre(mac);
      await mac.click('[data-act="semaine"][data-delta="7"]'); await mac.waitForTimeout(200);
      verifier(await titre(mac) !== t0, 'la semaine n’a pas changé');
      await mac.click('[data-act="semaine"][data-delta="0"]'); await mac.waitForTimeout(200);
      // « Aujourd'hui » = la semaine qui contient aujourd'hui (le week-end, ce n'est pas celle d'ouverture).
      verifier(await mac.locator('.week-head .today').count() === 1, 'la colonne d’aujourd’hui n’est pas affichée');
    });
    await etape('Mac : vues par défaut (Planifier Mois, Présence 15 jours)', async () => {
      await aller(mac, 'planifier');
      verifier(await actif(mac, 'vue-planif') === 'Mois', 'Planifier devrait être en Mois');
      await aller(mac, 'equipe');
      verifier(await actif(mac, 'plage-presence') === '15 jours', 'Présence devrait être sur 15 jours');
    });
    await etape('Mac : Planifier en semaine, 5 jours et navigation', async () => {
      await aller(mac, 'planifier');
      await mac.click('[data-act="vue-planif"][data-v="semaine"]'); await mac.waitForTimeout(250);
      verifier(await mac.locator('.sem-grille .sem-jour').count() === 5, 'il faut 5 jours');
      const t0 = await titre(mac);
      await mac.click('[data-act="planif-semaine"][data-delta="7"]'); await mac.waitForTimeout(250);
      verifier(await titre(mac) !== t0, 'la semaine n’a pas changé');
      await mac.click('[data-act="vue-planif"][data-v="mois"]'); await mac.waitForTimeout(200);
    });
    await etape('Mac : consignes Claude grisées hors de l’app Mac', async () => {
      await aller(mac, 'planifier');
      verifier(!(await mac.locator('[data-act="planif-ia"]').isEnabled()), 'le bouton devrait être grisé');
    });
    await etape('Mac : consignes par mois (datée passée retirée, mois terminé à garder ou non)', async () => {
      await mac.evaluate(async () => {
        const { store, reglagesPlanif, today } = await import('/js/ui/ctx.js');
        const m = today().slice(0, 7), [a, mo] = m.split('-').map(Number);
        const precedent = mo === 1 ? `${a - 1}-12` : `${a}-${String(mo - 1).padStart(2, '0')}`;
        const regles = [
          { type: 'interdire', activite: 'de', joursSemaine: [4], mois: precedent },
          { type: 'interdire', du: '2020-01-01', au: '2020-01-05' },
          { type: 'horaire', activite: 'em', avant: '17:00', mois: m },
        ];
        store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), regles } });
      });
      await mac.reload(); await mac.waitForTimeout(400); await aller(mac, 'planifier');
      const regles = () => mac.evaluate(async () => (await import('/js/ui/ctx.js')).reglagesPlanif().regles);
      verifier((await regles()).length === 2, 'la consigne datée passée aurait dû être retirée');
      verifier(await mac.locator('[data-act="planif-reconduire"][data-i]').count() === 3, 'il faut 3 choix pour la consigne du mois terminé');
      verifier(await mac.locator('[data-act="planif-regle-toujours"]').count() === 1, 'bouton Toujours attendu sur la consigne du mois');
      await mac.locator('[data-act="planif-reconduire"][data-mode="mois"][data-i]').click(); await mac.waitForTimeout(250);
      const apres = await regles();
      verifier(apres.every(r => r.mois === apres[1].mois) && !(await mac.locator('[data-act="planif-reconduire"]').count()), 'la consigne n’a pas été reconduite pour le mois courant');
      await mac.locator('[data-act="planif-regle-toujours"]').first().click(); await mac.waitForTimeout(250);
      verifier((await regles()).some(r => !r.mois), 'Toujours n’a pas retiré le mois');
      await mac.evaluate(async () => { const { store, reglagesPlanif } = await import('/js/ui/ctx.js'); store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), regles: [] } }); });
    });
    await etape('Mac : une modification faite juste avant de fermer est gardée (sauvegarde forcée)', async () => {
      await mac.evaluate(async () => { const { store, reglagesPlanif } = await import('/js/ui/ctx.js'); store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), maxParJour: 7 } }); });
      await mac.reload(); await mac.waitForTimeout(300); // rechargement immédiat, sans attendre les 150 ms
      verifier(await mac.evaluate(async () => (await import('/js/ui/ctx.js')).reglagesPlanif().maxParJour) === 7, 'la modification a été perdue au rechargement');
      await mac.evaluate(async () => { const { store, reglagesPlanif } = await import('/js/ui/ctx.js'); store.put('reglages', { ...store.reglages(), id: 'general', planif: { ...reglagesPlanif(), maxParJour: 3 } }); });
    });
    await etape('Mac : tâche répétée sur une absence, occurrence déplacée seule puis Annuler', async () => {
      const id = await mac.evaluate(async () => {
        const { store, equipe, today } = await import('/js/ui/ctx.js');
        const { mondayOf, addDays } = await import('/js/core/dates.js');
        const lundi = addDays(mondayOf(today()), 14), c = equipe()[1].id;
        store.put('absences', { collab: c, type: 'conges', du: lundi, au: lundi, portionDebut: 'journee', portionFin: 'journee', statut: 'validee', note: '' });
        return store.put('taches', { titre: 'Point individuel e2e', date: lundi, debut: '09:00', fin: '09:30', collabs: [c], statut: 'afaire', prio: 'normale', cat: 'reunion', rec: { freq: 'hebdo' } });
      });
      await aller(mac, 'planifier');
      const bouton = mac.locator(`[data-act="occ-deplacer"][data-id="${id}"]`);
      verifier(await bouton.count() === 1, 'l’occurrence sur l’absence n’est pas proposée au déplacement');
      const [occ, cible] = [await bouton.getAttribute('data-occ'), await bouton.getAttribute('data-date')];
      await bouton.click(); await mac.waitForTimeout(250);
      const etat = () => mac.evaluate(async i => { const { store } = await import('/js/ui/ctx.js'); return { serie: store.get('taches', i), copies: store.list('taches').filter(t => t.serie === i) }; }, id);
      let e = await etat();
      verifier(e.serie.occ?.[occ]?.annule && e.copies.length === 1 && e.copies[0].date === cible && e.copies[0].debut === '09:00', 'déplacement mal enregistré');
      verifier(!(await mac.locator(`[data-act="occ-deplacer"][data-id="${id}"]`).count()), 'l’occurrence est encore signalée après déplacement');
      await mac.locator('.toast button').last().click(); await mac.waitForTimeout(250);
      e = await etat();
      verifier(!e.serie.occ?.[occ]?.annule && !e.copies.length, 'Annuler n’a pas tout remis');
      await mac.evaluate(async i => (await import('/js/ui/ctx.js')).store.remove('taches', i), id);
    });
    await etape('Mac : Présence en semaine, 5 colonnes', async () => {
      await aller(mac, 'equipe');
      await mac.click('[data-act="plage-presence"][data-v="semaine"]'); await mac.waitForTimeout(200);
      verifier(await mac.locator('.presence thead th').count() === 6, 'il faut 5 jours + la colonne des noms');
    });
    await etape('Mac : semaine de Planifier, déplacer une proposition (⇄ puis Déplacer ici)', async () => {
      await semaineAvecMoment(mac, '.sem-ev.propose[data-k]');
      await deplacerParBouton(mac, '.sem-ev.propose[data-k]');
      verifier(/Proposition déplacée/.test(await mac.locator('.toast').last().innerText()), 'pas de message de confirmation');
    });
    await etape('Mac : glisser un rendez-vous créé vers un autre jour, puis Annuler', async () => {
      await semaineAvecMoment(mac, '.sem-ev[data-id]');
      const ev = mac.locator('.sem-ev[data-id]').first();
      const id = await ev.getAttribute('data-id');
      const depart = await ev.evaluate(e => e.closest('.sem-jour').dataset.date);
      const cible = mac.locator(`.sem-jour:not([data-date="${depart}"])`).first();
      const arrivee = await cible.getAttribute('data-date');
      await ev.dragTo(cible); await mac.waitForTimeout(300);
      const date = () => mac.evaluate(async i => (await import('/js/ui/ctx.js')).store.get('taches', i).date, id);
      verifier(await date() === arrivee, `date ${await date()} au lieu de ${arrivee}`);
      await mac.locator('.toast button').last().click(); await mac.waitForTimeout(300);
      verifier(await date() === depart, 'Annuler n’a pas remis la date');
    });
    // ---------- Back office (données d'exemple « reprises ») ----------
    const boSemaineSuivante = async page => { await aller(page, 'backoffice'); await page.click('[data-act="bo-sousvue"][data-v="planning"]'); await page.waitForTimeout(150); await page.click('[data-act="bo-semaine"][data-delta="7"]'); await page.waitForTimeout(250); };
    const boJourOuvre = page => page.locator('.bo-grille .sem-jour:not(.bo-ferie)').first();
    await etape('Mac : Back office, semaine en 5 colonnes avec une personne par jour', async () => {
      await boSemaineSuivante(mac);
      verifier(await mac.locator('.bo-grille .sem-jour').count() === 5, 'il faut 5 colonnes');
      const jours = mac.locator('.bo-grille .sem-jour:not(.bo-ferie)');
      for (let i = 0; i < await jours.count(); i++) verifier((await jours.nth(i).locator('.bo-qui').innerText()).trim().length > 0, `jour ${i} sans personne`);
    });
    await etape('Mac : échange sur un jour, aperçu puis Revenir à l’automatique', async () => {
      await boSemaineSuivante(mac);
      const j = boJourOuvre(mac), date = await j.getAttribute('data-date');
      await j.locator('[data-act="bo-jour"]').click(); await mac.waitForTimeout(200);
      await mac.locator('#f-bo-jour input[name="qui"]:not(:checked):not(:disabled)').first().check(); await mac.waitForTimeout(150);
      verifier(await mac.locator('#bo-conseq li').count() >= 2, 'aperçu des conséquences vide');
      await mac.click('[type="submit"][form="f-bo-jour"]'); await mac.waitForTimeout(300);
      verifier(await mac.locator(`.sem-jour[data-date="${date}"] .bo-manuel`).count() === 1, 'pas de pastille manuel');
      await mac.locator(`.sem-jour[data-date="${date}"] [data-act="bo-jour"]`).click(); await mac.waitForTimeout(200);
      await mac.click('[data-bo-reset]'); await mac.waitForTimeout(300);
      verifier(await mac.locator(`.sem-jour[data-date="${date}"] .bo-manuel`).count() === 0, 'pastille manuel restée');
    });
    await etape('Mac : fermer puis rouvrir un jour à venir', async () => {
      await boSemaineSuivante(mac);
      const date = await mac.locator('.bo-grille .sem-jour:not(.bo-ferie)').nth(3).getAttribute('data-date');
      await mac.locator(`.sem-jour[data-date="${date}"] [data-act="bo-jour"]`).click(); await mac.waitForTimeout(200);
      await mac.click('#f-bo-jour .bo-cal summary');
      verifier((await mac.locator('#f-bo-jour input[name="motif"]').inputValue()) === 'Décision de la direction', 'motif non prérempli');
      verifier(await mac.locator('#bo-conseq-cal li').count() >= 1, 'aperçu de la fermeture vide');
      await mac.click('[data-bo-fermer]'); await mac.waitForTimeout(300);
      verifier((await mac.locator(`.sem-jour[data-date="${date}"]`).innerText()).includes('Décision de la direction'), 'motif non affiché');
      await mac.locator(`.sem-jour[data-date="${date}"] [data-act="bo-jour"]`).click(); await mac.waitForTimeout(200);
      await mac.click('[data-bo-retablir]'); await mac.waitForTimeout(300);
      verifier(!(await mac.locator(`.sem-jour[data-date="${date}"]`).innerText()).includes('Décision de la direction'), 'jour toujours fermé');
    });
    await etape('Mac : ordre de passage, une flèche puis Annuler', async () => {
      await boSemaineSuivante(mac);
      const avant = await mac.locator('.bo-ordre li').allInnerTexts();
      verifier(avant.length >= 2, 'ordre de passage vide');
      await mac.click('[data-act="bo-ordre-descendre"][data-i="0"]'); await mac.waitForTimeout(250);
      verifier(await mac.locator('[data-act="bo-ordre-appliquer"]').count() === 1, 'pas de bouton Appliquer');
      await mac.click('[data-act="bo-ordre-annuler"]'); await mac.waitForTimeout(250);
      verifier(await mac.locator('[data-act="bo-ordre-appliquer"]').count() === 0, 'brouillon resté');
    });
    await etape('Mac : sous-vues Bureaux, Équité, Activité sans erreur', async () => {
      await aller(mac, 'backoffice');
      await mac.click('[data-act="bo-sousvue"][data-v="bureaux"]'); await mac.waitForTimeout(250);
      verifier(await mac.locator('svg.bo-plan').count() === 1, 'plan des bureaux absent');
      await mac.click('[data-act="bo-sousvue"][data-v="equite"]'); await mac.waitForTimeout(250);
      verifier(await mac.locator('.bo-equite tbody tr').count() === 5, `équité : ${await mac.locator('.bo-equite tbody tr').count()} lignes`);
      await mac.click('[data-act="bo-sousvue"][data-v="activite"]'); await mac.waitForTimeout(250);
      const tuile = mac.locator('.bo-tuile').first();
      verifier((await tuile.innerText()).includes('Jours saisis'), 'tuile Jours saisis absente');
      verifier(Number((await tuile.locator('b').innerText()).trim()) >= 1, 'aucun jour saisi');
      await mac.click('[data-act="bo-sousvue"][data-v="planning"]'); await mac.waitForTimeout(150);
    });
    // Carte du jour, fiche et absences : un mardi fixe, pour que la liste du jour existe quel que soit le jour du test.
    const mardi = await (async () => {
      const ctx = await navigateur.newContext({ viewport: { width: 1400, height: 900 } }), page = await ctx.newPage();
      await page.clock.setFixedTime(new Date('2026-12-15T10:00:00'));
      page.erreurs = []; page.on('pageerror', e => page.erreurs.push(e.message));
      await page.goto(`${URL}#/aujourdhui`); await page.waitForSelector('[data-act="charger-exemple"]'); await page.click('[data-act="charger-exemple"]'); await page.waitForTimeout(300);
      return page;
    })();
    await etape('Mac : carte Back office du jour, cocher une tâche puis recharger', async () => {
      await aller(mardi, 'aujourdhui');
      const carte = mardi.locator('.bo-carte');
      verifier(await carte.count() === 1, 'carte absente');
      await carte.locator('input[data-bo-tache="t_perso"]').check(); await mardi.waitForTimeout(200);
      await carte.locator('input[data-bo-cpt="md"]').fill('55'); await carte.locator('input[data-bo-cpt="md"]').press('Tab'); await mardi.waitForTimeout(400);
      await mardi.reload(); await mardi.waitForTimeout(400);
      verifier(await mardi.locator('.bo-carte input[data-bo-tache="t_perso"]').isChecked(), 'case décochée après rechargement');
      verifier((await mardi.locator('.bo-carte input[data-bo-cpt="md"]').inputValue()) === '55', 'compteur perdu');
    });
    await etape('Mac : fiche collaborateur, jour à éviter puis Enregistrer', async () => {
      await aller(mardi, 'equipe'); await mardi.click('[data-act="onglet-equipe"][data-o="membres"]'); await mardi.waitForTimeout(200);
      const id = await mardi.locator('[data-act="ouvrir-collab"]').first().getAttribute('data-id');
      await mardi.click(`[data-act="ouvrir-collab"][data-id="${id}"]`); await mardi.waitForTimeout(200);
      await mardi.locator('#f-collab input[name="boEviter"][value="1"]').check();
      await mardi.click('[type="submit"][form="f-collab"]'); await mardi.waitForTimeout(300);
      await mardi.click(`[data-act="ouvrir-collab"][data-id="${id}"]`); await mardi.waitForTimeout(200);
      verifier(await mardi.locator('#f-collab input[name="boEviter"][value="1"]').isChecked(), 'mardi à éviter non gardé');
      await mardi.click('#dlg [data-close]'); await mardi.waitForTimeout(150);
    });
    await etape('Mac : absence chaque mercredi après-midi sans date de fin', async () => {
      await aller(mardi, 'equipe');
      await mardi.click('[data-act="nouvelle-absence"]'); await mardi.waitForTimeout(200);
      await mardi.selectOption('#f-abs select[name="repete"]', 'hebdo');
      await mardi.locator('#f-abs input[name="jours"][value="2"]').check();
      await mardi.selectOption('#f-abs select[name="portionDebut"]', 'apresmidi');
      verifier((await mardi.locator('#f-abs input[name="au"]').inputValue()) === '', 'date de fin restée égale au début (une seule occurrence)');
      await mardi.locator('#f-abs input[name="sansFin"]').check();
      await mardi.click('[type="submit"][form="f-abs"]'); await mardi.waitForTimeout(300);
      await mardi.click('[data-act="onglet-equipe"][data-o="absences"]'); await mardi.waitForTimeout(200);
      verifier((await mardi.locator('#view').innerText()).includes('chaque mercredi'), 'répétition non affichée');
    });
    await etape('Mac : saisie en masse de 2 lignes dont 1 en erreur', async () => {
      await aller(mardi, 'equipe');
      await mardi.click('[data-act="saisie-masse"]'); await mardi.waitForTimeout(200);
      await mardi.fill('#f-masse textarea[name="masse"]', 'Marc 12/01/2027 16/01/2027 cp\nPersonne 12/01/2027'); await mardi.waitForTimeout(250);
      verifier(await mardi.locator('.bo-masse-ok').count() === 1, 'ligne valide non reconnue');
      verifier(await mardi.locator('.bo-masse-err').count() === 1, 'ligne en erreur non signalée');
      verifier((await mardi.locator('[data-importer]').innerText()).includes('1'), 'bouton Importer sans le nombre');
      await mardi.click('[data-importer]'); await mardi.waitForTimeout(300);
      await mardi.click('[data-act="onglet-equipe"][data-o="absences"]'); await mardi.waitForTimeout(200);
      verifier((await mardi.locator('#view').innerText()).includes('12 janv.'), 'absence importée absente');
    });
    await etape('Mac (mardi) : aucune erreur JavaScript', async () => verifier(!mardi.erreurs.length, mardi.erreurs.join(' | ')));
    await etape('Mac : Réglages, passer à 2 personnes par jour', async () => {
      await aller(mac, 'reglages');
      await mac.selectOption('[data-change="bo-reglage"][data-k="parJour"]', '2'); await mac.waitForTimeout(250);
      await boSemaineSuivante(mac);
      const qui = await boJourOuvre(mac).locator('.bo-qui').innerText();
      verifier(qui.includes(','), `une seule personne : ${qui}`);
      await aller(mac, 'reglages');
      await mac.selectOption('[data-change="bo-reglage"][data-k="parJour"]', '1'); await mac.waitForTimeout(250);
    });
    await etape('Mac : Réglages, exception de calendrier listée puis retirée', async () => {
      await boSemaineSuivante(mac);
      const date = await boJourOuvre(mac).getAttribute('data-date');
      await mac.locator(`.sem-jour[data-date="${date}"] [data-act="bo-jour"]`).click(); await mac.waitForTimeout(200);
      await mac.click('#f-bo-jour .bo-cal summary'); await mac.click('[data-bo-fermer]'); await mac.waitForTimeout(300);
      await aller(mac, 'reglages');
      verifier(await mac.locator(`.bo-exceptions [data-act="bo-cal-retirer"][data-date="${date}"]`).count() === 1, 'exception non listée');
      await mac.click(`.bo-exceptions [data-act="bo-cal-retirer"][data-date="${date}"]`); await mac.waitForTimeout(300);
      verifier(await mac.locator('.bo-exceptions [data-act="bo-cal-retirer"]').count() === 0, 'exception toujours listée');
    });
    await etape('Mac : aucune erreur JavaScript sur tout le parcours', async () => verifier(!mac.erreurs.length, mac.erreurs.join(' | ')));

    // ---------- iPhone ----------
    const iphone = await ouvrir(navigateur, { ...devices['iPhone 13'] });
    for (const e of ECRANS) {
      await etape(`iPhone : écran ${e} affiché sans erreur`, async () => {
        await aller(iphone, e);
        verifier((await iphone.locator('#view').innerText()).trim().length > 20, 'écran vide');
        verifier(!iphone.erreurs.length, iphone.erreurs.join(' | '));
      });
    }
    await etape('iPhone : vues par défaut à la semaine', async () => {
      await aller(iphone, 'planning');
      verifier(await actif(iphone, 'vue-planning') === 'Semaine', 'Planning devrait être en Semaine');
      verifier(await iphone.locator('.sem-liste .sem-jour').count() >= 5, 'liste de la semaine absente');
      await aller(iphone, 'planifier');
      verifier(await actif(iphone, 'vue-planif') === 'Semaine', 'Planifier devrait être en Semaine');
      await aller(iphone, 'equipe');
      verifier(await actif(iphone, 'plage-presence') === 'Semaine', 'Présence devrait être en Semaine');
    });
    await etape('iPhone : la flèche avance bien d’une semaine (régression du 13 déc.)', async () => {
      await aller(iphone, 'planning');
      const t0 = await titre(iphone);
      await iphone.click('[data-act="semaine"][data-delta="7"]'); await iphone.waitForTimeout(200);
      const t1 = await titre(iphone);
      verifier(t1 !== t0, `toujours ${t0}`);
      await iphone.click('[data-act="semaine"][data-delta="7"]'); await iphone.waitForTimeout(200);
      verifier(await titre(iphone) !== t1, `bloqué sur ${t1}`);
    });
    await etape('iPhone : bascule Jour affiche la barre des jours', async () => {
      await aller(iphone, 'planning');
      await iphone.click('[data-act="vue-planning"][data-v="jour"]'); await iphone.waitForTimeout(200);
      verifier(await iphone.locator('.daystrip button').count() === 7, 'barre des 7 jours absente');
      await iphone.click('[data-act="vue-planning"][data-v="semaine"]'); await iphone.waitForTimeout(200);
    });
    await etape('iPhone : semaine de Planifier, déplacer une proposition (⇄ puis Déplacer ici)', async () => {
      await semaineAvecMoment(iphone, '.sem-ev.propose[data-k]');
      await deplacerParBouton(iphone, '.sem-ev.propose[data-k]');
    });
    await etape('iPhone : Back office en liste par jour, sous-vues sans erreur', async () => {
      await aller(iphone, 'backoffice');
      await iphone.click('[data-act="bo-sousvue"][data-v="planning"]'); await iphone.waitForTimeout(200);
      const jours = iphone.locator('.bo-grille .sem-jour');
      verifier(await jours.count() === 5, 'il faut 5 jours');
      const [a, b] = [await jours.nth(0).boundingBox(), await jours.nth(1).boundingBox()];
      verifier(Math.abs(a.x - b.x) < 2 && b.y > a.y, 'jours côte à côte au lieu d’une liste');
      for (const v of ['bureaux', 'equite', 'activite', 'planning']) { await iphone.click(`[data-act="bo-sousvue"][data-v="${v}"]`); await iphone.waitForTimeout(200); }
    });
    await etape('iPhone : carte Back office du jour visible dans Aujourd’hui', async () => {
      await aller(iphone, 'aujourdhui');
      verifier(await iphone.locator('.bo-carte').count() === 1, 'carte absente');
    });
    await etape('iPhone : aucune erreur JavaScript sur tout le parcours', async () => verifier(!iphone.erreurs.length, iphone.erreurs.join(' | ')));
  } finally {
    await navigateur.close();
    serveur.kill();
  }
  console.log(`\n${nb - echecs.length}/${nb} étapes réussies`);
  process.exit(echecs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
