# Charte de design « Suivi des affaires » — à appliquer à l'identique

Source de vérité : `suivi-affaires.html` dans ce même dossier (bloc `<style>` et scripts `Stage`, `countUp`, `celebrate`). En cas de doute, copier depuis ce fichier plutôt que réinventer.

## Règles de marque
- Couleurs MAAF seulement. **Pas** de logo dauphin, pas de « MAAF » dans le titre de l'app, l'app ne se présente jamais comme un outil officiel MAAF.
- Rouge MAAF `#ED1C24` réservé : 1er du podium, célébrations, alertes graves. Jamais pour un focus clavier ni un état normal.

## Jetons (copier tels quels)
```css
:root{color-scheme:light dark;--f:"Nunito Sans",system-ui,-apple-system,sans-serif;--acc:#00808C;--brand:#009CAC;--red:#ED1C24;--band:#00808C;
  --shadow:0 1px 2px rgb(6 50 58/.06),0 6px 18px rgb(6 50 58/.06);
  /* Safari < 17.5 : valeurs claires simples d'abord */
  --bg:#F2F7F8;--p:#FFFFFF;--p2:#E6F2F4;--ln:#D3E5E8;--ink:#12262C;--mut:#4A6169;--acct:#00606B;--late:#B3141A;--zero:#7C949A}
@supports (color:light-dark(red,red)){:root{
  --bg:light-dark(#F2F7F8,#06323A);--p:light-dark(#FFFFFF,#0B414B);--p2:light-dark(#E6F2F4,#0F4F5A);--ln:light-dark(#D3E5E8,#1D5F6A);
  --ink:light-dark(#12262C,#EAF6F7);--mut:light-dark(#4A6169,#A9C9CE);--acct:light-dark(#00606B,#6FD3DC);
  --late:light-dark(#B3141A,#FF9A9D);--zero:light-dark(#7C949A,#6E9AA2)}}
```
- `--brand #009CAC` (turquoise logo) : graphiques, points, barres, 3D. **Jamais** sous du texte blanc (contraste 3,3:1).
- `--acc #00808C` : aplats avec texte blanc (bandeau, bouton principal, tuile principale) — 4,7:1.
- `--acct` : texte turquoise sur fond clair/sombre, chiffres « meilleur », liens.
- `--late` : retards/écarts négatifs. `--zero` : valeurs nulles.
- Couleurs des indicateurs/séries : `#009CAC, #2B5C8A, #4DAF7C, #F29A38, #8C6BB1, #5F7781`.
- Mode sombre : turquoise nuit (`#06323A` fond, `#0B414B` cartes) via `light-dark()`.
- Tailwind : exposer ces jetons comme couleurs (`bg`, `panel`, `panel2`, `line`, `ink`, `muted`, `accent`, `brand`, `accent-text`, `late`, `zero`, `maaf-red`) pointant sur les variables CSS, et remplacer les anciennes couleurs. shadcn : remapper `--primary`, `--background`, `--card`, `--border`, `--ring`, etc. sur ces valeurs (shadcn attend des triplets HSL : convertir).

## Typographie
- Nunito Sans (Google Fonts `opsz,wght@6..12,400;6..12,600;6..12,800`, `display=swap`), repli `system-ui`. Si l'app doit marcher hors ligne ou sans Internet, auto-héberger la police (woff2) au lieu du CDN.
- h1 `800 clamp(28px,4.6vw,44px)/1.05`, h2 `800 20px/1.2`, titres de carte `800 19px`, corps `16px/1.5`, libellés `13–14px 600 var(--mut)`, chiffres `font-variant-numeric:tabular-nums`.

