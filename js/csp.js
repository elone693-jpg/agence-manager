// Politique de sécurité du site : seuls les scripts de l'app s'exécutent, et la page ne parle qu'à api.github.com.
// Un texte piégé dans les données ne peut donc ni lancer de code ni charger d'adresse extérieure.
// Posée par script, en tête de page : l'artefact Claude (app Mac) a déjà la sienne et ses propres scripts en ligne.
if (/(^|\.)github\.io$|^localhost$|^127\.0\.0\.1$/.test(location.hostname)) {
  document.head.append(Object.assign(document.createElement('meta'), {
    httpEquiv: 'Content-Security-Policy',
    content: ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
      "img-src 'self' data: blob:", 'media-src blob:', "connect-src 'self' https://api.github.com", "manifest-src 'self'", "worker-src 'self'",
      "base-uri 'none'", "form-action 'none'", "object-src 'none'"].join('; '),
  }));
}
