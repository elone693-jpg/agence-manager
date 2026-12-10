// Animations de la charte (docs/charte-design.md), toutes coupées sous « mouvement réduit ».

export const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Fondu court du conteneur, seulement au changement de vue (pas à chaque rafraîchissement de données).
let derniereVue = null;
export function animerVue(el, vue) {
  if (vue === derniereVue) return;
  derniereVue = vue;
  if (calme()) return;
  el.classList.remove('anim'); void el.offsetWidth; el.classList.add('anim');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('anim'), 900);
}

// Chiffre qui défile de l'ancienne à la nouvelle valeur (400 ms, ease-out cubique).
// performance.now() et fin forcée par setTimeout : le temps de requestAnimationFrame peut ne pas avancer.
export function countUp(el, from, to) {
  if (calme() || from === to || !Number.isFinite(from)) { el.textContent = to; return; }
  const t0 = performance.now(); let fini = false;
  const fin = () => { fini = true; el.textContent = to; };
  const pas = () => {
    if (fini) return;
    const k = Math.min(1, (performance.now() - t0) / 400);
    if (k >= 1 || !el.isConnected) return fin();
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas); setTimeout(fin, 460);
}

// Relance countUp sur les chiffres [data-cu] dont la valeur a changé depuis le rendu précédent (même vue).
const precedents = new Map();
let cleVue = null;
export function chiffres(racine, vue) {
  const memeVue = vue === cleVue;
  cleVue = vue;
  const vus = new Set();
  for (const el of racine.querySelectorAll('[data-cu]')) {
    const k = el.dataset.cu, to = Number(el.textContent);
    vus.add(k);
    const from = precedents.get(k);
    precedents.set(k, to);
    if (memeVue && from !== undefined && from !== to && Number.isFinite(to)) { el.textContent = from; countUp(el, from, to); }
  }
  for (const k of precedents.keys()) if (!vus.has(k)) precedents.delete(k);
}

// Célébration : bandeau rouge 4 s + confettis 1,6 s (~120 particules turquoise, rouge, blanc).
export function celebrer(messages) {
  const c = document.getElementById('cheer');
  if (!c || !messages.length) return;
  c.replaceChildren(...messages.slice(0, 3).map(m => Object.assign(document.createElement('div'), { textContent: m })));
  c.hidden = false; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
  clearTimeout(c._t); c._t = setTimeout(() => { c.classList.remove('show'); c.hidden = true; }, 4000);
  if (!calme()) confettis();
}

function confettis() {
  const cv = document.getElementById('confetti'), x = cv?.getContext('2d');
  if (!x) return;
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; cv.hidden = false; x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cols = ['#009CAC', '#ED1C24', '#FFFFFF', '#6FD3DC', '#00808C'], P = [];
  for (let i = 0; i < 120; i++) P.push({ x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.32, vx: (Math.random() - 0.5) * 15, vy: -Math.random() * 13 - 5,
    r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.4, w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[i % cols.length] });
  const t0 = performance.now(); let dernier = t0, fini = false;
  const fin = () => { if (fini) return; fini = true; x.clearRect(0, 0, W, H); cv.hidden = true; };
  const pas = () => {
    if (fini) return;
    const n = performance.now(), k = (n - t0) / 1600, dt = Math.min(3, (n - dernier) / 16.7); dernier = n;
    if (k >= 1) return fin();
    x.clearRect(0, 0, W, H); x.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    for (const p of P) {
      p.vy += 0.35 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore();
    }
    requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas); setTimeout(fin, 1800);
}