## Structure et composants
- **Bandeau** `.band` plein `--band` (#00808C), texte blanc : titre h1, ligne d'état (pastille blanche + texte 14px), boutons d'en-tête blancs (`background:#fff;color:#00606B`) ou fantômes (bord blanc 60 %).
- **Onglets en pastilles** dans le bandeau : `min-height:44px;padding:0 16px;border-radius:999px;font-weight:800`, actif = fond blanc, texte `#00606B` ; survol `rgb(255 255 255/.16)`.
- Conteneur `max-width:1240px;padding-inline:max(4vw,16px)`.
- **Cartes / blocs** : fond `--p`, bord `1px var(--ln)`, `border-radius:18px` (tuiles 16px), `box-shadow:var(--shadow)`, padding 14–18px.
- **Tuiles chiffres (KPI)** : libellé 13px avec pastille de couleur carrée 10px (radius 3), chiffre `800 clamp(26px,3.2vw,38px)`, sous-ligne objectif/écart (`up` = `--acct`, `down` = `--late`). Tuile principale pleine `--acc`, texte blanc.
- **Boutons** : `min-height:44px;padding:0 18px;border-radius:12px;font:800 15px`, principal `--acc`/blanc, secondaire « ghost » fond `--p` texte `--acct` bord `--ln`. `:active{transform:scale(.97)}`.
- **Champs** : `min-height:44px;border-radius:12px;border:1px solid var(--ln);background:var(--p)`, police 16px (évite le zoom iOS).
- **Focus clavier** : `outline:3px solid var(--acct);outline-offset:2px` ; blanc sur le bandeau et sur fond nuit.
- **Barres de progression** : piste 16px `--p2` radius 8, remplissage couleur de série, repère « à date » trait 3px `--ink`.
- **Tableaux** : chiffres alignés à droite, 1re colonne collante, en-têtes 13px `--mut`, pied en 800.
- Cibles tactiles ≥ 44px. Une colonne sous 600px. Aucun débordement horizontal à 375px.

## Animations (toutes coupées sous `prefers-reduced-motion: reduce`)
- Changement de vue : fondu court sur le conteneur, **seulement** au changement de vue (pas à chaque rafraîchissement de données).
- Chiffres qui défilent (countUp 400 ms, ease-out cubique) quand une valeur change dans la même vue. Utiliser `performance.now()` + fin forcée par `setTimeout`, jamais le seul timestamp de `requestAnimationFrame` (il peut ne pas avancer et laisser l'animation tourner sans fin).
- Barres qui se remplissent à l'apparition (`@keyframes grow`), blocs de podium qui montent (`rise`).
- Inclinaison légère au survol des cartes **uniquement** sous `@media(hover:hover)`.

## 3D et célébrations — seulement là où l'app a un classement, un score ou un objectif chiffré
- Three.js 0.170.0 chargé à la demande (`import()` dynamique), **un seul** `WebGLRenderer` réutilisé (déplacé d'emplacement en emplacement, jamais recréé à chaque rendu), ≤ 30 i/s, arrêt quand l'onglet est caché ou la scène hors écran (IntersectionObserver), version à plat si Three.js/WebGL indisponible. Voir l'objet `Stage` de `suivi-affaires.html`. Pour une app qui doit marcher sans Internet, embarquer Three.js en dépendance npm plutôt que le CDN.
- Matériaux : turquoise `#009CAC`, turquoise clair `#7FC9D1`, liseré rouge `#ED1C24` pour le 1er, ombres douces.
- Célébration (confettis 2D 1,6 s ~120 particules turquoise/rouge/blanc + bandeau rouge 4 s, texte blanc 19px 800) **seulement** quand une saisie fait franchir un objectif : jamais au chargement, au réveil ou au retour de connexion, jamais sur un changement de réglage.

## Pièges déjà rencontrés
- Un `focusout` qui relance le rendu sur un bouton retiré par ce même rendu → boucle infinie. Ne redessiner sur `focusout` que pour les champs de saisie.
- Contraste : vérifier ≥ 4,5:1 pour le petit texte (`--mut`, libellés) dans les deux thèmes.

## Vérification exigée avant de dire « c'est prêt »
Vrais clics dans le navigateur (pas seulement des tests unitaires) : parcours principal de saisie, iPhone 375px sans débordement, tablette 768px, thème clair et sombre, captures d'écran ; tests existants du projet au vert.
