// Gants de la visite VR (03/12, demande de Yoann : « main gantée, le plus proche possible
// de Half-Life: Alyx »). Tout est dessiné ici, en code : aucune image ni aucun modèle du jeu.
// Inspiration : gant de tissu sombre aux bouts des doigts nus, électronique bricolée sur le dos
// de la main (carte verte, disques de montre, câble, colliers), rails sur l'index et le majeur,
// écran de vie (3 cœurs) et petit écran bleu sur la main gauche, gros disque d'acier à droite.
//
// Repère des os du modèle « generic-hand » (mesuré le 03/12 sur outils/voir-main.html) :
// +Y = dos de la main, -Z = vers le bout des doigts, X = en travers (le pouce est du côté
// du signe donné par sa position). Unité : le mètre.
import * as THREE from 'three';

// Couleurs choisies sur une capture du jeu : tissu gris-bleu sombre, peau, métaux usés.
const COULEUR_GANT = new THREE.Color('#3b4651'), COULEUR_OURLET = new THREE.Color('#262d34');
const COULEUR_PEAU = new THREE.Color('#d6a083');

// Matériaux partagés par les deux mains (créés une seule fois).
let materiaux = null;
function creerMateriaux() {
  const standard = reglages => new THREE.MeshStandardMaterial(reglages);
  materiaux = {
    acier: standard({ color: '#a9b0b5', metalness: 1, roughness: 0.32 }),
    laiton: standard({ color: '#b3925c', metalness: 1, roughness: 0.38 }),
    noir: standard({ color: '#1d2023', metalness: 0.4, roughness: 0.55 }),
    caoutchouc: standard({ color: '#121314', roughness: 0.85 }),
    collier: standard({ color: '#e4e1d8', roughness: 0.7 }),
    filVert: standard({ color: '#3f9e45', roughness: 0.5 }),
    filRouge: standard({ color: '#b03227', roughness: 0.5 }),
    // Lumières : couleur forte pour passer le seuil du halo (bloom) de la maquette.
    ledVerte: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.6, 0.6) }),
    ledOrange: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.1, 0.15) }),
    circuit: standard({ map: textureCircuit(), metalness: 0.2, roughness: 0.5 }),
  };
}

// Petit générateur pseudo-aléatoire à graine : la carte électronique est la même à chaque visite.
function hasard(graine) {
  return () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
}

