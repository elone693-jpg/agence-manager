// Parcours dans un vrai navigateur (Chromium), en taille Mac et en taille iPhone, avec les données
// d'exemple. Vérifie que chaque écran s'affiche sans erreur JavaScript et rejoue les régressions
// déjà rencontrées (navigation semaine sur iPhone, vues par défaut).
// Usage : node tests-e2e/parcours.cjs   (lance son propre serveur local)

const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 8700 + Math.floor(Math.random() * 200);
const URL = `http://localhost:${PORT}/`;
const ECRANS = ['aujourdhui', 'planning', 'taches', 'equipe', 'obligations', 'planifier', 'avalider', 'reglages'];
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

(async () => {
  const serveur = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const navigateur = await chromium.launch();
  try {
    // ---------- Mac ----------
    const mac = await ouvrir(navigateur, { viewport: { width: 1400, height: 900 } });
    for (const e of ECRANS) {
      await etape(`Mac : écran ${e} affiché sans erreur`, async () => {
        await aller(mac, e);
        verifier((await mac.locator('#view').innerText()).trim().length > 20, 'écran vide');
        verifier(!mac.erreurs.length, mac.erreurs.join(' | '));
      });
    }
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
    await etape('Mac : Présence en semaine, 5 colonnes', async () => {
      await aller(mac, 'equipe');
      await mac.click('[data-act="plage-presence"][data-v="semaine"]'); await mac.waitForTimeout(200);
      verifier(await mac.locator('.presence thead th').count() === 6, 'il faut 5 jours + la colonne des noms');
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
    await etape('iPhone : aucune erreur JavaScript sur tout le parcours', async () => verifier(!iphone.erreurs.length, iphone.erreurs.join(' | ')));
  } finally {
    await navigateur.close();
    serveur.kill();
  }
  console.log(`\n${nb - echecs.length}/${nb} étapes réussies`);
  process.exit(echecs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
