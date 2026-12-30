// Scène 3D des objectifs du mois (Three.js, copie locale vérifiée, chargé à la demande), reprise de l'objet Stage de la charte.
// Un seul moteur WebGL, déplacé d'un emplacement à l'autre et jamais recréé par un rendu ; ≤ 30 i/s ;
// arrêt quand l'onglet est caché ou la scène hors écran. Sans Three.js ou WebGL (hors ligne, vieil appareil),
// la version à plat de l'emplacement reste affichée.

// Jamais depuis un CDN : un script tiers modifié lirait la clé de synchro (et, dans l'app Mac, aurait l'accès au Mac).
const THREE_URL = new URL('../vendor/three.module.min.js', import.meta.url).href;
const FONT = '"Nunito Sans",system-ui,sans-serif';

export const Stage = (() => {
  const box = document.createElement('div');
  box.className = 'stage'; box.hidden = true; box.setAttribute('aria-hidden', 'true');
  let T = null, ok = null, chargement = null, R = null, scene, cam, crees = 0, enMarche = false, raf = 0, dernier = 0, visible = true, slot = null;
  let introT0 = 0, introFin = 0, obj = null, cle = '';
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ready() {
    if (ok !== null) return Promise.resolve(ok);
    if (!chargement) chargement = import(THREE_URL).then(m => { T = m; try { init(); ok = true; } catch { ok = false; } return ok; }).catch(() => { ok = false; return false; });
    return chargement;
  }
  function init() {
    R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); crees++;
    R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    box.appendChild(R.domElement);
    scene = new T.Scene(); cam = new T.PerspectiveCamera(35, 1.6, 0.1, 100);
    scene.add(new T.HemisphereLight(0xffffff, 0x0b6f79, 1.25));
    const sun = new T.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 7, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); scene.add(sun);
    const sol = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ opacity: 0.18 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
    new ResizeObserver(taille).observe(box);
    new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); visible ? start() : stop(); }).observe(box);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  }
  function taille() {
    if (!R) return;
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    if (!enMarche) image(performance.now());
  }
  function tex(dessin, w = 256, h = 256) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; dessin(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  // ---------- Anneau (réalisé global) + colonnes par catégorie (fantôme = objectif, plein = réalisé) ----------
  function construire() {
    const g = new T.Group();
    const fond = new T.Mesh(new T.TorusGeometry(1.25, 0.2, 20, 128), new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, roughness: 0.6 }));
    const plein = new T.Mesh(new T.TorusGeometry(1.25, 0.22, 24, 128, 0.001), new T.MeshStandardMaterial({ color: 0x009cac, roughness: 0.3, metalness: 0.15, emissive: 0x004a52, emissiveIntensity: 0.35 }));
    const repere = new T.Mesh(new T.BoxGeometry(0.09, 0.62, 0.09), new T.MeshStandardMaterial({ color: 0xeaf6f7 }));
    const centre = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const anneau = new T.Group(); plein.rotation.z = Math.PI / 2; plein.scale.x = -1; anneau.add(fond, plein, repere, centre); g.add(anneau);
    const colsG = new T.Group(); g.add(colsG);
    scene.add(g);
    return { g, anneau, plein, repere, centre, colsG, cols: [], cible: 0, arc: -1, aDate: 0, sig: '' };
  }
  const texAnneau = (pct, fait, total) => tex((x, w, h) => {
    x.clearRect(0, 0, w, h); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `800 150px ${FONT}`; x.fillText(`${pct} %`, w / 2, h * 0.43);
    x.font = `700 42px ${FONT}`; x.globalAlpha = 0.85; x.fillText(`${fait} / ${total} réalisés`, w / 2, h * 0.7, w - 40);
  }, 512, 512);
  const texCol = (l, val, objectif) => tex((x, w, h) => {
    x.clearRect(0, 0, w, h); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `800 96px ${FONT}`; x.fillText(`${val} / ${objectif}`, w / 2, h * 0.34);
    x.font = `700 50px ${FONT}`; x.globalAlpha = 0.88; x.fillText(l, w / 2, h * 0.8, w - 8);
  }, 512, 256);

  function objectifs(sc, key) {
    if (!ok) return;
    if (!obj) obj = construire();
    const sig = JSON.stringify(sc);
    if (sig !== obj.sig) {
      obj.sig = sig;
      const ancienne = obj.centre.material.map; obj.centre.material.map = texAnneau(sc.pct, sc.fait, sc.total); obj.centre.material.needsUpdate = true; ancienne?.dispose();
      obj.cible = Math.min(1, sc.pct / 100); obj.repere.visible = sc.aDate !== null; obj.aDate = sc.aDate ?? 0;
      for (const c of obj.cols) { obj.colsG.remove(c.g); c.g.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); }); }
      obj.cols = sc.cols.map(c => {
        const g = new T.Group(), col = new T.Color(c.c), haut = Math.max(1, c.val, c.obj);
        const fantome = new T.Mesh(new T.BoxGeometry(0.62, 1, 0.62), new T.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.22, roughness: 0.5, depthWrite: false }));
        const solide = new T.Mesh(new T.BoxGeometry(0.56, 1, 0.56), new T.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.1 })); solide.castShadow = true;
        const lab = new T.Mesh(new T.PlaneGeometry(1.5, 0.75), new T.MeshBasicMaterial({ map: texCol(c.l, c.val, c.obj), transparent: true, depthWrite: false, depthTest: false })); lab.renderOrder = 5;
        g.add(fantome, solide, lab); obj.colsG.add(g);
        return { g, fantome, solide, lab, hv: c.obj, hs: c.val, k: 2.2 / haut };
      });
    }
    if (key !== cle) { cle = key; introT0 = performance.now(); introFin = introT0 + 1600; }
    start();
  }
  function maj(now) {
    const k = still() ? 1 : Math.min(1, (now - introT0) / 1300), e = still() ? 1 : 1 - Math.pow(1 - k, 3), asp = cam.aspect || 1.6, large = asp >= 1.15;
    const arc = obj.cible * e;
    if (Math.abs(arc - obj.arc) > 0.002) { obj.arc = arc; obj.plein.geometry.dispose(); obj.plein.geometry = new T.TorusGeometry(1.25, 0.22, 24, 128, Math.max(0.001, arc * Math.PI * 2)); }
    const ta = Math.PI / 2 - obj.aDate * Math.PI * 2; obj.repere.position.set(Math.cos(ta) * 1.25, Math.sin(ta) * 1.25, 0); obj.repere.rotation.z = ta - Math.PI / 2;
    const n = obj.cols.length, ecart = 1.05, w = (n - 1) * ecart;
    // Anneau (diamètre 2,94) et colonnes centrés ensemble selon leur largeur réelle.
    const total = 2.94 + 0.6 + w + 0.8, gauche = -total / 2;
    obj.anneau.position.set(large ? gauche + 1.47 : 0, large ? 1.45 : 3.35, 0); obj.anneau.rotation.y = still() ? 0 : Math.sin(now / 3000) * 0.18;
    obj.colsG.position.set(large ? gauche + 2.94 + 0.6 + (w + 0.8) / 2 : 0, large ? 0 : -0.1, 0);
    obj.cols.forEach((c, i) => {
      const d = still() ? 1 : Math.min(1, Math.max(0, (now - introT0 - 150 * i) / 900)), ee = 1 - Math.pow(1 - d, 3);
      c.g.position.x = -w / 2 + i * ecart;
      const hv = Math.max(0.001, c.hv * c.k), hs = Math.max(0.001, c.hs * c.k * ee);
      c.fantome.scale.y = hv; c.fantome.position.y = hv / 2; c.solide.scale.y = hs; c.solide.position.y = hs / 2;
      c.lab.position.set(0, -0.55, 0.4); c.lab.scale.setScalar(0.8);
    });
    const tn = 2 * Math.tan(T.MathUtils.degToRad(17.5)), dist = large ? Math.max(4.4 / tn, (total + 1.4) / (tn * asp)) : Math.max(6.4 / tn, 7.2 / (tn * asp)), balance = still() ? 0 : Math.sin(now / 5000) * 0.12;
    cam.position.set(Math.sin(balance) * dist, (large ? 1.3 : 1.4) + dist * 0.06, Math.cos(balance) * dist); cam.lookAt(0, large ? 1 : 1.75, 0);
  }
  function image(now) { if (!R || !slot || !obj) return; maj(now); R.render(scene, cam); }
  function boucle() {
    raf = 0;
    if (!enMarche) return;
    const now = performance.now(), intro = now < introFin;
    if (intro || now - dernier >= 33) { dernier = now; image(now); }
    if (still() && !intro) { enMarche = false; return; }
    raf = requestAnimationFrame(boucle);
  }
  function start() {
    if (!R || !slot || document.hidden || !visible) return;
    if (still()) { image(performance.now() + 5000); return; }
    if (!enMarche) { enMarche = true; raf = requestAnimationFrame(boucle); }
  }
  function stop() { enMarche = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  // Pose le moteur dans un emplacement (ou le range et l'arrête avec null).
  function mount(s) {
    if (s === slot && (!s || s.contains(box))) return;
    slot = s;
    if (s) { s.appendChild(box); box.hidden = false; s.classList.add('has3d'); taille(); start(); }
    else { stop(); box.hidden = true; box.remove(); }
  }
  return { ready, mount, objectifs, start, stop, stats: () => ({ moteurs: crees, enMarche, ok, pose: !!slot }) };
})();