// Carte électronique verte dessinée sur un canevas : pistes, pastilles dorées, puces noires.
function textureCircuit() {
  const canevas = document.createElement('canvas'); canevas.width = canevas.height = 256;
  const dessin = canevas.getContext('2d'), alea = hasard(7);
  dessin.fillStyle = '#1e4a2c'; dessin.fillRect(0, 0, 256, 256);
  // Pistes : traits en équerre, vert clair.
  dessin.strokeStyle = '#3f7d4a'; dessin.lineWidth = 2;
  for (let piste = 0; piste < 40; piste++) {
    let x = alea() * 256, y = alea() * 256;
    dessin.beginPath(); dessin.moveTo(x, y);
    for (let coude = 0; coude < 3; coude++) {
      if (coude % 2) y += (alea() - 0.5) * 120; else x += (alea() - 0.5) * 120;
      dessin.lineTo(x, y);
    }
    dessin.stroke();
    dessin.fillStyle = '#c9a54e'; dessin.beginPath(); dessin.arc(x, y, 3, 0, Math.PI * 2); dessin.fill();
  }
  // Puces : rectangles noirs avec des pattes argentées.
  for (let puce = 0; puce < 7; puce++) {
    const largeur = 20 + alea() * 40, hauteur = 14 + alea() * 26, x = alea() * (256 - largeur), y = alea() * (256 - hauteur);
    dessin.fillStyle = '#bfc4c6';
    for (let patte = 4; patte < largeur - 3; patte += 5) dessin.fillRect(x + patte, y - 3, 2, hauteur + 6);
    dessin.fillStyle = '#141617'; dessin.fillRect(x, y, largeur, hauteur);
  }
  const texture = new THREE.CanvasTexture(canevas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Écran de vie de la main gauche : 3 cœurs rouges en gros pixels sur fond noir.
function textureCoeurs() {
  const canevas = document.createElement('canvas'); canevas.width = 64; canevas.height = 128;
  const dessin = canevas.getContext('2d');
  dessin.fillStyle = '#0b0c0d'; dessin.fillRect(0, 0, 64, 128);
  const coeur = ['01100110', '11111111', '11111111', '11111111', '01111110', '00111100', '00011000'];
  for (let numero = 0; numero < 3; numero++)
    coeur.forEach((ligne, rangee) => [...ligne].forEach((pixel, colonne) => {
      if (pixel === '1') { dessin.fillStyle = '#ff2a22'; dessin.fillRect(4 + colonne * 7, 6 + numero * 41 + rangee * 5, 6, 4); }
    }));
  const texture = new THREE.CanvasTexture(canevas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

// Petit écran bleu de la main gauche : sert à afficher l'outil en cours (ecrireEcran).
function ecranBleu() {
  const canevas = document.createElement('canvas'); canevas.width = 64; canevas.height = 96;
  const texture = new THREE.CanvasTexture(canevas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const materiau = new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(1.6, 1.6, 1.6) });
  const ecrire = texte => {
    const dessin = canevas.getContext('2d');
    dessin.fillStyle = '#0a2a33'; dessin.fillRect(0, 0, 64, 96);
    dessin.strokeStyle = '#3fd6f0'; dessin.lineWidth = 3; dessin.strokeRect(4, 4, 56, 88);
    dessin.font = '40px "Segoe UI Emoji", sans-serif'; dessin.textAlign = 'center'; dessin.textBaseline = 'middle';
    dessin.fillStyle = '#7fe9ff'; dessin.fillText(texte, 32, 50);
    texture.needsUpdate = true;
  };
  ecrire('✋');
  return { materiau, ecrire };
}

// Raccourcis de construction : une pièce posée dans le repère d'un os.
function piece(geometrie, materiau, parent, x, y, z, rotationX = 0, rotationY = 0, rotationZ = 0) {
  const maillage = new THREE.Mesh(geometrie, materiau);
  maillage.position.set(x, y, z);
  maillage.rotation.set(rotationX, rotationY, rotationZ);
  maillage.castShadow = false;
  parent.add(maillage);
  return maillage;
}
const boite = (largeur, hauteur, profondeur) => new THREE.BoxGeometry(largeur, hauteur, profondeur);
// Disque couché sur le dos de la main (axe du cylindre = Y de l'os).
const disque = (rayon, epaisseur) => new THREE.CylinderGeometry(rayon, rayon, epaisseur, 28);

// Gant : couleur par sommet (tissu ou peau selon l'os qui porte le sommet) et tissu en relief.
// Peau nue : phalanges intermédiaires et distales des doigts, dernière phalange du pouce.
const OS_NUS = /^(index|middle|ring|pinky)-finger-phalanx-(intermediate|distal)$|-tip$|^thumb-phalanx-distal$/;
function teindreGant(maillage, normaleTissu) {
  const geometrie = maillage.geometry, indices = geometrie.attributes.skinIndex, poids = geometrie.attributes.skinWeight;
  const osNu = maillage.skeleton.bones.map(os => OS_NUS.test(os.name));
  const couleurs = new Float32Array(indices.count * 3), peau = new Float32Array(indices.count), couleur = new THREE.Color();
  for (let sommet = 0; sommet < indices.count; sommet++) {
    // Part du sommet portée par des os « nus » : 0 = plein tissu, 1 = pleine peau.
    let partNue = 0;
    for (let k = 0; k < 4; k++) if (osNu[indices.getComponent(sommet, k)]) partNue += poids.getComponent(sommet, k);
    const nu = THREE.MathUtils.smoothstep(partNue, 0.45, 0.6);
    // Ourlet plus sombre juste avant la peau (bord du tissu coupé).
    const ourlet = partNue > 0.2 && partNue < 0.45;
    couleur.copy(ourlet ? COULEUR_OURLET : COULEUR_GANT).lerp(COULEUR_PEAU, nu);
    couleur.toArray(couleurs, sommet * 3);
    peau[sommet] = nu;
  }
  geometrie.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
  geometrie.setAttribute('peau', new THREE.BufferAttribute(peau, 1));
  const materiau = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  if (normaleTissu) { materiau.normalMap = normaleTissu; materiau.normalScale.set(0.9, 0.9); }
  // Sur la peau : pas de trame de tissu et un peu plus de brillant.
  materiau.onBeforeCompile = (shader, rendu) => {
    THREE.Material.prototype.onBeforeCompile.call(materiau, shader, rendu);
    shader.vertexShader = 'attribute float peau;\nvarying float vPeau;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvPeau = peau;');
    shader.fragmentShader = 'varying float vPeau;\n' + shader.fragmentShader
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * ( 1.0 - vPeau );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.55, vPeau );');
  };
  materiau.customProgramCacheKey = () => 'gant-vr';
  maillage.material = materiau;
}

// Habille une main « generic-hand » chargée (gl.scene). Rend { ecrireEcran } pour la main gauche.
export function habillerGant(main, droite, { normaleTissu = null } = {}) {
  if (!materiaux) creerMateriaux();
  const os = {};
  let maillage = null;
  main.traverse(objet => { if (objet.isBone) os[objet.name] = objet; if (objet.isSkinnedMesh) maillage = objet; });
  if (!maillage || !os.wrist) return {};
  teindreGant(maillage, normaleTissu);

  // Côté du pouce dans le repère du poignet (la main gauche est le miroir de la droite).
  const cotePouce = Math.sign(os['thumb-metacarpal'].position.clone().sub(os.wrist.position)
    .applyQuaternion(os.wrist.quaternion.clone().invert()).x) || -1;
  const coteAuriculaire = -cotePouce;
  const poignet = os.wrist;
  // Le dos de la main descend doucement vers les doigts (mesuré : 1,6 cm au poignet, 1,1 cm à 6 cm).
  const PENTE = -0.1;

  // 1. Manchette : bracelet de tissu sombre qui ferme le poignet, cerclé d'un câble noir.
  const manchette = piece(new THREE.CylinderGeometry(1, 1, 0.016, 32, 1, true), new THREE.MeshStandardMaterial({ color: COULEUR_OURLET, roughness: 0.9, side: THREE.DoubleSide }),
    poignet, 0.001, -0.0005, 0.013, Math.PI / 2);
  manchette.scale.set(0.029, 1, 0.0205);
  const tour = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, k) => {
    const angle = k / 12 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * 0.032, Math.sin(angle) * 0.024 - 0.002, 0.008 + Math.sin(angle * 2) * 0.002);
  }), true);
  piece(new THREE.TubeGeometry(tour, 48, 0.0028, 8, true), materiaux.caoutchouc, poignet, 0, 0, 0);

  // 2. Platine sur le dos de la main : carte verte sur un châssis noir, légèrement penchée.
  const platine = new THREE.Group();
  platine.position.set(coteAuriculaire * 0.004, 0.0125, -0.035);
  platine.rotation.x = PENTE;
  poignet.add(platine);
  piece(boite(0.05, 0.003, 0.058), materiaux.noir, platine, 0, 0, 0);
  piece(boite(0.044, 0.0015, 0.05), materiaux.circuit, platine, 0, 0.0022, 0);
  // Colliers blancs qui tiennent la platine (deux en travers).
  for (const z of [-0.018, 0.02]) piece(boite(0.056, 0.006, 0.004), materiaux.collier, platine, 0, -0.001, z);
  // Disques de montre : laiton vers les doigts, acier côté poignet.
  piece(disque(0.0085, 0.004), materiaux.laiton, platine, cotePouce * 0.012, 0.0045, -0.016);
  piece(disque(0.006, 0.003), materiaux.acier, platine, coteAuriculaire * 0.01, 0.004, 0.012);
  // Petits fils de couleur qui dépassent de la carte.
  const boucle = (materiau, x, z) => {
    const courbe = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.002, z), new THREE.Vector3(x + 0.004, 0.009, z - 0.006), new THREE.Vector3(x + 0.008, 0.002, z - 0.012));
    piece(new THREE.TubeGeometry(courbe, 10, 0.0009, 6), materiau, platine, 0, 0, 0);
  };
  boucle(materiaux.filVert, -0.012, -0.004);
  boucle(materiaux.filRouge, 0.004, 0.006);
  // Gros câble de la platine vers le poignet.
  const cable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cotePouce * 0.018, 0.003, 0.012), new THREE.Vector3(cotePouce * 0.024, 0.01, 0.026),
    new THREE.Vector3(cotePouce * 0.02, 0.006, 0.042), new THREE.Vector3(cotePouce * 0.012, 0.002, 0.05)]);
  piece(new THREE.TubeGeometry(cable, 24, 0.0024, 8), materiaux.caoutchouc, platine, 0, 0, 0);

  let ecrireEcran = null;
  if (droite) {
    // 3a. Main droite : gros disque d'acier sur le côté du poignet, comme un boîtier de montre.
    const boitier = piece(disque(0.013, 0.006), materiaux.acier, poignet, coteAuriculaire * 0.03, 0.004, -0.004, 0, 0, Math.PI / 2);
    piece(disque(0.009, 0.0065), materiaux.noir, boitier, 0, 0.0005, 0);
    piece(boite(0.003, 0.007, 0.008), materiaux.laiton, boitier, 0, 0, 0);
    // Relief bricolé (à gauche, la place est prise par les écrans) : petite carte sur entretoises,
    // condensateurs.
    const etage = piece(boite(0.018, 0.0015, 0.016), materiaux.circuit, platine, coteAuriculaire * 0.012, 0.0075, -0.012);
    for (const [x, z] of [[-0.007, -0.006], [0.007, -0.006], [-0.007, 0.006], [0.007, 0.006]])
      piece(new THREE.CylinderGeometry(0.0009, 0.0009, 0.005, 6), materiaux.laiton, etage, x, -0.0028, z);
    piece(boite(0.008, 0.0025, 0.006), materiaux.noir, etage, 0.002, 0.0018, 0.002);
    [['#2a3f8f', -0.006], ['#151515', -0.001], ['#2a3f8f', 0.004]].forEach(([teinte, z]) => {
      const condensateur = piece(new THREE.CylinderGeometry(0.0022, 0.0022, 0.005, 12), new THREE.MeshStandardMaterial({ color: teinte, roughness: 0.4 }),
        platine, cotePouce * 0.003, 0.004, z);
      piece(disque(0.0016, 0.0006), materiaux.acier, condensateur, 0, 0.0027, 0);
    });
  } else {
    // 3b. Main gauche : écran de vie (3 cœurs), petit écran bleu de l'outil, deux voyants verts.
    piece(new THREE.PlaneGeometry(0.014, 0.028), new THREE.MeshBasicMaterial({ map: textureCoeurs(), color: new THREE.Color(1.8, 1.8, 1.8) }),
      platine, coteAuriculaire * 0.006, 0.0032, 0.004, -Math.PI / 2);
    const ecran = ecranBleu();
    piece(boite(0.016, 0.003, 0.022), materiaux.noir, platine, cotePouce * 0.011, 0.003, 0.008);
    piece(new THREE.PlaneGeometry(0.013, 0.019), ecran.materiau, platine, cotePouce * 0.011, 0.0047, 0.008, -Math.PI / 2);
    for (const z of [-0.004, 0.003]) piece(new THREE.SphereGeometry(0.0018, 10, 8), materiaux.ledVerte, platine, coteAuriculaire * 0.019, 0.003, z);
    piece(new THREE.SphereGeometry(0.0016, 10, 8), materiaux.ledOrange, platine, coteAuriculaire * 0.019, 0.003, 0.011);
    ecrireEcran = ecran.ecrire;
  }

  // 4. Rails sur l'index et le majeur : glissière noire, petit moteur au pied, bague d'acier au bout.
  for (const doigt of ['index-finger', 'middle-finger']) {
    const proximale = os[`${doigt}-phalanx-proximal`], intermediaire = os[`${doigt}-phalanx-intermediate`];
    piece(boite(0.006, 0.004, 0.03), materiaux.noir, proximale, 0, 0.0115, -0.025);
    piece(boite(0.009, 0.007, 0.009), materiaux.acier, proximale, 0, 0.012, -0.007);
    piece(new THREE.CylinderGeometry(0.0022, 0.0022, 0.011, 12), materiaux.laiton, proximale, 0, 0.0155, -0.007, 0, 0, Math.PI / 2);
    const fil = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.003, 0.012, -0.01), new THREE.Vector3(0.006, 0.019, -0.022), new THREE.Vector3(0.003, 0.013, -0.036));
    piece(new THREE.TubeGeometry(fil, 10, 0.0008, 6), doigt === 'index-finger' ? materiaux.filVert : materiaux.filRouge, proximale, 0, 0, 0);
    if (intermediaire) piece(boite(0.012, 0.003, 0.006), materiaux.acier, intermediaire, 0, 0.0085, -0.004);
  }
  return { ecrireEcran };
}
