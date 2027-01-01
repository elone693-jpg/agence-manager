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

    // ---------- Après la reprise (faite sur le Mac, reçue par la synchro) : plus d'ancien moteur ----------
    const { scenario } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'tests', 'fixtures', 'scenarioBO.mjs')).href);
    const graine = {
      bo: JSON.stringify({ payload: scenario(1), sha: 'e2e', lu: '2026-12-15T09:00:00.000Z', jours: null, calculeLe: '' }),
      donnees: JSON.stringify({ equipe: { x: { prenom: 'Léa', nom: 'Martin', actif: true, _t: 1 }, y: { prenom: 'Anatole', nom: 'Roux', actif: true, _t: 1 } } }),
    };
    const ctxRep = await navigateur.newContext({ viewport: { width: 1400, height: 900 } }), rep = await ctxRep.newPage();
    await ctxRep.addInitScript(g => {
      if (localStorage.getItem('am:e2e-graine')) return;
      localStorage.setItem('am:bo', g.bo); localStorage.setItem('am:bo-moteur', '{"html":"x","lu":1}'); localStorage.setItem('am:donnees', g.donnees);
      localStorage.setItem('am:e2e-graine', '1');
    }, graine);
    rep.erreurs = []; rep.on('pageerror', e => rep.erreurs.push(e.message));
    await rep.clock.setFixedTime(new Date('2026-12-15T10:00:00'));
    await rep.goto(`${URL}#/reglages`); await rep.waitForSelector('#back-office-fusion');
    await etape('Mac : sans reprise, ni bouton de reprise ni ancien moteur gardé', async () => {
      verifier(await rep.locator('[data-act="bo-reprise"]').count() === 0, 'bouton « Reprendre » encore là');
      verifier(/synchro/i.test(await rep.locator('#back-office-fusion').innerText()), 'pas d’indication de synchro');
      verifier(await rep.evaluate(() => localStorage.getItem('am:bo-moteur')) === null, 'am:bo-moteur gardée');
      await rep.goto(`${URL}#/planifier`); await rep.waitForTimeout(400);
      const pl = await rep.locator('main').innerText();
      verifier(/après la synchro/.test(pl) && !/Reliez/.test(pl), 'Planifier ne dit pas de synchroniser');
      await rep.goto(`${URL}#/backoffice`); await rep.waitForTimeout(400);
      verifier(/après la synchro/.test(await rep.locator('main').innerText()), 'Back office ne dit pas de synchroniser');
      await rep.goto(`${URL}#/reglages`); await rep.waitForSelector('#back-office-fusion');
    });
    await etape('Mac : reprise reçue, onglet et Réglages sans annulation', async () => {
      await rep.evaluate(async () => {
        const { store, bo } = await import('/js/ui/ctx.js');
        const m = await import('/js/core/migrationBO.js');
        const plan = m.planReprise(bo.cache.payload, { correspondance: { lea: 'x', bas: 'y' }, collabsAM: store.list('equipe'), absencesAM: store.list('absences'), moi: null });
        m.ecrireReprise(store, plan, { quand: '2026-12-15T09:30', coupure: '2026-12-15', source: { depot: 'e2e', sha: 'e2e' } });
      });
      await rep.waitForTimeout(400);
      verifier(await rep.locator('#nav a[href="#/backoffice"]').count() > 0, 'onglet Back office absent après reprise');
      const t = await rep.locator('#back-office-fusion').innerText();
      verifier(/Reprise faite/.test(t), 'Réglages sans « Reprise faite »');
      verifier(await rep.locator('[data-act="bo-reprise-annuler"], [data-act="bo-reprise"]').count() === 0, 'reprise ou annulation encore proposée');
    });
    await etape('Mac : bascule, Planifier et Équipe lisent le back office repris', async () => {
      await rep.goto(`${URL}#/planifier`); await rep.waitForTimeout(400);
      verifier(!(await rep.locator('[data-o="eviterBO"]').isDisabled()), 'case « Éviter les jours de back office » désactivée');
      await rep.goto(`${URL}#/equipe`); await rep.waitForTimeout(400);
      verifier(await rep.locator('.bo-tag').count() > 1, 'aucune étiquette BO dans la grille de présence');
    });
    await etape('Mac : bascule, ancien outil réduit à une ligne, changement signalé', async () => {
      await rep.goto(`${URL}#/reglages`); await rep.waitForTimeout(400);
      verifier(await rep.locator('#back-office .bo-ancien-lien').isVisible(), 'ligne « repris dans AgenceManager » absente');
      verifier(await rep.locator('[data-change="bo-actif"]').count() === 0, 'case « Lire l’outil back office » encore là');
      await rep.evaluate(async () => { const { bo, store } = await import('/js/ui/ctx.js'); bo.cache = { ...bo.cache, sha: 'change' }; store.emit(); });
      await rep.waitForTimeout(300);
      verifier(await rep.locator('.bo-ancien-modifie').count() > 0, 'bandeau « ancien outil modifié » absent');
      verifier(!rep.erreurs.length, rep.erreurs.join(' | '));
    });
    await ctxRep.close();

    await etape('Lien de jumelage inconnu : « Annuler » n’envoie rien et garde la connexion', async () => {
      const ctx = await navigateur.newContext(), page = await ctx.newPage(), appels = [];
      await ctx.route(/^https:\/\/api\.github\.com/, r => { appels.push(r.request().url()); return r.abort(); });
      await page.goto(`${URL}#/aujourdhui`); await page.waitForSelector('[data-act="charger-exemple"]');
      await page.click('[data-act="charger-exemple"]'); await page.waitForTimeout(400);
      const code = Buffer.from(JSON.stringify({ v: 1, o: 'inconnu', r: 'depot', t: 'jeton' })).toString('base64url');
      await page.goto(`${URL}?lien#/jumeler?c=${code}`); await page.waitForSelector('#dlg[open] [data-choix]');
      verifier((await page.locator('#dlg').innerText()).includes('inconnu/depot'), 'dépôt visé non affiché');
      await page.click('#dlg [data-close]'); await page.waitForTimeout(500);
      verifier(!appels.length, `appels envoyés : ${appels}`);
      verifier(await page.evaluate(() => localStorage.getItem('am:sync')) === null, 'appareil connecté malgré « Annuler »');
      verifier(await page.evaluate(() => new Promise(r => { const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.piege=1">'; document.body.append(d); setTimeout(() => r(!window.piege), 300); })), 'la politique de sécurité laisse passer un script en ligne');
      await ctx.close();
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
    // ---------- Planning : glisser-déposer des plages ----------
    const dndPreparer = async page => {
      await aller(page, 'planning');
      // Toujours la semaine prochaine (pas de cumul d'un appel à l'autre, qui décalerait Planifier).
      await page.click('[data-act="semaine"][data-delta="0"]'); await page.waitForTimeout(150);
      await page.click('[data-act="semaine"][data-delta="7"]'); await page.waitForTimeout(250);
      return page.evaluate(async () => {
        const { store, ui } = await import('/js/ui/ctx.js');
        const { addDays } = await import('/js/core/dates.js');
        const mer = addDays(ui.semaine, 2), jeu = addDays(ui.semaine, 3);
        const a = store.put('taches', { titre: 'DnD A', date: mer, debut: '10:00', fin: '11:00', statut: 'afaire', cat: 'admin', collabs: [] });
        const b = store.put('taches', { titre: 'DnD B', date: jeu, debut: '15:00', fin: '15:30', statut: 'afaire', cat: 'admin', collabs: [] });
        return { a, b, mer, jeu };
      });
    };
    const lireTache = (page, id) => page.evaluate(async i => { const t = (await import('/js/ui/ctx.js')).store.get('taches', i); return `${t.date} ${t.debut}-${t.fin}`; }, id);
    await etape('Mac : Planning, glisser une tâche à une autre heure et un autre jour, puis Annuler', async () => {
      const { a, mer, jeu } = await dndPreparer(mac); await mac.waitForTimeout(250);
      const bloc = mac.locator(`.ev[data-drag-plan][data-id="${a}"]`);
      verifier(await bloc.count() === 1, 'bloc non glissable');
      const hMin = Number(await mac.locator(`.daycol[data-date="${jeu}"]`).getAttribute('data-hmin'));
      await bloc.dragTo(mac.locator(`.daycol[data-date="${jeu}"]`), { sourcePosition: { x: 10, y: 6 }, targetPosition: { x: 10, y: (13 - hMin) * 52 + 6 } });
      await mac.waitForTimeout(300);
      verifier(await lireTache(mac, a) === `${jeu} 13:00-14:00`, `tâche à ${await lireTache(mac, a)}`);
      verifier(/Déplacé au .* à 13 h/.test(await mac.locator('.toast').last().innerText()), 'message de déplacement absent');
      await mac.locator('.toast button').last().click(); await mac.waitForTimeout(300);
      verifier(await lireTache(mac, a) === `${mer} 10:00-11:00`, 'Annuler n’a pas remis la tâche');
    });
    await etape('Mac : Planning, échanger deux tâches par glisser-déposer', async () => {
      const { a, b, mer, jeu } = await dndPreparer(mac); await mac.waitForTimeout(250);
      await mac.locator(`.ev[data-drag-plan][data-id="${a}"]`).dragTo(mac.locator(`.ev[data-drag-plan][data-id="${b}"]`));
      await mac.waitForTimeout(300);
      verifier(await lireTache(mac, a) === `${jeu} 15:00-16:00`, `A à ${await lireTache(mac, a)}`);
      verifier(await lireTache(mac, b) === `${mer} 10:00-10:30`, `B à ${await lireTache(mac, b)}`);
      verifier(/Échangé avec « DnD B »/.test(await mac.locator('.toast').last().innerText()), 'message d’échange absent');
      verifier(!mac.erreurs.length, mac.erreurs.join(' | '));
    });
    await etape('Mac : Planning, décaler une tâche d’une demi-heure dans sa colonne (prise au milieu) ; tâche faite non glissable', async () => {
      const { mer } = await dndPreparer(mac);
      const { c, f } = await mac.evaluate(async d => {
        const { store } = await import('/js/ui/ctx.js');
        return { c: store.put('taches', { titre: 'DnD C', date: d, debut: '16:00', fin: '17:30', statut: 'afaire', cat: 'admin', collabs: [] }),
          f: store.put('taches', { titre: 'DnD F', date: d, debut: '12:00', fin: '13:00', statut: 'fait', cat: 'admin', collabs: [] }) };
      }, mer);
      await mac.waitForTimeout(300);
      const hMin = Number(await mac.locator(`.daycol[data-date="${mer}"]`).getAttribute('data-hmin'));
      // Bloc centré d'abord : sinon Playwright fait défiler la page entre l'appui et le dragstart.
      await mac.locator(`.ev[data-id="${c}"]`).evaluate(x => x.scrollIntoView({ block: 'center' }));
      await mac.locator(`.ev[data-drag-plan][data-id="${c}"]`).dragTo(mac.locator(`.daycol[data-date="${mer}"]`),
        { sourcePosition: { x: 10, y: 40 }, targetPosition: { x: 10, y: (16 - hMin) * 52 + 40 + 26 } });
      await mac.waitForTimeout(300);
      verifier(await lireTache(mac, c) === `${mer} 16:30-18:00`, `tâche à ${await lireTache(mac, c)}`);
      verifier(await mac.locator(`.ev[data-id="${f}"]`).count() === 1, 'tâche faite absente');
      verifier(await mac.locator(`.ev[data-drag-plan][data-id="${f}"]`).count() === 0, 'tâche faite glissable');
    });
    await etape('Mac : tâche groupée, formation retirée du back office et suivi par personne', async () => {
      await aller(mac, 'planning');
      const { jour, c1, c2 } = await mac.evaluate(async () => {
        const { today, equipeActive, absencesSur } = await import('/js/ui/ctx.js');
        const { addDays, mondayOf } = await import('/js/core/dates.js');
        // Deux collaborateurs présents ce jour-là (l'exemple contient des congés).
        const absents = new Set(absencesSur(addDays(mondayOf(today()), 8)).map(a => a.collab));
        const [x, y] = equipeActive().filter(c => !absents.has(c.id));
        (await import('/js/ui/forms.js')).ouvrirTache({ preset: { date: addDays(mondayOf(today()), 8) } });
        return { jour: addDays(mondayOf(today()), 8), c1: x.id, c2: y.id };
      });
      const f = mac.locator('#f-tache');
      await f.locator('[name="titre"]').fill('Formation groupée');
      await f.locator('[name="debut"]').fill('09:00'); await f.locator('[name="fin"]').fill('12:00');
      await f.locator(`[data-collab="${c1}"]`).click(); await f.locator(`[data-collab="${c2}"]`).click();
      verifier(await f.locator('[name="retireBO"]').count() === 1, 'case « retirer du back office » absente');
      await f.locator('[name="retireBO"]').check();
      verifier(!/absent/i.test(await mac.locator('#t-conflits').innerText()), 'la tâche se signale en conflit avec ses propres absences');
      await mac.locator('button[form="f-tache"]').click(); await mac.waitForTimeout(300);
      const lire = () => mac.evaluate(async d => {
        const { store, absences } = await import('/js/ui/ctx.js');
        const t = store.list('taches').find(x => x.titre === 'Formation groupée');
        return { t, abs: absences().filter(a => a.source === 'tache' && a.tache === t.id && a.du === d) };
      }, jour);
      let { t, abs } = await lire();
      verifier(abs.length === 2 && abs.every(a => a.portionDebut === 'matin' && a.type === 'formation'), `absences calculées : ${JSON.stringify(abs)}`);
      await mac.evaluate(async id => (await import('/js/ui/forms.js')).ouvrirTache({ id }), t.id);
      verifier(await mac.locator('#t-suivi input[type="checkbox"]').count() === 2, 'suivi par personne absent');
      verifier(!/absent/i.test(await mac.locator('#t-conflits').innerText()), 'conflit avec ses propres absences (fiche rouverte)');
      for (const c of [c1, c2]) await mac.locator(`#t-suivi input[value="${c}"]`).check();
      await mac.locator('button[form="f-tache"]').click(); await mac.waitForTimeout(300);
      ({ t } = await lire());
      verifier(t.statut === 'fait' && t.faitPar.length === 2, `statut ${t.statut}, faitPar ${JSON.stringify(t.faitPar)}`);
      await mac.evaluate(async id => (await import('/js/ui/forms.js')).ouvrirAbsence({ id }), `tache:${t.id}:${c1}:${jour}`);
      verifier((await mac.locator('.dlg-head h2').last().innerText()) === 'Modifier la tâche', 'l’absence liée n’ouvre pas la tâche');
      await mac.locator('[data-close]').first().click(); await mac.waitForTimeout(200);
      // Date effacée : la case masquée ne reste pas enregistrée (elle reviendrait avec une nouvelle date).
      await mac.evaluate(async id => (await import('/js/ui/forms.js')).ouvrirTache({ id }), t.id);
      await mac.locator('#f-tache [name="date"]').fill('');
      await mac.locator('button[form="f-tache"]').click(); await mac.waitForTimeout(300);
      const sansDate = await mac.evaluate(async id => (await import('/js/ui/ctx.js')).store.get('taches', id), t.id);
      verifier(sansDate.date === '' && sansDate.retireBO === undefined, `retireBO resté : ${sansDate.retireBO}`);
      verifier(!mac.erreurs.length, mac.erreurs.join(' | '));
    });
    await etape('Mac : tâche sur deux jours (mêmes horaires), puis glisser le 2e jour', async () => {
      await aller(mac, 'planning');
      await mac.click('[data-act="semaine"][data-delta="0"]'); await mac.waitForTimeout(150);
      await mac.click('[data-act="semaine"][data-delta="7"]'); await mac.waitForTimeout(250);
      const { mar, mer, jeu, absent } = await mac.evaluate(async () => {
        const { ui, store, equipeActive } = await import('/js/ui/ctx.js'); const { addDays } = await import('/js/core/dates.js');
        const mar = addDays(ui.semaine, 1);
        // Un collaborateur absent le 2e jour seulement : la fiche doit le signaler (conflits jour par jour).
        const absent = equipeActive().at(-1).id;
        store.put('absences', { collab: absent, type: 'conges', du: addDays(mar, 1), au: addDays(mar, 1), portionDebut: 'journee', portionFin: 'journee', statut: 'validee' });
        (await import('/js/ui/forms.js')).ouvrirTache({ preset: { date: mar } });
        return { mar, mer: addDays(ui.semaine, 2), jeu: addDays(ui.semaine, 3), absent };
      });
      const f = mac.locator('#f-tache');
      await f.locator('[name="titre"]').fill('Séminaire deux jours');
      verifier(await f.locator('[name="au"]').count() === 1, 'champ « Dernier jour » absent');
      await f.locator('[name="au"]').fill(mer);
      await f.locator('[name="debut"]').fill('09:00'); await f.locator('[name="fin"]').fill('11:00');
      await f.locator(`[data-collab="${absent}"]`).click();
      verifier(/^mer\. .* : .*absent/m.test(await mac.locator('#t-conflits').innerText()), `absence du 2e jour non signalée : « ${await mac.locator('#t-conflits').innerText()} »`);
      await mac.locator('button[form="f-tache"]').click(); await mac.waitForTimeout(400);
      const id = await mac.evaluate(async () => (await import('/js/ui/ctx.js')).store.list('taches').find(x => x.titre === 'Séminaire deux jours').id);
      const blocs = mac.locator(`.ev[data-id="${id}"]`);
      verifier(await blocs.count() === 2, `${await blocs.count()} bloc(s) au lieu de 2`);
      verifier(/1\/2/.test(await blocs.nth(0).innerText()) && /2\/2/.test(await blocs.nth(1).innerText()), 'numéro du jour absent');
      const second = mac.locator(`.ev[data-drag-plan][data-id="${id}"][data-date="${mer}"]`);
      await second.evaluate(x => x.scrollIntoView({ block: 'center' }));
      const hMin = Number(await mac.locator(`.daycol[data-date="${jeu}"]`).getAttribute('data-hmin'));
      await second.dragTo(mac.locator(`.daycol[data-date="${jeu}"]`), { sourcePosition: { x: 10, y: 6 }, targetPosition: { x: 10, y: (9 - hMin) * 52 + 6 } });
      await mac.waitForTimeout(300);
      const t = await mac.evaluate(async i => (await import('/js/ui/ctx.js')).store.get('taches', i), id);
      verifier(t.date === mer && t.au === jeu && t.debut === '09:00', `après glisser : ${t.date} → ${t.au} ${t.debut}`);
      verifier(!mac.erreurs.length, mac.erreurs.join(' | '));
    });
    await etape('Mac : glisser un rendez-vous créé vers un autre jour, puis Annuler', async () => {
      // Rendez-vous créé dans la semaine affichée : l'exemple est recalé sur la semaine en cours, alors que
      // Planifier s'ouvre sur le mois suivant en fin de mois (le test échouait selon la date du jour).
      await semaineAvecMoment(mac, '.sem-ev');
      const lundi = await mac.locator('.sem-jour').first().getAttribute('data-date');
      await mac.evaluate(async d => { const { store } = await import('/js/ui/ctx.js'); store.put('taches', { titre: 'Double écoute', cat: 'coaching', oblig: 'coaching', date: d, debut: '09:00', fin: '10:00', statut: 'afaire', collabs: [] }); }, lundi);
      await mac.waitForTimeout(300);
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
      await iphone.evaluate(async () => { const { store, ui } = await import('/js/ui/ctx.js'); store.put('taches', { titre: 'Glisser iPhone', date: ui.jour, debut: '10:00', fin: '11:00', statut: 'afaire', cat: 'admin', collabs: [] }); });
      await iphone.waitForTimeout(300);
      verifier(await iphone.locator('.ev').filter({ hasText: 'Glisser iPhone' }).count() === 1, 'tâche du jour absente de la grille');
      verifier(await iphone.locator('[data-drag-plan]').count() === 0, 'blocs glissables sur iPhone');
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
    // Galaxy Z Fold8 (écran intérieur 1848 × 2448 px, extérieur 1248 × 1972 px) : largeurs CSS estimées, la densité
    // d'affichage de Samsung n'étant pas connue ici. Mode tablette = en-tête des jours de la grille visible.
    const modeEcran = async page => (await page.locator('.week-head').first().isVisible().catch(() => false)) ? 'tablette' : 'telephone';
    await etape('Galaxy Z Fold8 : fermé en mode téléphone, ouvert en mode tablette, plier/déplier sans recharger', async () => {
      const p = await ouvrir(navigateur, { viewport: { width: 416, height: 880 }, isMobile: true, hasTouch: true });
      await aller(p, 'planning');
      verifier(await modeEcran(p) === 'telephone', 'fermé : mode tablette au lieu de téléphone');
      for (const [w, h] of [[704, 933], [821, 1000], [933, 640]]) {
        await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300);
        verifier(await modeEcran(p) === 'tablette', `ouvert ${w}×${h} : mode téléphone au lieu de tablette`);
        verifier(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `ouvert ${w}×${h} : la page déborde en largeur`);
      }
      await p.setViewportSize({ width: 416, height: 880 }); await p.waitForTimeout(300);
      verifier(await modeEcran(p) === 'telephone', 'replié : reste en mode tablette');
      verifier(!p.erreurs.length, p.erreurs.join(' | '));
      await p.context().close();
    });
    await etape('Android (Fold ouvert) : Réglages montre AM Agenda, pas le Raccourci iPhone', async () => {
      const p = await ouvrir(navigateur, { viewport: { width: 760, height: 980 }, isMobile: true, hasTouch: true,
        userAgent: 'Mozilla/5.0 (Linux; Android 16; SM-F966B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36' });
      await aller(p, 'reglages');
      const texte = await p.locator('#agenda-iphone').innerText();
      verifier(/Agenda du téléphone/.test(texte), 'titre Android absent');
      verifier(await p.locator('#agenda-iphone a[href$="AgenceManager-Agenda.apk"]').count() === 1, 'lien de téléchargement d’AM Agenda absent');
      verifier(!/Raccourci « Agenda vers AgenceManager »/.test(texte), 'étapes du Raccourci iPhone affichées sur Android');
      verifier(!p.erreurs.length, p.erreurs.join(' | '));
      await p.context().close();
    });
    await etape('Rendez-vous du téléphone : modifier puis supprimer crée un ordre pour AM Agenda', async () => {
      const p = await ouvrir(navigateur, { viewport: { width: 1400, height: 900 } });
      await p.evaluate(async () => {
        const { importerTelephone, today } = await import('/js/ui/ctx.js'), d = today();
        importerTelephone({ dev: 'abcdef', canal: 7, h: 'x', du: d, au: d, ops: [], fait: [], rdv: [{ id: 'rdv-42', ref: '42', modifiable: true, calendrier: 'Pro', titre: 'Banque', date: d, debut: '10:00', fin: '11:00', journee: false }] });
      });
      await aller(p, 'aujourdhui');
      await p.locator('[data-act="ouvrir-rdv"]').first().click();
      await p.fill('#f-rdv [name=titre]', 'Banque <b>2</b>'); await p.fill('#f-rdv [name=debut]', '14:00'); await p.fill('#f-rdv [name=fin]', '15:30');
      await p.click('[form=f-rdv]');
      const lire = () => p.evaluate(async () => { const { store } = await import('/js/ui/ctx.js'); return { o: store.list('telOrdres').map(k => [k.ref, k.type, k.c.t, k.c.h, k.c.f]), r: store.list('agenda').map(r => [r.titre, r.debut]) }; });
      let v = await lire();
      verifier(JSON.stringify(v) === JSON.stringify({ o: [['42', 'modifier', 'Banque <b>2</b>', '14:00', '15:30']], r: [['Banque <b>2</b>', '14:00']] }), JSON.stringify(v));
      await p.locator('[data-act="ouvrir-rdv"]').first().click();
      await p.click('[data-suppr]'); await p.click('[data-ok]'); await p.waitForTimeout(200);
      v = await lire();
      verifier(v.o.length === 1 && v.o[0][1] === 'supprimer' && !v.r.length, JSON.stringify(v));
      verifier(!p.erreurs.length, p.erreurs.join(' | '));
      await p.context().close();
    });
    await etape('Synchro complète avec le téléphone : changements reçus, tâches renvoyées, issue laissée ouverte', async () => {
      const p = await ouvrir(navigateur, { viewport: { width: 1400, height: 900 } });
      const d = await p.evaluate(async () => (await import('/js/ui/ctx.js')).today());
      const tel = { v: 1, dev: 'abcdef', canal: 2, h: 'h1', du: d, au: d, fait: [], rdv: [{ r: '42', m: 1, c: 'Pro', t: 'Banque', d, h: '10:00', f: '11:00' }], ops: [{ n: 1, t: Date.now(), type: 'creer', k: 'tel-abcdef-1', c: { t: 'Visas du Fold', d, h: '16:00', f: '17:00' } }] };
      const issues = { 1: { number: 1, title: 'Agenda', state: 'open', body: `#AGENDA\n#TEL ${JSON.stringify(tel)}`, created_at: new Date().toISOString() }, 2: { number: 2, title: 'AgenceManager vers téléphone', state: 'closed', body: '#CANAL' } };
      let fichier = null, patchs = 0;
      await p.route('https://api.github.com/**', async r => {
        const u = r.request().url(), m = r.request().method(), n = /issues\/(\d+)$/.exec(u)?.[1];
        const json = (b, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(b) });
        if (m === 'OPTIONS') return json({});
        if (/\/contents\/donnees\.json$/.test(u)) { if (m === 'PUT') { fichier = r.request().postDataJSON().content; return json({ content: { sha: 's' } }); } return fichier ? json({ content: fichier, sha: 's' }) : json({}, 404); }
        if (n) { if (m === 'PATCH') { patchs++; Object.assign(issues[n], r.request().postDataJSON()); } return json(issues[n]); }
        if (/\/issues\?/.test(u)) return json(Object.values(issues).filter(i => i.state === 'open'));
        return json({ private: true });
      });
      const lancer = () => p.evaluate(async () => { const { sync } = await import('/js/ui/ctx.js'); sync.configurer({ owner: 'o', repo: 'r', token: 't' }); await sync.lancer(); while (sync.enCours) await new Promise(r => setTimeout(r, 50)); return sync.message; });
      const msg = await lancer();
      const canal = JSON.parse(issues[2].body.split('\n')[1] ?? 'null');
      verifier(canal?.recu === 1 && canal.vu === 'h1' && canal.ev.some(e => e.k === 'tel-abcdef-1'), `${msg} ${issues[2].body.slice(0, 200)}`);
      verifier(issues[1].state === 'open', 'issue du téléphone fermée');
      verifier(JSON.parse(Buffer.from(fichier, 'base64').toString()).taches['tel-abcdef-1'].titre === 'Visas du Fold', 'tâche absente du dépôt');
      await lancer();
      verifier(patchs === 1, `${patchs} écritures au lieu d’une`);
      await p.evaluate(async () => { const { changerRdv } = await import('/js/ui/ctx.js'); changerRdv('rdv-42', 'modifier', { t: 'Banque 2' }); });
      await lancer();
      verifier(JSON.parse(issues[2].body.split('\n')[1]).cmd[0]?.r === '42', 'ordre non transmis');
      verifier(!p.erreurs.length, p.erreurs.join(' | '));
      await p.context().close();
    });
    await etape('iPhone en paysage (852×393) : reste en mode téléphone', async () => {
      const p = await ouvrir(navigateur, { viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
      await aller(p, 'planning');
      verifier(await modeEcran(p) === 'telephone', 'mode tablette sur 393 px de haut');
      await p.context().close();
    });
    await etape('Stockage plein : la sauvegarde ratée est signalée à l’écran, pas seulement dans la console', async () => {
      const p = await ouvrir(navigateur, { viewport: { width: 1400, height: 900 } });
      // Remplit le stockage local de la page jusqu'au dernier caractère (blocs de plus en plus petits).
      await p.evaluate(() => { let i = 0; for (let n = 1 << 20; n >= 1; n >>= 1) { try { for (;;) localStorage.setItem(`remplissage-${i++}`, 'x'.repeat(n)); } catch { /* plein pour cette taille */ } } });
      await p.evaluate(async () => { const { store } = await import('/js/ui/ctx.js'); store.put('taches', { titre: 'Saisie stockage plein', cat: 'admin', date: '2027-01-12', statut: 'afaire', collabs: [] }); });
      await p.waitForTimeout(500);
      const msg = await p.locator('.toast').last().innerText().catch(() => '');
      verifier(/stockage plein/i.test(msg), `aucun message visible (« ${msg} »)`);
      await p.context().close();
    });
  } finally {
    await navigateur.close();
    serveur.kill();
  }
  console.log(`\n${nb - echecs.length}/${nb} étapes réussies`);
  process.exit(echecs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
