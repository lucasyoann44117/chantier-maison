// Ligne « Version » du Chantier (11/12/2026, Yoann) : chaque appli de la suite affiche son numéro, et un appui long
// dessus bascule entre le mode perso et le mode pro (règle commune : E:\claude\commun\suite\SUITE-PRO.md).
// Le numéro est lu dans sw.js (CACHE « chantier-vNNN », monté à chaque publication) : il ne peut pas être faux.
(function () {
  // Étape 1/2 : le numéro, posé dans une variable CSS (les lignes « Version » redessinées par app.js le reprennent).
  fetch('sw.js')
    .then(reponse => reponse.text())
    .then(texte => {
      const trouve = texte.match(/chantier-v(\d+)/);
      if (trouve) document.documentElement.style.setProperty('--version-appli', `"Version ${trouve[1]}"`);
    })
    .catch(() => { /* hors ligne sans copie de sw.js : la ligne reste « Version » */ });

  // Étape 2/2 : appui long de 800 ms sur « Version » → Suite.basculer() (suite.js). Écouté sur tout le document,
  // car la ligne du Bilan au téléphone est redessinée à chaque affichage. Un glissement ou un relâché annule.
  let minuterie = null, depart = null;
  const annuler = () => { clearTimeout(minuterie); minuterie = null; };
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.version-appli') || !window.Suite) return;
    depart = { x: e.clientX, y: e.clientY };
    minuterie = setTimeout(() => { minuterie = null; window.Suite.basculer(); }, 800);
  });
  document.addEventListener('pointerup', annuler);
  document.addEventListener('pointercancel', annuler);
  document.addEventListener('pointermove', e => {
    if (minuterie && depart && Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > 10) annuler();
  });
  // Pas de menu « copier » du téléphone pendant l'appui long.
  document.addEventListener('contextmenu', e => { if (e.target.closest('.version-appli')) e.preventDefault(); });
})();
