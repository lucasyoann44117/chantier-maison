// FICHIER GÉNÉRÉ par E:\claude\commun\suite\generer.js le 11/12/2026 : ne pas le modifier ici, changer jetons.json.
// Mode pro de la suite pour les applis web et Blazor. À charger dans <head>, SANS defer : le gabarit est posé avant le
// premier affichage (pas de clignotement). L'appli dit qui elle est : <script src="suite.js" data-appli="planning"></script>.
// Bascule (discrète, la même partout) : appui long sur la ligne « Version » (l'appli appelle Suite.appuiLong(element)),
// ou sur le nom de la suite dans la barre, ou lien ?gabarit=pro / ?gabarit=perso. Choix gardé sur CET appareil
// (localStorage, clé « suite-gabarit », commune aux applis d'une même adresse : elles basculent ensemble).
(function () {
  const CLE = "suite-gabarit";
  const NOM_SUITE = "Y&S";
  const APPUI_LONG_MS = 800;
  const COULEUR_BARRE = { pro: ["#0F6CBD", "#0A2E4A"] };
  const APPLIS = [
    {
      "id": "yso",
      "nom": "YSO",
      "role": "Nutrition et sport",
      "monogramme": "Ys",
      "couleur": "#C239B3",
      "adresse": "https://lucasyoann44117.github.io/nutrition-sport/",
      "android": null
    },
    {
      "id": "planning",
      "nom": "Planning",
      "role": "Gardes, congés, agenda",
      "monogramme": "Pl",
      "couleur": "#107C10",
      "adresse": null,
      "android": null
    },
    {
      "id": "vehicules",
      "nom": "Véhicules",
      "role": "Entretien, contrôles",
      "monogramme": "Ve",
      "couleur": "#0099BC",
      "adresse": null,
      "android": null
    },
    {
      "id": "chantier",
      "nom": "Chantier",
      "role": "Travaux de la maison",
      "monogramme": "Ch",
      "couleur": "#CA5010",
      "adresse": "https://lucasyoann44117.github.io/chantier-maison/",
      "android": null
    },
    {
      "id": "maison-3d",
      "nom": "Maison 3D",
      "role": "Maquette et visite",
      "monogramme": "M3",
      "couleur": "#8764B8",
      "adresse": null,
      "android": null
    },
    {
      "id": "rove-gpx",
      "nom": "ROVE",
      "role": "Parcours vélo",
      "monogramme": "Ro",
      "couleur": "#038387",
      "adresse": null,
      "android": "fr.rovegpx"
    },
    {
      "id": "bikefit",
      "nom": "BikeFit",
      "role": "Position sur le vélo",
      "monogramme": "Bf",
      "couleur": "#E3008C",
      "adresse": null,
      "android": null
    },
    {
      "id": "neurylo",
      "nom": "Neurylo",
      "role": "Apprendre",
      "monogramme": "Ne",
      "couleur": "#4F6BED",
      "adresse": null,
      "android": null
    },
    {
      "id": "capture-3d",
      "nom": "Capture 3D",
      "role": "Scan 3D",
      "monogramme": "C3",
      "couleur": "#8E562E",
      "adresse": null,
      "android": null
    }
  ];
  const script = document.currentScript;
  const appli = script && script.dataset.appli;

  function lire() { try { return localStorage.getItem(CLE) === "pro" ? "pro" : "perso"; } catch (e) { return "perso"; } }

  // Pose le gabarit sur <html> et accorde la barre d'état du téléphone (en perso, la couleur d'origine de l'appli revient).
  function appliquer(gabarit) {
    const racine = document.documentElement;
    if (gabarit === "pro") racine.dataset.gabarit = "pro"; else delete racine.dataset.gabarit;
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      if (meta.dataset.origine === undefined) meta.dataset.origine = meta.content;
      meta.content = gabarit === "pro" ? COULEUR_BARRE.pro[/dark/.test(meta.media) ? 1 : 0] : meta.dataset.origine;
    });
    document.dispatchEvent(new CustomEvent("suite-gabarit", { detail: gabarit }));
  }

  function message(texte) {
    let bulle = document.querySelector(".suite-message");
    if (!bulle) { bulle = document.createElement("div"); bulle.className = "suite-message"; bulle.setAttribute("role", "status"); document.body.appendChild(bulle); }
    bulle.textContent = texte; bulle.classList.add("visible");
    clearTimeout(bulle.minuteur); bulle.minuteur = setTimeout(() => bulle.classList.remove("visible"), 1800);
  }

  function basculer() {
    const nouveau = lire() === "pro" ? "perso" : "pro";
    try { localStorage.setItem(CLE, nouveau); } catch (e) { /* stockage indisponible : le choix ne durera pas */ }
    appliquer(nouveau);
    if (navigator.vibrate) navigator.vibrate(20);
    message(nouveau === "pro" ? "Mode pro" : "Mode perso");
  }

  // Appui long (souris ou doigt) sur un élément : bascule. Un appui court garde son effet normal.
  function appuiLong(element) {
    if (!element || element.dataset.suiteAppuiLong) return;
    element.dataset.suiteAppuiLong = "1";
    let minuteur = null;
    const annuler = () => { clearTimeout(minuteur); minuteur = null; };
    element.addEventListener("pointerdown", () => { annuler(); minuteur = setTimeout(() => { minuteur = null; basculer(); }, APPUI_LONG_MS); });
    ["pointerup", "pointerleave", "pointercancel", "pointermove"].forEach((evenement) => element.addEventListener(evenement, (e) => {
      if (e.type !== "pointermove" || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) annuler();
    }));
    element.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // Lien vers une autre appli : son adresse web, sinon (téléphone Android) l'appli installée.
  function lien(a) {
    if (a.adresse) return a.adresse;
    if (a.android && /Android/i.test(navigator.userAgent)) return "intent://#Intent;package=" + a.android + ";end";
    return null;
  }

  // Barre de suite + lanceur, ajoutés en haut de <body> (invisibles en perso : seul le CSS du mode pro les montre).
  function construireBarre() {
    if (document.querySelector(".suite-barre")) return;
    const moi = APPLIS.find((a) => a.id === appli);
    const barre = document.createElement("header");
    barre.className = "suite-barre";
    barre.innerHTML = '<button class="suite-gaufre" type="button" aria-label="Toutes les applis" title="Toutes les applis">' +
      '<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
      [2, 8, 14].map((y) => [2, 8, 14].map((x) => '<rect x="' + x + '" y="' + y + '" width="4" height="4" rx="1"/>').join("")).join("") +
      "</svg></button>" +
      '<div class="suite-nom"><span class="suite-marque"></span>' + (moi ? '<span class="suite-separateur">|</span><span class="suite-appli"></span>' : "") + "</div>";
    barre.querySelector(".suite-marque").textContent = NOM_SUITE;
    if (moi) barre.querySelector(".suite-appli").textContent = moi.nom;
    const lanceur = document.createElement("div");
    lanceur.className = "suite-lanceur";
    lanceur.innerHTML = '<div class="suite-voile"></div><nav class="suite-panneau" aria-label="Applis de la suite"><h2></h2></nav>';
    lanceur.querySelector("h2").textContent = "Applis " + NOM_SUITE;
    const panneau = lanceur.querySelector(".suite-panneau");
    APPLIS.forEach((a) => {
      const adresse = lien(a);
      const tuile = document.createElement(adresse && a.id !== appli ? "a" : "div");
      tuile.className = "suite-tuile" + (!adresse && a.id !== appli ? " inactive" : "");
      if (a.id === appli) tuile.setAttribute("aria-current", "page");
      if (tuile.tagName === "A") tuile.href = adresse;
      tuile.innerHTML = '<span class="suite-monogramme"></span><span><div class="suite-titre"></div><div class="suite-role"></div></span>';
      tuile.querySelector(".suite-monogramme").textContent = a.monogramme;
      tuile.querySelector(".suite-monogramme").style.background = a.couleur;
      tuile.querySelector(".suite-titre").textContent = a.nom;
      tuile.querySelector(".suite-role").textContent = a.role;
      panneau.appendChild(tuile);
    });
    const ouvrir = (oui) => lanceur.classList.toggle("ouvert", oui);
    barre.querySelector(".suite-gaufre").addEventListener("click", () => ouvrir(true));
    lanceur.querySelector(".suite-voile").addEventListener("click", () => ouvrir(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") ouvrir(false); });
    appuiLong(barre.querySelector(".suite-nom"));
    document.body.prepend(barre);
    document.body.appendChild(lanceur);
  }

  const demande = new URLSearchParams(location.search).get("gabarit");
  if (demande === "pro" || demande === "perso") { try { localStorage.setItem(CLE, demande); } catch (e) { /* rien */ } }
  appliquer(lire());
  document.addEventListener("DOMContentLoaded", () => { appliquer(lire()); construireBarre(); });
  // Une autre appli de la même adresse a basculé (autre onglet) : on suit.
  window.addEventListener("storage", (e) => { if (e.key === CLE) appliquer(lire()); });

  window.Suite = { appuiLong, basculer, gabarit: lire, applis: APPLIS, nom: NOM_SUITE };
})();
