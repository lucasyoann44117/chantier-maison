// FICHIER GÉNÉRÉ par E:\claude\commun\suite\generer.js le 12/12/2026 : ne pas le modifier ici, changer jetons.json.
// Suite Y&S (Édition Entreprise) pour les applis web et Blazor. À charger dans <head>, SANS defer : le gabarit est posé
// avant le premier affichage (pas de clignotement). L'appli dit qui elle est : <script src="suite.js" data-appli="planning"></script>.
// Bascule, le même geste partout :
//   - en perso : toucher le rond « Y&S » de l'appli (<button data-suite-interrupteur>), ou appui long sur la ligne « Version » ;
//   - en Édition Entreprise : toucher l'emblème Y&S à droite de la barre de suite ;
//   - lien direct : ?gabarit=pro ou ?gabarit=perso.
// Choix gardé sur CET appareil (localStorage, clé « suite-gabarit », commune aux applis d'une même adresse : elles basculent ensemble).
(function () {
  const CLE = "suite-gabarit";
  const NOM_SUITE = "Y&S";
  const SOUS_TITRE = "ERP maison Yoann & Sophie";
  const MESSAGE_PRO = "Édition Entreprise";
  const MESSAGE_PERSO = "Édition personnelle";
  const APPUI_LONG_MS = 800;
  const BASCULE_MS = 240;
  const COULEUR_BARRE = { pro: ["#0E3470", "#0A2552"] };
  const APPLIS = [
    {
      "id": "yso",
      "nom": "YSO",
      "role": "Nutrition et sport",
      "monogramme": "Ys",
      "couleur": "#C239B3",
      "adresse": "https://lucasyoann44117.github.io/nutrition-sport/",
      "android": "fr.yoannsophie.nutrition",
      "icone": "<path d='M3 27h8l3.5-10 5 19 4.5-15 3 6h5' fill='none' stroke='#fff' stroke-width='2.8' stroke-linecap='round' stroke-linejoin='round'/><path d='M33 41c1.5-9 4.5-19 10-27' fill='none' stroke='#fff' stroke-width='2.2' stroke-linecap='round'/><path d='M36.5 25c-5.5-.5-9-4.5-8.5-10.5 5.5.5 9 4.5 8.5 10.5z' fill='#CFE6FF'/><path d='M40 17c-.5-5.5 2.5-9.5 7-11 .5 5.5-2.5 9.5-7 11z' fill='#fff'/><path d='M35.5 33c3-4.5 7.5-6 11.5-4.5-2.5 4.5-7 6.5-11.5 4.5z' fill='#fff'/>",
      "technique": [
        [
          "Langage",
          "C# · .NET 10"
        ],
        [
          "Interface",
          "Blazor : WebAssembly pour l'iPhone, .NET MAUI pour l'appli Android"
        ],
        [
          "Type d'appli",
          "Site web installable (PWA) et APK Android, mêmes écrans"
        ],
        [
          "Base de données",
          "Supabase (PostgreSQL), fusion ligne par ligne, historique 30 jours"
        ],
        [
          "IA",
          "Locale et gratuite (ONNX Runtime dans l'APK)"
        ],
        [
          "Tests",
          "xUnit, passés avant chaque publication"
        ],
        [
          "Hébergement",
          "GitHub Pages ; code dans un dépôt privé"
        ]
      ]
    },
    {
      "id": "vehicules",
      "nom": "Véhicules",
      "role": "Entretien, contrôles",
      "monogramme": "Ve",
      "couleur": "#0099BC",
      "adresse": "https://lucasyoann44117.github.io/gestion-vehicules/",
      "android": null,
      "icone": "<path d='M9 8a26 26 0 0 1 30 0' fill='none' stroke='#8DBAF6' stroke-width='2' stroke-linecap='round'/><path d='M2 19h6M1 24h7M3 29h5' stroke='#CFE6FF' stroke-width='2.2' stroke-linecap='round'/><path d='M10 31V17.5a3 3 0 0 1 3-3h17.5l6.5 7h3.5a2.5 2.5 0 0 1 2.5 2.5v7a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2z' fill='#fff'/><path d='M31 16.8l4.6 5.2H30.5v-5.2z' fill='#8DBAF6'/><path d='M13 18h14v4H13z' fill='#CFE6FF'/><circle cx='17' cy='33' r='4.2' fill='#12408E' stroke='#fff' stroke-width='2.2'/><circle cx='35' cy='33' r='4.2' fill='#12408E' stroke='#fff' stroke-width='2.2'/><path d='M5 42c7-3 13 1.5 20-1s13-2.5 18 0' fill='none' stroke='#8DBAF6' stroke-width='2' stroke-linecap='round'/>",
      "technique": [
        [
          "Langage",
          "C# 14 · .NET 10"
        ],
        [
          "Interface",
          "Blazor WebAssembly (le C# tourne dans le navigateur)"
        ],
        [
          "Type d'appli",
          "Site web installable (PWA), marche hors ligne"
        ],
        [
          "Base de données",
          "Supabase (PostgreSQL) en ligne, copie de travail dans le navigateur"
        ],
        [
          "Tests",
          "xUnit, passés avant chaque publication"
        ],
        [
          "Hébergement",
          "GitHub Pages ; code dans un dépôt privé"
        ]
      ]
    },
    {
      "id": "chantier",
      "nom": "Chantier",
      "role": "Travaux de la maison",
      "monogramme": "Ch",
      "couleur": "#CA5010",
      "adresse": "https://lucasyoann44117.github.io/chantier-maison/",
      "android": null,
      "icone": "<path d='M4 37l19 9 21-10-19-8z' fill='#8DBAF6' opacity='.55'/><path d='M7 22l9-11 7 13v18L7 34z' fill='#fff'/><path d='M23 24l17-8v18l-17 8z' fill='#CFE6FF'/><path d='M16 11l18-8 8 12-19 9z' fill='#B6D5FB'/><path d='M21 9l12 13M27 6.5l11 12.5M19.5 15l16-7M22 19.5l16-7' stroke='#fff' stroke-width='1.2'/><path d='M10 25l4 2v5l-4-2zM10 18.5l4 2v4l-4-2z' fill='#8DBAF6'/><path d='M27 29l5-2.5v5L27 34z' fill='#8DBAF6'/><circle cx='38' cy='37' r='7.5' fill='#1F6FE0' stroke='#fff' stroke-width='2.2'/><path d='M34.5 37l2.5 2.5 4.5-5' fill='none' stroke='#fff' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/>",
      "technique": [
        [
          "Langage",
          "JavaScript (passage en C# prévu, après accord)"
        ],
        [
          "Interface",
          "Page web sans framework (HTML, CSS, JavaScript)"
        ],
        [
          "Type d'appli",
          "Site web installable (PWA), marche hors ligne"
        ],
        [
          "Base de données",
          "Supabase (PostgreSQL) en ligne"
        ],
        [
          "Maquette 3D",
          "three.js (WebXR pour le casque)"
        ],
        [
          "Hébergement",
          "GitHub Pages ; code dans un dépôt privé"
        ]
      ]
    },
    {
      "id": "bikefit",
      "nom": "BikeFit",
      "role": "Position sur le vélo",
      "monogramme": "Bf",
      "couleur": "#E3008C",
      "adresse": null,
      "android": "app.bikefit.famille",
      "icone": "<path d='M8 11a21 21 0 0 1 32 0M10 41a21 21 0 0 0 28 0' fill='none' stroke='#8DBAF6' stroke-width='2' stroke-linecap='round'/><circle cx='12' cy='29' r='8' fill='none' stroke='#fff' stroke-width='2.6'/><circle cx='36' cy='29' r='8' fill='none' stroke='#fff' stroke-width='2.6'/><path d='M12 29l7.5-12h13L36 29M19.5 17L24 29l8.5-12M24 29H12' fill='none' stroke='#fff' stroke-width='2.4' stroke-linejoin='round'/><path d='M17 14h6M31 13.5h4c2 0 2.5 2.5 1 3.5' fill='none' stroke='#fff' stroke-width='2.4' stroke-linecap='round'/><circle cx='24' cy='29' r='2' fill='#CFE6FF'/>",
      "technique": [
        [
          "Langage",
          "TypeScript (passage en C# prévu, après accord)"
        ],
        [
          "Interface",
          "React + Vite ; APK Android par Capacitor"
        ],
        [
          "Analyse vidéo",
          "MediaPipe, dans le téléphone (rien n'est envoyé)"
        ],
        [
          "Données",
          "Sur l'appareil seulement (IndexedDB par Dexie)"
        ],
        [
          "Tests",
          "Vitest et Playwright, accessibilité vérifiée"
        ],
        [
          "Diffusion",
          "APK Android, sans permission Internet"
        ]
      ]
    },
    {
      "id": "rove-gpx",
      "nom": "ROVE GPX",
      "role": "Parcours vélo",
      "monogramme": "Ro",
      "couleur": "#038387",
      "adresse": null,
      "android": "fr.rovegpx",
      "icone": "<path d='M1 40l14-24 7 10 7-9 18 23z' fill='#CFE6FF'/><path d='M15 16l-4.5 7.5 3-1 2 2 2.5-2.5 2.5 1zM29 17l-3.5 4.5 2.5-.5 1.5 1.5 2-1.5 2 .5z' fill='#fff'/><path d='M9 41c5-1 12-2 14-6s-5-6-1-9 10-2 12-6 1-5 3-7' fill='none' stroke='#fff' stroke-width='2.6' stroke-linecap='round' stroke-dasharray='0'/><path d='M9 33.5a4.5 4.5 0 0 1 4.5 4.5c0 3.5-4.5 8-4.5 8s-4.5-4.5-4.5-8A4.5 4.5 0 0 1 9 33.5z' fill='#fff'/><circle cx='9' cy='38' r='1.8' fill='#1F6FE0'/><path d='M38 3a5 5 0 0 1 5 5c0 4-5 9-5 9s-5-5-5-9a5 5 0 0 1 5-5z' fill='#fff'/><circle cx='38' cy='8' r='2' fill='#1F6FE0'/>"
    },
    {
      "id": "planning",
      "nom": "Planning",
      "role": "Gardes, congés, agenda",
      "monogramme": "Pl",
      "couleur": "#107C10",
      "adresse": null,
      "android": "fr.yoannsophie.planning",
      "icone": "<rect x='5' y='9' width='32' height='32' rx='4.5' fill='#fff'/><path d='M5 13.5A4.5 4.5 0 0 1 9.5 9h23a4.5 4.5 0 0 1 4.5 4.5V17H5z' fill='#8DBAF6'/><rect x='12' y='4.5' width='3.4' height='9' rx='1.7' fill='#fff' stroke='#12408E' stroke-width='1'/><rect x='26.6' y='4.5' width='3.4' height='9' rx='1.7' fill='#fff' stroke='#12408E' stroke-width='1'/><path d='M9.5 23l2 2 3.5-4M9.5 29.5l2 2 3.5-4M9.5 36l2 2 3.5-4' fill='none' stroke='#1F6FE0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/><path d='M19 23h13M19 29.5h9M19 36h7' stroke='#8DBAF6' stroke-width='2.4' stroke-linecap='round'/><circle cx='37' cy='36' r='8.5' fill='#fff' stroke='#1F6FE0' stroke-width='2.2'/><path d='M37 31v5.5h4' fill='none' stroke='#1F6FE0' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/>",
      "technique": [
        [
          "Langage",
          "C# 14 · .NET 10"
        ],
        [
          "Interface",
          "Blazor Hybrid dans .NET MAUI (écrans Blazor, appli native)"
        ],
        [
          "Type d'appli",
          "Appli Android (APK) et appli Windows, hors ligne"
        ],
        [
          "Données",
          "Fichier planning.json sur l'appareil, copie de secours à chaque enregistrement"
        ],
        [
          "Liens",
          "Chantier et Véhicules lus sur Supabase (PostgreSQL)"
        ],
        [
          "Spécial PC",
          "Fond d'écran Windows mis à jour tout seul"
        ]
      ]
    },
    {
      "id": "capture-3d",
      "nom": "Capture 3D",
      "role": "Scan 3D",
      "monogramme": "C3",
      "couleur": "#8E562E",
      "adresse": null,
      "android": "fr.yoann.capture3d",
      "icone": "<path d='M3 12V5h7M38 5h7v7M3 35v7h7' fill='none' stroke='#fff' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/><path d='M22 8l12 7v14l-12 7-12-7V15z' fill='#fff' fill-opacity='.12' stroke='#fff' stroke-width='1.8' stroke-linejoin='round'/><path d='M22 22v14M22 22l12-7M22 22l-12-7M10 15l12 21M34 15L22 36M22 8v14' stroke='#CFE6FF' stroke-width='1.1'/><g fill='#fff'><circle cx='22' cy='8' r='2.3'/><circle cx='34' cy='15' r='2.3'/><circle cx='34' cy='29' r='2.3'/><circle cx='22' cy='36' r='2.3'/><circle cx='10' cy='29' r='2.3'/><circle cx='10' cy='15' r='2.3'/><circle cx='22' cy='22' r='2.3'/></g><path d='M31 33.5a2 2 0 0 1 2-2h2l1.5-2h4l1.5 2h2a2 2 0 0 1 2 2V43a2 2 0 0 1-2 2H33a2 2 0 0 1-2-2z' fill='#fff'/><circle cx='38.5' cy='38.5' r='3.6' fill='#1F6FE0'/><circle cx='38.5' cy='38.5' r='1.5' fill='#CFE6FF'/>",
      "technique": [
        [
          "Langage",
          "C# (.NET 10 pour Android, natif)"
        ],
        [
          "Caméra",
          "Camera2 : vidéo filmée dans le téléphone"
        ],
        [
          "Guidage",
          "Voix (synthèse vocale d'Android) et capteurs de rotation, bips"
        ],
        [
          "Calcul 3D",
          "Sur le PC (ScanAvatar, Meshroom), rien en ligne"
        ],
        [
          "Tests",
          "xUnit sur le guidage"
        ],
        [
          "Diffusion",
          "APK Android, sans permission Internet"
        ]
      ]
    },
    {
      "id": "neurylo",
      "nom": "Neurylo",
      "role": "Apprendre",
      "monogramme": "Ne",
      "couleur": "#4F6BED",
      "adresse": null,
      "android": "fr.neurylo.app",
      "icone": "<g stroke='#CFE6FF' stroke-width='1.5' stroke-linecap='round'><path d='M24 5l16 9.5v19L24 43 8 33.5v-19z' fill='none'/><path d='M24 24V5M24 24l16-9.5M24 24l16 9.5M24 24v19M24 24L8 33.5M24 24L8 14.5'/></g><g fill='#fff'><circle cx='24' cy='5' r='3.2'/><circle cx='40' cy='14.5' r='3.2'/><circle cx='40' cy='33.5' r='3.2'/><circle cx='24' cy='43' r='3.2'/><circle cx='8' cy='33.5' r='3.2'/><circle cx='8' cy='14.5' r='3.2'/><circle cx='24' cy='24' r='5'/></g><circle cx='24' cy='24' r='2' fill='#1F6FE0'/>",
      "technique": [
        [
          "Langage",
          "C# · .NET 10"
        ],
        [
          "Interface",
          "Blazor : WebAssembly pour le site, .NET MAUI pour l'appli Android"
        ],
        [
          "Exercices de code",
          "Compilateur C# Roslyn, dans l'appli"
        ],
        [
          "Données",
          "Sur l'appareil seulement (progression), rien n'est envoyé"
        ],
        [
          "Tests",
          "Contrôle du contenu des parcours avant chaque version"
        ],
        [
          "Diffusion",
          "APK Android ; code dans un dépôt privé"
        ]
      ]
    }
  ];
  const script = document.currentScript;
  const appli = script && script.dataset.appli;

  // Le gabarit choisi sur cet appareil : « pro » (Édition Entreprise) ou « perso ».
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

  // Petit emblème Y&S (rond bleu) pour la barre, le lanceur et le message.
  function embleme(balise) {
    const rond = document.createElement(balise || "span");
    rond.className = "suite-embleme";
    rond.textContent = NOM_SUITE;
    return rond;
  }

  // Message bref en bas de l'écran.
  function message(texte) {
    let bulle = document.querySelector(".suite-message");
    if (!bulle) {
      bulle = document.createElement("div"); bulle.className = "suite-message"; bulle.setAttribute("role", "status");
      bulle.appendChild(embleme()); bulle.appendChild(document.createElement("span"));
      document.body.appendChild(bulle);
    }
    bulle.lastChild.textContent = texte; bulle.classList.add("visible");
    clearTimeout(bulle.minuteur); bulle.minuteur = setTimeout(() => bulle.classList.remove("visible"), 1800);
  }

  // Passe de perso à Édition Entreprise ou l'inverse, avec un fondu des couleurs.
  function basculer() {
    const nouveau = lire() === "pro" ? "perso" : "pro";
    try { localStorage.setItem(CLE, nouveau); } catch (e) { /* stockage indisponible : le choix ne durera pas */ }
    const racine = document.documentElement;
    racine.classList.add("suite-transition");
    appliquer(nouveau);
    setTimeout(() => racine.classList.remove("suite-transition"), BASCULE_MS + 60);
    if (navigator.vibrate) navigator.vibrate(20);
    message(nouveau === "pro" ? MESSAGE_PRO : MESSAGE_PERSO);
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
  // 12/12/2026 Yoann : Chrome n'ouvre une appli depuis un site que si elle accepte les liens « ys://<id> »
  // (filtre BROWSABLE déclaré dans chaque appli Android de la suite) ; l'ancien lien sans adresse finissait en erreur.
  function lien(a) {
    if (a.adresse) return a.adresse;
    if (a.android && /Android/i.test(navigator.userAgent)) return "intent://" + a.id + "#Intent;scheme=ys;package=" + a.android + ";end";
    return null;
  }

  // Médaillon rond bleu avec le symbole de l'appli (dessiné d'après la charte, grille 48 × 48, dans jetons.json).
  function medaillon(a) {
    const rond = document.createElement("span");
    rond.className = "suite-medaillon";
    rond.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true">' + (a.icone || "") + "</svg>";
    return rond;
  }

  // Fenêtre « À propos » (12/12/2026) : l'appli, sa version et sa pile technique (langage, interface, base de données…),
  // présentée comme la fiche « À propos » d'un logiciel d'entreprise. Fermée par ×, Échap ou un toucher à côté.
  function afficherAPropos(a) {
    let voile = document.querySelector(".suite-apropos");
    if (voile) voile.remove(); // une seule fenêtre à la fois, refaite à chaque ouverture (version à jour)
    voile = document.createElement("div");
    voile.className = "suite-apropos";
    voile.setAttribute("role", "dialog");
    voile.setAttribute("aria-modal", "true");
    voile.setAttribute("aria-label", "À propos de " + a.nom);
    voile.innerHTML = '<div class="suite-apropos-carte"><div class="suite-apropos-entete"><div><b></b><small></small></div>' +
      '<button class="suite-fermer" type="button" aria-label="Fermer">×</button></div><dl></dl>' +
      '<p class="suite-apropos-pied"></p></div>';
    const entete = voile.querySelector(".suite-apropos-entete");
    entete.insertBefore(medaillon(a), entete.firstChild);
    voile.querySelector(".suite-apropos-entete b").textContent = a.nom;
    // La version vient de l'appli elle-même (sa ligne « Version »), pour ne jamais afficher un numéro périmé.
    const ligneVersion = document.querySelector("[data-suite-version]");
    const version = ligneVersion ? ligneVersion.textContent.replace(/\s+/g, " ").trim() : "";
    voile.querySelector(".suite-apropos-entete small").textContent = a.role + (version ? " · " + version : "");
    const liste = voile.querySelector("dl");
    a.technique.forEach(([libelle, valeur]) => {
      const terme = document.createElement("dt");
      terme.textContent = libelle;
      const definition = document.createElement("dd");
      definition.textContent = valeur;
      liste.append(terme, definition);
    });
    voile.querySelector(".suite-apropos-pied").textContent = NOM_SUITE + " · " + MESSAGE_PRO + " · " + SOUS_TITRE;
    const fermer = () => voile.remove();
    voile.querySelector(".suite-fermer").addEventListener("click", fermer);
    voile.addEventListener("click", (e) => { if (e.target === voile) fermer(); });
    document.addEventListener("keydown", function echap(e) { if (e.key === "Escape") { fermer(); document.removeEventListener("keydown", echap); } });
    document.body.appendChild(voile);
    voile.querySelector(".suite-fermer").focus();
  }

  // Barre de suite + lanceur, ajoutés à <body> (invisibles en perso : seul le CSS de l'Édition Entreprise les montre).
  function construireBarre() {
    if (document.querySelector(".suite-barre")) return;
    const moi = APPLIS.find((a) => a.id === appli);

    // Étape 1/3 : la barre : ⋮⋮⋮, médaillon et nom de l'appli, emblème Y&S (interrupteur, à droite).
    const barre = document.createElement("header");
    barre.className = "suite-barre";
    barre.innerHTML = '<button class="suite-gaufre" type="button" aria-label="Toutes les applis Y&amp;S" title="Toutes les applis">' +
      '<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
      [2, 8, 14].map((y) => [2, 8, 14].map((x) => '<rect x="' + x + '" y="' + y + '" width="4" height="4" rx="1"/>').join("")).join("") +
      "</svg></button>" +
      '<div class="suite-titre-appli"><b></b><small></small></div>';
    barre.querySelector(".suite-titre-appli b").textContent = moi ? moi.nom : NOM_SUITE;
    barre.querySelector(".suite-titre-appli small").textContent = MESSAGE_PRO;
    if (moi) barre.insertBefore(medaillon(moi), barre.querySelector(".suite-titre-appli"));
    const interrupteur = embleme("button");
    interrupteur.type = "button";
    interrupteur.title = "Revenir à l'édition personnelle";
    interrupteur.setAttribute("aria-label", MESSAGE_PRO + " : toucher pour revenir à l'édition personnelle");
    interrupteur.addEventListener("click", basculer);
    barre.appendChild(interrupteur);

    // Étape 2/3 : le lanceur plein écran : en-tête de la suite, puis un médaillon par appli.
    const lanceur = document.createElement("div");
    lanceur.className = "suite-lanceur";
    lanceur.setAttribute("role", "dialog");
    lanceur.setAttribute("aria-label", "Applis " + NOM_SUITE);
    lanceur.innerHTML = '<div class="suite-lanceur-contenu"><div class="suite-lanceur-entete"><div><b></b><small></small></div>' +
      '<button class="suite-fermer" type="button" aria-label="Fermer">×</button></div><nav class="suite-grille"></nav></div>';
    const enteteLanceur = lanceur.querySelector(".suite-lanceur-entete");
    enteteLanceur.insertBefore(embleme(), enteteLanceur.firstChild);
    lanceur.querySelector(".suite-lanceur-entete b").textContent = "Applis " + NOM_SUITE;
    lanceur.querySelector(".suite-lanceur-entete small").textContent = MESSAGE_PRO;
    const grille = lanceur.querySelector(".suite-grille");
    APPLIS.forEach((a, rang) => {
      const adresse = lien(a);
      const tuile = document.createElement(adresse && a.id !== appli ? "a" : "div");
      tuile.className = "suite-tuile" + (!adresse && a.id !== appli ? " inactive" : "");
      tuile.style.animationDelay = (rang * 25) + "ms"; // apparition en cascade, très courte
      if (a.id === appli) tuile.setAttribute("aria-current", "page");
      tuile.title = a.nom + " · " + a.role; // le rôle s'affiche au survol (au PC), le volet reste compact
      if (tuile.tagName === "A") {
        tuile.href = adresse;
        // Fondu enchaîné : le contenu s'efface en douceur avant d'ouvrir l'autre appli ; la barre Y&S reste.
        tuile.addEventListener("click", (e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          // 12/12/2026 Yoann : une appli Android s'ouvre par-dessus sans quitter la page : pas de fondu, sinon la page
          // restait vide au retour (elle n'est jamais rechargée). On laisse le lien faire son travail tel quel.
          if (adresse.startsWith("intent:")) return;
          e.preventDefault();
          document.documentElement.classList.add("suite-sortie");
          setTimeout(() => { location.href = adresse; }, 120);
        });
      }
      tuile.appendChild(medaillon(a));
      const nom = document.createElement("span");
      nom.textContent = a.nom;
      const role = document.createElement("small");
      role.textContent = a.role;
      nom.appendChild(document.createElement("br"));
      nom.appendChild(role);
      tuile.appendChild(nom);
      grille.appendChild(tuile);
    });

    // « À propos de l'appli » en pied du volet, seulement si sa pile technique est renseignée dans jetons.json.
    if (moi && moi.technique) {
      const pied = document.createElement("button");
      pied.type = "button";
      pied.className = "suite-lien-apropos";
      pied.textContent = "À propos de " + moi.nom;
      pied.addEventListener("click", () => { ouvrir(false); afficherAPropos(moi); });
      lanceur.querySelector(".suite-lanceur-contenu").appendChild(pied);
    }

    // Étape 3/3 : ouvrir et fermer le lanceur.
    const ouvrir = (oui) => lanceur.classList.toggle("ouvert", oui);
    // La grille ouvre le volet ; un second toucher sur elle, ou un toucher à côté du volet, le referme.
    barre.querySelector(".suite-gaufre").addEventListener("click", () => ouvrir(!lanceur.classList.contains("ouvert")));
    lanceur.addEventListener("click", (e) => { if (e.target === lanceur) ouvrir(false); });
    lanceur.querySelector(".suite-fermer").addEventListener("click", () => ouvrir(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") ouvrir(false); });
    // Retour arrière vers une page gardée en mémoire : on retire le fondu de sortie et on referme le lanceur.
    window.addEventListener("pageshow", () => { document.documentElement.classList.remove("suite-sortie"); ouvrir(false); });
    // 12/12/2026 Yoann : filet de sécurité : si la page redevient visible sans avoir été quittée, on la réaffiche.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) document.documentElement.classList.remove("suite-sortie"); });
    document.body.prepend(barre);
    document.body.appendChild(lanceur);
  }

  // Rond « Y&S » de l'appli en mode perso (<button data-suite-interrupteur>) : écouté sur tout le document, il marche
  // aussi quand l'appli redessine son en-tête (Blazor, écrans refaits en JS), sans rien rebrancher.
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("[data-suite-interrupteur]")) { e.preventDefault(); basculer(); }
  });

  // Appui long sur tout élément marqué data-suite-version (la ligne « Version »), écouté de la même façon (11/12/2026).
  let minuteurVersion = null, departVersion = null;
  const annulerVersion = () => { clearTimeout(minuteurVersion); minuteurVersion = null; };
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest || !e.target.closest("[data-suite-version]")) return;
    departVersion = { x: e.clientX, y: e.clientY };
    annulerVersion();
    minuteurVersion = setTimeout(() => { minuteurVersion = null; basculer(); }, APPUI_LONG_MS);
  });
  document.addEventListener("pointerup", annulerVersion);
  document.addEventListener("pointercancel", annulerVersion);
  document.addEventListener("pointermove", (e) => {
    if (minuteurVersion && departVersion && Math.hypot(e.clientX - departVersion.x, e.clientY - departVersion.y) > 10) annulerVersion();
  });
  document.addEventListener("contextmenu", (e) => { if (e.target.closest && e.target.closest("[data-suite-version]")) e.preventDefault(); });

  const demande = new URLSearchParams(location.search).get("gabarit");
  if (demande === "pro" || demande === "perso") { try { localStorage.setItem(CLE, demande); } catch (e) { /* rien */ } }
  appliquer(lire());
  document.addEventListener("DOMContentLoaded", () => { appliquer(lire()); construireBarre(); });
  // Une autre appli de la même adresse a basculé (autre onglet) : on suit.
  window.addEventListener("storage", (e) => { if (e.key === CLE) appliquer(lire()); });

  window.Suite = { appuiLong, basculer, gabarit: lire, applis: APPLIS, nom: NOM_SUITE };
})();
