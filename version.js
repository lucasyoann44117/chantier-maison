// Ligne « Version » du Chantier (11/12/2026, Yoann) : chaque appli de la suite affiche son numéro, et un appui long
// dessus bascule entre le mode perso et le mode pro (règle commune : E:\claude\commun\suite\SUITE-PRO.md).
// Le numéro est lu dans sw.js (CACHE « chantier-vNNN », monté à chaque publication) : il ne peut pas être faux.
// 12/12/2026 Yoann : règle de la charte, la version ne s'affiche plus à l'écran, seulement dans « À propos » (menu ⋮⋮⋮).
// Les lignes « Version » sont masquées (styles.css) ; on pose le numéro dans un élément invisible marqué
// data-suite-version, où suite.js le lit pour « À propos » (comme un champ invisible en WinDev).
(function () {
  // Étape 1/2 : le numéro, posé dans une variable CSS et dans l'élément invisible lu par « À propos ».
  fetch('sw.js')
    .then(reponse => reponse.text())                                   // le texte de sw.js
    .then(texte => {
      const trouve = texte.match(/chantier-v(\d+)/);                   // « chantier-v191 » → 191
      if (!trouve) return;                                             // pas de numéro : on ne pose rien
      document.documentElement.style.setProperty('--version-appli', `"Version ${trouve[1]}"`);   // anciennes lignes (masquées)
      const pourAPropos = document.createElement('span');              // l'élément invisible
      pourAPropos.hidden = true;                                       // jamais affiché
      pourAPropos.setAttribute('data-suite-version', '');              // repère lu par suite.js
      pourAPropos.textContent = `Version ${trouve[1]}`;                // le texte repris dans « À propos »
      document.body.appendChild(pourAPropos);                          // ajouté à la fin de la page
    })
    .catch(() => { /* hors ligne sans copie de sw.js : « À propos » dit seulement « Version » */ });

  // Étape 2/2 : appui long de 800 ms sur « Version » → Suite.basculer() (suite.js). Gardé en secours : les lignes étant
  // masquées depuis le 12/12/2026, on bascule maintenant par le rond « Y&S ». Un glissement ou un relâché annule.
  let minuterie = null, depart = null;                                 // minuterie de l'appui long, point de départ du doigt
  const annuler = () => { clearTimeout(minuterie); minuterie = null; };   // arrête l'appui long en cours
  document.addEventListener('pointerdown', evenement => {
    if (!evenement.target.closest('.version-appli') || !window.Suite) return;   // pas sur une ligne « Version » : rien
    depart = { x: evenement.clientX, y: evenement.clientY };           // où le doigt s'est posé
    minuterie = setTimeout(() => { minuterie = null; window.Suite.basculer(); }, 800);   // 0,8 s tenu = bascule
  });
  document.addEventListener('pointerup', annuler);                     // doigt levé trop tôt
  document.addEventListener('pointercancel', annuler);                 // geste interrompu par le téléphone
  document.addEventListener('pointermove', evenement => {
    if (minuterie && depart && Math.hypot(evenement.clientX - depart.x, evenement.clientY - depart.y) > 10) annuler();   // le doigt a glissé
  });
  // Pas de menu « copier » du téléphone pendant l'appui long.
  document.addEventListener('contextmenu', evenement => { if (evenement.target.closest('.version-appli')) evenement.preventDefault(); });
})();
