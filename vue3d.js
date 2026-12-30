// Visualiseur 3D, copié depuis le prototype maison-3d (outils/exporter.mjs).
// Les données de la maison ne sont pas ici : maquette.html les lit dans Supabase.
// Maison 3D : vue d'ensemble (orbite) et visite à hauteur d'homme.
// Plan (x est, y nord, cm) → scène (X = x, Z = -y, en mètres).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';
import { habillerGant } from './gant.js';
const { HAUTEUR, murs, pieces, objets, etage } = window.MAISON;

const M = v => v / 100;
// Plafond au choix et couches de peinture par mur (remplies à la construction, lues par le
// sélecteur « 🎨 Plafond cuisine ») : déclarées ici, avant la construction des murs.
var zonesPlafondChoix = [], couchesPeintes = [];
// Murs repeints à la bombe en VR (clé mur|pièce|phase|côté → couleur), partagés par le foyer
// (clé _peintures de la ligne mobilier), sinon gardés dans le navigateur ; et toutes les couches.
// (24/11) Le serveur fait foi : la copie du navigateur ne sert que sans appli (prototype local) ;
// avant, elle repassait par-dessus et remettait des couleurs effacées.
var couchesVR = [], peinturesVR = (() => {
  if (window.MAISON_FUSIONNER_MOBILIER) return { ...(window.MAISON_MOBILIER?._peintures || {}) };
  try { return JSON.parse(localStorage.getItem('maquette-peintures') || '{}'); } catch { return {}; }
})(), peinturesRef = (() => {
  if (window.MAISON_FUSIONNER_MOBILIER) return { ...(window.MAISON_MOBILIER?._peinturesRef || {}) };
  try { return JSON.parse(localStorage.getItem('maquette-peintures-ref') || '{}'); } catch { return {}; }
})();
// (Claude, 29/12/2026, demande de Yoann) Plafond de la cuisine de la couleur des murs (vrai) ou blanc comme le reste de la maison (faux).
// Partagé par le foyer (clé _plafondEnCouleur de la ligne mobilier) ; sans choix enregistré : en couleur, comme avant.
var plafondEnCouleur = (() => {
  if (window.MAISON_FUSIONNER_MOBILIER) return window.MAISON_MOBILIER?._plafondEnCouleur !== false; // choix du foyer
  try { return localStorage.getItem('maquette-plafond-en-couleur') !== 'non'; } catch { return true; } // prototype local
})(), plafondEnAttente = false; // vrai tant que le foyer n'a pas reçu le choix fait ici
// (Claude, 29/12/2026, photos de Yoann au magasin) Carrelage montré dans les pièces du futur sol : 'romaCelio' (choix du 15/11) ou 'tiberLight'.
// Partagé par le foyer (clé _carrelage de la ligne mobilier) ; sans choix enregistré : Roma Celio, comme avant.
var carrelageChoisi = (() => {
  if (window.MAISON_FUSIONNER_MOBILIER) return window.MAISON_MOBILIER?._carrelage === 'tiberLight' ? 'tiberLight' : 'romaCelio'; // choix du foyer
  try { return localStorage.getItem('maquette-carrelage') === 'tiberLight' ? 'tiberLight' : 'romaCelio'; } catch { return 'romaCelio'; } // prototype local
})(), carrelageEnAttente = false; // vrai tant que le foyer n'a pas reçu le choix fait ici
// (Claude, 29/12/2026) Joint du Tiber Light : 'safariSand' (choix de Yoann, sa baguette au magasin) ou 'camel'. Partagé (clé _jointCarrelage).
var jointChoisi = (() => {
  if (window.MAISON_FUSIONNER_MOBILIER) return window.MAISON_MOBILIER?._jointCarrelage === 'camel' ? 'camel' : 'safariSand'; // choix du foyer
  try { return localStorage.getItem('maquette-joint-carrelage') === 'camel' ? 'camel' : 'safariSand'; } catch { return 'safariSand'; } // prototype local
})(), jointEnAttente = false; // vrai tant que le foyer n'a pas reçu le choix fait ici
// (Claude, 29/12/2026, « fais dans l'appli tous les calepinages de ma photo ») Pose du Tiber Light, partagée entre les écrans (clé _poseCarrelage).
var NOMS_POSES = ['avenio', 'brestia', 'massilia', 'nicea', 'carcaso', 'divio', 'lutetia', 'salinae', 'aquitania', 'domitia', 'iulia', 'augusta', 'testudo', 'caesar', 'oculus', 'natura']; // dans l'ordre du catalogue, puis les quatre créations
var poseValide = nom => NOMS_POSES.includes(nom) ? nom : 'massilia'; // Massilia est la pose choisie par Yoann
var poseChoisie = (() => {
  if (window.MAISON_FUSIONNER_MOBILIER) return poseValide(window.MAISON_MOBILIER?._poseCarrelage); // choix du foyer
  try { return poseValide(localStorage.getItem('maquette-pose-carrelage')); } catch { return 'massilia'; } // prototype local
})(), poseEnAttente = false; // vrai tant que le foyer n'a pas reçu le choix fait ici
const H = M(HAUTEUR);
const CENTRE = new THREE.Vector3(M(790), 0, -M(700));

// ---------- Scène ----------

const rendu = new THREE.WebGLRenderer({ antialias: true });
// (02/12) Téléphone (écran tactile) : rendu allégé. Image calculée en 1,5 point par pixel
// au lieu de 2 (presque deux fois moins de travail, à peine moins net sur un petit écran),
// pas de grille de sondes, rayons de soleil en 6 pas au lieu de 14.
const TELEPHONE = matchMedia('(pointer: coarse)').matches;
// (05/12) Écart toléré entre l'appui et le lâcher pour compter un « toucher » (et pas un glisser) :
// un doigt bouge toujours un peu, 6 px faisait rater les tiroirs et les prises au téléphone.
const SEUIL_TOUCHER = TELEPHONE ? 16 : 6;
rendu.setPixelRatio(Math.min(devicePixelRatio, TELEPHONE ? 1.5 : 2));
rendu.setSize(innerWidth, innerHeight);
rendu.shadowMap.enabled = true;
// (04/12) Téléphone : ombres à bord net simple (PCF), deux fois moins coûteuses par pixel.
rendu.shadowMap.type = TELEPHONE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
// (04/12) Téléphone : les ombres ne sont plus recalculées à chaque image (voir boucle).
rendu.shadowMap.autoUpdate = !TELEPHONE;
rendu.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(rendu.domElement);

const scene = new THREE.Scene();
// (02/12) Rendu plus réaliste : courbe de tons « cinéma » (les zones très éclairées ne
// virent plus au blanc plat), ciel en dégradé et reflets du ciel sur les matières.
rendu.toneMapping = THREE.ACESFilmicToneMapping;
rendu.toneMappingExposure = 0.95;
const CIEL_HAUT = '#5f8fc4', CIEL_HORIZON = '#d6e4ef', SOL_REFLET = '#6f7f58';
scene.background = new THREE.Color(CIEL_HORIZON);
scene.fog = new THREE.Fog(CIEL_HORIZON, 45, 110);
// Ciel : grande sphère, bleu soutenu en haut, clair à l'horizon (le brouillard s'y fond).
// force : 1 pour le ciel visible ; plus faible pour la carte de reflets (sinon tout est délavé).
function sphereCiel(rayonCiel, force = 1) {
  const teinte = couleur => new THREE.Color(couleur).multiplyScalar(force);
  const materiau = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { haut: { value: teinte(CIEL_HAUT) }, horizon: { value: teinte(CIEL_HORIZON) }, bas: { value: teinte(SOL_REFLET) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // Au-dessus de l'horizon : du clair vers le bleu ; en dessous : la teinte du sol.
    fragmentShader: `uniform vec3 haut; uniform vec3 horizon; uniform vec3 bas; varying vec3 vDir;
      void main() { float h = vDir.y;
        vec3 c = h > 0.0 ? mix(horizon, haut, pow(min(1.0, h * 1.4), 0.6)) : mix(horizon, bas, min(1.0, -h * 6.0));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(rayonCiel, 32, 16), materiau);
}
const ciel = sphereCiel(150);
ciel.position.copy(CENTRE);
ciel.renderOrder = -1;
scene.add(ciel);
// Reflets : les matières lisses (vitres, inox, laque, carrelage) renvoient ce même ciel.
// Carte calculée une seule fois au chargement, sans coût ensuite (casque compris).
{
  const sceneReflet = new THREE.Scene();
  sceneReflet.add(sphereCiel(10, 0.45));
  const generateur = new THREE.PMREMGenerator(rendu);
  scene.environment = generateur.fromScene(sceneReflet, 0.02).texture;
  generateur.dispose();
}

// (02/12) Reflets « en boîte », comme les sondes de reflet d'Half-Life: Alyx : la pièce est
// photographiée dans les 6 directions, puis chaque reflet est recalé sur ses murs réels
// (sinon un reflet de fenêtre « flotte » au mauvais endroit quand on se déplace).
// Les 4 réglages sont partagés par tous les matériaux : changer de pièce = changer 4 valeurs.
// (02/12) Volume de sondes (lot 4) : une grille de points de mesure de la lumière dans la pièce
// (comme les « light probe volumes » d'Alyx). Chaque point garde la lumière reçue de chaque
// direction (4 nombres par couleur) ; entre deux points, la carte graphique mélange. Résultat :
// coins et fonds de pièce plus sombres, abords des fenêtres plus clairs. 4 textures 3D.
const sondeVide = () => {
  const t = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1);
  t.type = THREE.HalfFloatType;
  t.needsUpdate = true;
  return t;
};
const boiteReflet = {
  boiteMin: { value: new THREE.Vector3() }, boiteMax: { value: new THREE.Vector3() },
  boiteCentre: { value: new THREE.Vector3() }, boiteActive: { value: 0 },
  volumeActif: { value: 0 }, volumeMin: { value: new THREE.Vector3() }, volumeMax: { value: new THREE.Vector3(1, 1, 1) },
  volumeTaille: { value: new THREE.Vector3(1, 1, 1) },
  volumeSh0: { value: sondeVide() }, volumeSh1: { value: sondeVide() }, volumeSh2: { value: sondeVide() }, volumeSh3: { value: sondeVide() },
};
// Position de chaque point dans le monde, transmise au calcul du reflet.
THREE.ShaderChunk.common += '\n#ifdef USE_ENVMAP\nvarying vec3 vMondeBoite;\n#endif\n';
THREE.ShaderChunk.worldpos_vertex += '\n#ifdef USE_ENVMAP\nvMondeBoite = worldPosition.xyz;\n#endif\n';
{
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  const lecture = 'vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness );';
  if (!chunk.includes(lecture)) console.warn('Reflets en boîte : morceau de shader introuvable (version de three.js ?)');
  THREE.ShaderChunk.envmap_physical_pars_fragment = chunk.replace('#ifdef USE_ENVMAP', `#ifdef USE_ENVMAP
    uniform vec3 boiteMin; uniform vec3 boiteMax; uniform vec3 boiteCentre; uniform float boiteActive;
    // Où le rayon réfléchi touche-t-il les murs de la pièce ? Le reflet est lu dans cette direction
    // vue depuis le point de prise de vue, et non depuis l'infini.
    vec3 projeterBoite( vec3 direction, vec3 position ) {
      if ( boiteActive < 0.5 ) return direction;
      if ( any( lessThan( position, boiteMin - 0.1 ) ) || any( greaterThan( position, boiteMax + 0.1 ) ) ) return direction;
      vec3 sortie = max( ( boiteMax - position ) / direction, ( boiteMin - position ) / direction );
      float distanceMur = min( min( sortie.x, sortie.y ), sortie.z );
      return normalize( position + direction * distanceMur - boiteCentre );
    }
    uniform float volumeActif; uniform vec3 volumeMin; uniform vec3 volumeMax; uniform vec3 volumeTaille;
    uniform highp sampler3D volumeSh0; uniform highp sampler3D volumeSh1; uniform highp sampler3D volumeSh2; uniform highp sampler3D volumeSh3;
    // Lumière reçue par une surface orientée selon « normale », lue dans la grille de sondes
    // (harmoniques sphériques d'ordre 1, mêmes constantes que les sondes de three.js).
    bool lireVolume( vec3 position, vec3 normale, out vec3 lumiere ) {
      if ( volumeActif < 0.5 ) return false;
      if ( any( lessThan( position, boiteMin - 0.1 ) ) || any( greaterThan( position, boiteMax + 0.1 ) ) ) return false;
      vec3 c = clamp( ( position - volumeMin ) / max( volumeMax - volumeMin, vec3( 0.001 ) ), 0.0, 1.0 );
      vec3 t = ( c * ( volumeTaille - 1.0 ) + 0.5 ) / volumeTaille;
      vec3 s0 = texture( volumeSh0, t ).rgb, s1 = texture( volumeSh1, t ).rgb, s2 = texture( volumeSh2, t ).rgb, s3 = texture( volumeSh3, t ).rgb;
      lumiere = max( s0 * 0.886227 + 1.023328 * ( s1 * normale.y + s2 * normale.z + s3 * normale.x ), vec3( 0.0 ) );
      return true;
    }`).replace(lecture, 'reflectVec = projeterBoite( reflectVec, vMondeBoite );\n' + lecture)
    .replace('vec4 envMapColor = textureCubeUV( envMap, worldNormal, 1.0 );',
      'vec3 lumiereVolume;\n\t\t\tif ( lireVolume( vMondeBoite, worldNormal, lumiereVolume ) ) return lumiereVolume * envMapIntensity;\n\t\t\tvec4 envMapColor = textureCubeUV( envMap, worldNormal, 1.0 );');
}
// Chaque matériau reçoit les 4 réglages partagés à sa compilation (aucun n'a son propre onBeforeCompile).
THREE.Material.prototype.onBeforeCompile = function (shader) { Object.assign(shader.uniforms, boiteReflet); };

const lumiereCiel = new THREE.HemisphereLight('#f4f7ff', '#8a8572', 0.45);
scene.add(lumiereCiel);
// Soleil au sud-ouest (le nord est vers -Z).
const soleil = new THREE.DirectionalLight('#fff3df', 2.2);
soleil.position.set(CENTRE.x - 9, 14, CENTRE.z + 12);
soleil.target.position.copy(CENTRE);
soleil.castShadow = true;
soleil.shadow.mapSize.set(2048, 2048);
Object.assign(soleil.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 });
soleil.shadow.bias = -0.0005;
soleil.shadow.normalBias = 0.015; // (02/12) évite les rayures d'ombre sur les murs en biais
scene.add(soleil, soleil.target);
const lumiereInterieure = new THREE.PointLight('#fff1d6', 0, 9);
scene.add(lumiereInterieure);

// (02/12) Gazon : brins de plusieurs verts tirés au hasard, en relief léger, répétés tous
// les 2,5 m ; le jaune et le foncé cassent l'aspect « moquette » d'une couleur unie.
function texteGazon() {
  const taille = 512, couleurs = document.createElement('canvas'), relief = document.createElement('canvas');
  couleurs.width = couleurs.height = relief.width = relief.height = taille;
  const c = couleurs.getContext('2d'), r = relief.getContext('2d');
  c.fillStyle = '#6f8a4e'; c.fillRect(0, 0, taille, taille);
  r.fillStyle = '#808080'; r.fillRect(0, 0, taille, taille);
  let graine = 11;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const verts = ['#5d7a3f', '#7f9a55', '#8aa35e', '#4f6a35', '#9aab63', '#6c8748'];
  for (let k = 0; k < 26000; k++) {
    const x = hasard() * taille, y = hasard() * taille, longueur = 2 + hasard() * 5, angle = -Math.PI / 2 + (hasard() - 0.5) * 1.2;
    c.strokeStyle = verts[Math.floor(hasard() * verts.length)];
    c.globalAlpha = 0.55;
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(angle) * longueur, y + Math.sin(angle) * longueur); c.stroke();
    const n = 90 + Math.round(hasard() * 120);
    r.strokeStyle = `rgb(${n},${n},${n})`;
    r.beginPath(); r.moveTo(x, y); r.lineTo(x + Math.cos(angle) * longueur, y + Math.sin(angle) * longueur); r.stroke();
  }
  const preparer = (toile, enCouleur) => {
    const t = new THREE.CanvasTexture(toile);
    if (enCouleur) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = rendu.capabilities.getMaxAnisotropy();
    return t;
  };
  return { map: preparer(couleurs, true), bumpMap: preparer(relief, false) };
}
// (02/12) Enrobé de la rue, du parking et de l'allée : gravillons clairs et foncés.
function texteEnrobe() {
  const taille = 256, toile = document.createElement('canvas');
  toile.width = toile.height = taille;
  const c = toile.getContext('2d');
  c.fillStyle = '#808080'; c.fillRect(0, 0, taille, taille);
  let graine = 5;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 7000; k++) {
    const n = 60 + Math.round(hasard() * 140);
    c.fillStyle = `rgb(${n},${n},${n})`;
    c.fillRect(hasard() * taille, hasard() * taille, 1 + hasard() * 2, 1 + hasard() * 2);
  }
  const t = new THREE.CanvasTexture(toile);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = rendu.capabilities.getMaxAnisotropy();
  return t;
}
const texturesGazon = texteGazon(), grainEnrobe = texteEnrobe();
// Matière à motif répété tous les « pas » mètres (UV en mètres) ; repetition : UV de 0 à 1.
function materiauGazon(repetition) {
  const [map, bumpMap] = [texturesGazon.map, texturesGazon.bumpMap].map(t => { const c = t.clone(); c.repeat.set(repetition, repetition); c.needsUpdate = true; return c; });
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 1.5, roughness: 1 });
}
const sol = new THREE.Mesh(new THREE.CircleGeometry(60, 48), materiauGazon(48)); // disque de 120 m : un motif tous les 2,5 m
sol.rotation.x = -Math.PI / 2;
sol.position.set(CENTRE.x, -0.03, CENTRE.z);
sol.receiveShadow = true;
scene.add(sol);

// ---------- Jardin (plan de masse DPC02 au 1/150 + photos du 18/11) ----------
// Repère du plan : x vers l'est, y vers le nord (cm), origine au coin sud-ouest du garage ;
// le garage touche la limite ouest, la rue des Iris est à 5,20 m au sud de la maison.
// Terrain : 20,55 m sur la rue, 19,89 m au fond, 34,44 m à l'ouest, 33,22 m à l'est.
// (appelé plus bas, une fois « ajouter » et la liste des éléments prêts)
function construireJardin() {
  const P =(x, y) => new THREE.Vector2(M(x), M(y));
  const plaque = (pts, couleur, haut, phase) => {
    const forme = new THREE.Shape(pts.map(([x, y]) => P(x, y)));
    // (02/12) Pelouse : même gazon que le terrain autour (UV en mètres : un motif tous les 2,5 m) ;
    // rue, parking et allée : enrobé à gravillons, teinte d'origine conservée.
    const enrobe = () => {
      const bumpMap = grainEnrobe.clone(); bumpMap.repeat.set(1.5, 1.5); bumpMap.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ color: couleur, bumpMap, bumpScale: 0.8, roughness: 0.95 });
    };
    const materiau = couleur === '#6f8c4c' ? materiauGazon(0.4) : ['#38393c', '#2c2c2e'].includes(couleur) ? enrobe() : new THREE.MeshLambertMaterial({ color: couleur });
    const m = new THREE.Mesh(new THREE.ShapeGeometry(forme), materiau);
    m.rotation.x = -Math.PI / 2;
    m.position.y = haut; // la rotation envoie déjà le y du plan vers -Z
    m.material.side = THREE.DoubleSide;
    m.castShadow = false; m.receiveShadow = true;
    m.userData.phase = phase; scene.add(m); elements.push(m);
  };
  const boite = (x0, y0, x1, y1, h, z0, couleur, phase, rugueux = 0.9) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(M(Math.abs(x1 - x0)), M(h), M(Math.abs(y1 - y0))),
      new THREE.MeshStandardMaterial({ color: couleur, roughness: rugueux }));
    m.position.set(M((x0 + x1) / 2), M(z0 + h / 2), -M((y0 + y1) / 2));
    return ajouter(m, phase);
  };
  // (02/12) Feuillage : boule bosselée (sommets déplacés au hasard, mais toujours de la même
  // façon), lisse et non plus à facettes, avec une texture de feuilles en relief.
  const texteFeuilles = () => {
    const taille = 256, couleurs = document.createElement('canvas');
    couleurs.width = couleurs.height = taille;
    const c = couleurs.getContext('2d');
    // Clair (la texture assombrit la couleur de la touffe au plus de moitié, dans les creux).
    c.fillStyle = '#c4c4c4'; c.fillRect(0, 0, taille, taille);
    let graine = 17;
    const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 2600; k++) {
      const n = 110 + Math.round(hasard() * 145);
      c.fillStyle = `rgb(${n},${n},${n})`;
      c.beginPath();
      c.ellipse(hasard() * taille, hasard() * taille, 2 + hasard() * 3, 1 + hasard() * 2, hasard() * 3.1, 0, 6.3);
      c.fill();
    }
    const t = new THREE.CanvasTexture(couleurs);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(12, 6); // feuilles de 5 à 10 cm sur une cime de 3 m
    return t;
  };
  const grainFeuilles = texteFeuilles();
  const geometrieTouffe = (() => {
    const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Bosses : somme de sinus selon la position (déterministe, donc identique partout).
      const bosse = 0.12 * Math.sin(v.x * 5.1 + v.y * 3.7) + 0.08 * Math.sin(v.z * 7.3 - v.x * 4.1) + 0.05 * Math.sin(v.y * 11.0 + v.z * 9.0);
      v.multiplyScalar(1 + bosse);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    // (Claude, 28/12/2026) Les triangles ne partagent pas leurs points : sans moyenne, la touffe a des facettes de rocher.
    // On additionne donc les directions des points placés au même endroit, puis chacun reprend la moyenne.
    const normales = g.attributes.normal, sommes = new Map(); // une somme par endroit, comme un tableau associatif WinDev
    const cleDuPoint = i => [p.getX(i), p.getY(i), p.getZ(i)].map(valeur => Math.round(valeur * 1000)).join('|'); // endroit arrondi au millième
    for (let i = 0; i < p.count; i++) { const cle = cleDuPoint(i); sommes.set(cle, (sommes.get(cle) ?? new THREE.Vector3()).add(new THREE.Vector3().fromBufferAttribute(normales, i))); }
    for (let i = 0; i < p.count; i++) { const moyenne = sommes.get(cleDuPoint(i)).clone().normalize(); normales.setXYZ(i, moyenne.x, moyenne.y, moyenne.z); }
    return g;
  })();
  const materiauFeuillage = couleur => new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.95, bumpMap: grainFeuilles, bumpScale: 3, map: grainFeuilles.clone() });
  // Haie : suite de touffes (sphères aplaties) le long d'un segment, hauteur un peu irrégulière.
  const matHaie = materiauFeuillage('#4e6e3e');
  const haie = (x0, y0, x1, y1, h, ep, phase, clairsemee = false) => {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(L / 110));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, hk = h * (0.85 + 0.3 * ((k * 37) % 7) / 7);
      if (clairsemee && k % 3 === 1) continue;
      const m = new THREE.Mesh(geometrieTouffe, clairsemee ? matHaieTaillee : matHaie);
      m.scale.set(M(Math.max(ep, L / n * 0.6)), M(hk / 2), M(ep));
      m.position.set(M(x0 + (x1 - x0) * t), M(hk / 2), -M(y0 + (y1 - y0) * t));
      m.rotation.y = -Math.atan2(y1 - y0, x1 - x0);
      ajouter(m, phase);
    }
  };
  const matHaieTaillee = materiauFeuillage('#7d6a50');
  // (Claude, 28/12/2026) Buisson d'hiver, d'après les photos du matin : des branches nues et des feuilles brunes une par une.
  // Tout tient en deux ordres de dessin (InstancedMesh : une forme répétée), donc plus léger que les touffes pleines.
  const buisson = (x0, y0, x1, y1, haut, demiEpaisseur, nombreFeuilles, phase) => {
    let graine = 11 + Math.round(x0); // toujours le même dessin d'un chargement à l'autre
    const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647; // nombre entre 0 et 1
    const longueur = Math.hypot(x1 - x0, y1 - y0), nombreBranches = Math.round(longueur / 7); // une tige tous les 7 cm
    const branches = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.004, 0.011, 1, 5), new THREE.MeshStandardMaterial({ color: '#5d4c3b', roughness: 1 }), nombreBranches);
    const feuille = new THREE.CircleGeometry(0.036, 5); feuille.scale(1, 0.62, 1); // feuille ovale de 7 cm sur 4,5
    const feuilles = new THREE.InstancedMesh(feuille, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide }), nombreFeuilles);
    const place = new THREE.Object3D(), teinte = new THREE.Color(), tiges = [], vertical = new THREE.Vector3(0, 1, 0); // objets de travail
    for (let k = 0; k < nombreBranches; k++) {
      const part = hasard(), pied = new THREE.Vector3(M(x0 + (x1 - x0) * part), 0, -M(y0 + (y1 - y0) * part)); // pied au hasard sur la ligne
      const bout = pied.clone().add(new THREE.Vector3(M((hasard() - 0.5) * 2 * demiEpaisseur), M(haut * (0.7 + 0.4 * hasard())), M((hasard() - 0.5) * 2 * demiEpaisseur))); // elle part en biais
      place.position.copy(pied).add(bout).multiplyScalar(0.5); place.quaternion.setFromUnitVectors(vertical, bout.clone().sub(pied).normalize()); place.scale.set(1, bout.distanceTo(pied), 1); place.updateMatrix();
      branches.setMatrixAt(k, place.matrix); tiges.push([pied, bout]);
    }
    for (let k = 0; k < nombreFeuilles; k++) {
      const [pied, bout] = tiges[k % nombreBranches]; // chaque tige reçoit sa part de feuilles
      place.position.lerpVectors(pied, bout, 0.12 + 0.83 * hasard()); // jamais au ras du sol, peu tout en haut
      place.position.x += (hasard() - 0.5) * 0.26; place.position.y += (hasard() - 0.5) * 0.12; place.position.z += (hasard() - 0.5) * 0.26; // les petits rameaux
      place.rotation.set(hasard() * 6.3, hasard() * 6.3, hasard() * 6.3); place.scale.setScalar(0.7 + 0.7 * hasard()); place.updateMatrix();
      feuilles.setMatrixAt(k, place.matrix);
      feuilles.setColorAt(k, hasard() < 0.22 ? teinte.setRGB(0.10, 0.17, 0.06) : teinte.setRGB(0.20 + 0.12 * hasard(), 0.105 + 0.05 * hasard(), 0.05)); // une sur cinq encore verte
    }
    // (Claude, 29/12/2026) On mesure la vraie taille du buisson : three.js ne le dessine plus quand il est hors champ (dans le salon : 265 000 triangles par image au lieu de 396 000).
    branches.computeBoundingSphere(); feuilles.computeBoundingSphere(); // une sphère autour de toutes les tiges, une autour de toutes les feuilles
    ajouter(branches, phase); ajouter(feuilles, phase);
  };
  const arbre = (x, y, hTronc, rTronc, hCime, rCime, couleur, phase) => {
    const tronc = new THREE.Mesh(new THREE.CylinderGeometry(M(rTronc * 0.8), M(rTronc), M(hTronc), 8),
      new THREE.MeshStandardMaterial({ color: '#6e5e4c', roughness: 1 }));
    tronc.position.set(M(x), M(hTronc / 2), -M(y));
    ajouter(tronc, phase);
    // (02/12) Cime : une grosse touffe et quatre plus petites autour (silhouette moins ronde),
    // teinte légèrement variée d'une touffe à l'autre.
    const feuillage = materiauFeuillage(couleur);
    const autour = [[0, 0, 0, 1], [0.45, 0.15, 0.1, 0.62], [-0.4, 0.05, 0.3, 0.6], [0.1, 0.3, -0.45, 0.58], [-0.15, -0.25, -0.2, 0.55]];
    for (const [dx, dy, dz, taille] of autour) {
      const cime = new THREE.Mesh(geometrieTouffe, feuillage);
      cime.scale.set(M(rCime) * taille, M(hCime / 2) * taille, M(rCime) * taille);
      cime.position.set(M(x) + M(rCime) * dx, M(hTronc + hCime / 2 - 20) + M(hCime / 2) * dy, -M(y) + M(rCime) * dz);
      cime.rotation.y = dx * 7;
      ajouter(cime, phase);
    }
  };

  // Sol : rue, pelouse de la parcelle, puis devant la maison (dit par Yoann le 18/11) : deux
  // places de parking face au garage, une petite haie, et l'allée bordée de pavés qui monte à
  // la porte ; pelouse à droite. Tout reste sous le niveau des sols des pièces (y = 0).
  // (Claude, 28/12/2026) Rue refaite d'après les photos du matin de Yoann et les mesures de l'IGN (les mêmes que dans
  // Morta Drive) : chaussée de 4,80 m et non 7,80 m, trottoir en enrobé devant la parcelle, bordures des deux côtés.
  const axeRue = [[-1500, -880], [-500, -868], [500, -845], [1250, -835], [2000, -790], [3000, -742], [3500, -718]]; // milieu de la chaussée (x, y)
  const bordRue = ecart => axeRue.map(([x, y]) => [x, y + ecart]); // ligne parallèle au milieu
  plaque([...bordRue(240), ...bordRue(-240).reverse()], '#38393c', -0.018); // chaussée
  plaque([[-1500, -518], [3500, -518], ...bordRue(240).reverse()], '#2c2c2e', -0.017); // trottoir, de la rue à la limite du terrain
  // Bordure en béton : un élément droit par morceau de rue.
  const bordure = (ecart, haut, x0 = -1500, x1 = 3500) => {
    for (let k = 1; k < axeRue.length; k++) {
      const [ax, ay] = axeRue[k - 1], [bx, by] = axeRue[k], debut = Math.max(ax, x0), fin = Math.min(bx, x1); // partie demandée de ce morceau
      if (fin <= debut) continue;
      const y = x => ay + (by - ay) * (x - ax) / (bx - ax) + ecart, longueur = Math.hypot(fin - debut, y(fin) - y(debut)); // règle de trois entre les deux bouts
      const element = new THREE.Mesh(new THREE.BoxGeometry(M(longueur), M(haut + 4), M(15)), new THREE.MeshStandardMaterial({ color: '#a8a498', roughness: 0.95 })); // béton de 15 cm de large
      element.position.set(M((debut + fin) / 2), M(haut / 2 - 4), -M((y(debut) + y(fin)) / 2));
      element.rotation.y = Math.atan2(y(fin) - y(debut), fin - debut); // suit la rue
      ajouter(element);
    }
  };
  bordure(247, 3); // côté maison : à fleur, on roule dessus
  bordure(-247, 12, -1500, 800); bordure(-247, 12, 1250, 3500); // en face : relevée, sauf devant l'entrée du voisin
  bordure(-247, 3, 800, 1250); // entrée du voisin : abaissée
  plaque([[0, -520], [2055, -520], [1994, 2802], [0, 2924]], '#6f8c4c', -0.016);
  plaque([[0, -520], [500, -520], [500, 145], [0, 145]], '#2c2c2e', -0.013);           // parking
  // (Claude, 28/12/2026) Allée plus étroite, mesurée par Yoann : 1,10 m entre les pavés, 1,34 m avec eux.
  plaque([[695, -520], [805, -520], [805, 0], [695, 0]], '#2c2c2e', -0.013);            // allée
  plaque([[336, -60], [580, -60], [580, 0], [336, 0]], '#2c2c2e', -0.013);              // bande devant la cuisine
  // Bordures en pavés clairs de chaque côté de l'allée (photos de l'entrée).
  // (Claude, 28/12/2026) Un pavé tous les 22 cm, à peine décalés et de deux teintes, comme sur la photo.
  for (let y = -500, k = 0; y < -20; y += 22, k++) for (const x of [689, 811]) boite(x - 6 + (k % 3 - 1) * 0.4, y, x + 6 + (k % 3 - 1) * 0.4, y + 20, 5, -1.5, k % 3 ? '#cfc6b4' : '#bdb3a1');
  // Petite haie entre le parking et l'allée : taillée depuis peu (photo de l'entrée).
  haie(600, -500, 600, -90, 120, 55, 'avant');
  buisson(600, -330, 600, -120, 115, 45, 1400, 'apres'); // (Claude, 28/12/2026) il reste un buisson, à droite de l'allée en sortant
  // (Claude, 28/12/2026) Boîte aux lettres grise sur son pied, coffret et panneau au bord du trottoir (photos du matin).
  boite(703, -462, 707, -458, 84, 0, '#4a4d52', undefined, 0.6); boite(687, -474, 723, -446, 28, 84, '#8b9096', undefined, 0.5); // pied, puis boîte
  boite(1108, -470, 1152, -440, 120, 0, '#d8d5cb', undefined, 0.8); // coffret clair
  // Poteau en béton et ses fils, côté pair ; lampadaire vert en face.
  boite(4640, -1060, 4660, -1040, 900, 0, '#a59d90'); boite(-2760, -1260, -2740, -1240, 900, 0, '#a59d90'); // deux poteaux de 9 m
  for (const ecart of [-35, 0, 35]) { // trois fils tendus entre les deux poteaux, avec leur ventre
    const points = []; for (let k = 0; k <= 24; k++) { const t = k / 24; points.push(new THREE.Vector3(M(-2750 + 7400 * t), M(880 - 70 * 4 * t * (1 - t)), M(1250 - 200 * t + ecart))); } // un point tous les 3 m
    ajouter(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.012, 4), new THREE.MeshStandardMaterial({ color: '#2b2b2b' })), undefined, false);
  }
  for (const [x, y] of [[2396, -1136], [-1200, -1195]]) { boite(x - 5, y - 5, x + 5, y + 5, 600, 0, '#2f4a3c', undefined, 0.6); boite(x - 6, y, x + 6, y + 70, 9, 592, '#2f4a3c', undefined, 0.6); } // mât, puis crosse vers la rue

  // Grillage rigide (panneaux soudés, poteaux métal) à gauche de la porte du garage, le long de
  // la limite ouest jusqu'à la rue (Yoann, 18/11). Hauteur 1,50 m et teinte anthracite supposées.
  {
    const toile = document.createElement('canvas');
    toile.width = toile.height = 64;
    const gc = toile.getContext('2d');
    gc.strokeStyle = '#fff'; gc.lineWidth = 3;
    for (let k = 0; k <= 64; k += 16) { gc.beginPath(); gc.moveTo(k, 0); gc.lineTo(k, 64); gc.stroke(); }
    gc.beginPath(); gc.moveTo(0, 1); gc.lineTo(64, 1); gc.stroke();
    const maille = new THREE.CanvasTexture(toile);
    maille.wrapS = maille.wrapT = THREE.RepeatWrapping;
    const [y0, y1, hg] = [-515, 145, 150];
    maille.repeat.set((y1 - y0) / 20, hg / 20);
    const panneau = new THREE.Mesh(new THREE.PlaneGeometry(M(y1 - y0), M(hg)),
      new THREE.MeshStandardMaterial({ color: '#3c4044', alphaMap: maille, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }));
    panneau.rotation.y = Math.PI / 2;
    panneau.position.set(M(-4), M(hg / 2 + 3), -M((y0 + y1) / 2));
    ajouter(panneau);
    for (let y = y0; y <= y1; y += (y1 - y0) / Math.ceil((y1 - y0) / 250)) boite(-7, y - 3, -1, y + 3, hg + 8, 0, '#2f3235', undefined, 0.5);
  }

  // Haies de limite : ouest (derrière le garage), fond (nord), est.
  haie(-40, 800, -40, 2900, 260, 140);
  haie(0, 2950, 1994, 2830, 320, 160);
  haie(2030, 2780, 2050, 250, 260, 150);
  // À droite de la maison : la haie continue de la rue jusqu'au petit mur (Yoann, 18/11).
  haie(2035, -480, 2035, 110, 200, 110);
  // Haie sur la rue, devant la pelouse : complète avant les travaux ; commencée à tailler
  // (le 18/11) pour laisser passer les engins de chantier.
  haie(900, -470, 2030, -470, 170, 90, 'avant');
  // (Claude, 28/12/2026) Aujourd'hui : un gros massif non taillé à gauche de l'allée en sortant, le reste coupé bas.
  buisson(915, -318, 1100, -318, 245, 60, 4200, 'apres'); // charme : feuilles brunes en hiver
  buisson(1150, -335, 2030, -335, 125, 45, 5200, 'apres');
  // Petit mur (claustra gris) côté est, entre le pignon et la limite, avec un portillon côté
  // maison (photos du pignon et du passage). Il sera déposé pendant les travaux puis remis :
  // on le laisse dans les deux phases.
  boite(1700, 120, 1990, 126, 180, 0, '#6d6a66', undefined, 0.8);
  boite(1578, 120, 1600, 126, 180, 0, '#3f3d3b', undefined, 0.8);           // poteau
  boite(1600, 121, 1696, 125, 170, 5, '#7c7873', undefined, 0.8);           // portillon
  boite(1696, 120, 1700, 126, 180, 0, '#3f3d3b', undefined, 0.8);           // poteau
  for (let x = 1610; x < 1690; x += 12) boite(x, 119.5, x + 2, 120.5, 160, 10, '#5d5a56'); // lames
  boite(1990, 120, 2010, 126, 180, 0, '#3f3d3b', undefined, 0.8);           // poteau de limite

  // Terrasse en bois contre la façade nord (photos du 18/11) : complète avant les travaux ;
  // aujourd'hui démontée, seules restent les lambourdes. Après : l'extension prend sa place.
  boite(330, 930, 1180, 1300, 6, 0, '#8a7a66', 'avant', 0.95);
  boite(0, 791, 330, 900, 6, 0, '#8a7a66', undefined, 0.95);
  for (let x = 950; x <= 1180; x += 60) boite(x - 4, 1000, x + 4, 1300, 5, 0, '#7b6a55', 'apres');

  // Arbres. Olivier : avant, à droite de la terrasse (terre nue sur la photo), plus touffu ;
  // après, replanté à gauche, taillé.
  arbre(1260, 1180, 140, 12, 300, 210, '#8c9a78', 'avant');
  arbre(380, 1700, 110, 8, 160, 90, '#8c9a78', 'apres');
  arbre(1150, 2050, 170, 14, 380, 300, '#5f6f45');   // pommier au milieu de la pelouse
  arbre(820, 2480, 160, 13, 360, 260, '#66704a');    // fruitier près de la bâche
  arbre(250, 2750, 250, 20, 650, 380, '#4f5a3a');    // grands arbres du fond
  arbre(1700, 2700, 280, 22, 700, 420, '#55603e');
  // Abri de jardin blanc au fond, à droite.
  boite(1350, 2620, 1600, 2820, 220, 0, '#e7ebe8', undefined, 0.85);
}

// (02/12) Grain très léger sur les murs peints (bumpMap du crépi, défini plus bas, posé au
// chargement) : un mur réel n'est jamais parfaitement lisse sous une lumière rasante.
const matMur = new THREE.MeshStandardMaterial({ color: '#f1ede6', roughness: 0.92, bumpScale: 0.08 });
const matPlafond = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 1, side: THREE.DoubleSide });
// (Claude, 17/12/2026) Remarque de Yoann et Sophie : les plafonds sont blancs dans la maison,
// mais la maquette les montrait gris foncé, presque bleus (ils ne reçoivent que la lumière
// renvoyée par le sol). Un peu de clarté propre, de la même teinte, les garde blancs à l'œil.
matPlafond.emissive.set('#fbfaf7'); // même blanc que la peinture : on éclaircit sans teinter
matPlafond.emissiveIntensity = 0.3; // part de clarté propre (0 = aucune), réglée à l'œil sur une vue du séjour
// (02/12) Reflet du ciel atténué : à pleine force, les vitres paraissaient laiteuses.
const matVitre = new THREE.MeshStandardMaterial({ color: '#a9cbe0', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, envMapIntensity: 0.35 });
const matPorteGarage = new THREE.MeshStandardMaterial({ color: '#f2f1ec', roughness: 0.6 });
const matRainure = new THREE.MeshStandardMaterial({ color: '#c9c7c0', roughness: 0.7 });
// Menuiseries blanches (matMenuiserie, plus bas) : alu RAL 9016 blanc satiné d'après le devis
// Probemat 2603011 (baies 3 et 2 vantaux, portes-fenêtres 790 à 1 vantail).
let voirFenetres = true; // bouton « Fenêtres »
let voirMeubles = true;  // bouton « Meubles » : cacher tous les meubles pour mieux voir le reste
const vitresCliquables = []; // vitres des fenêtres et baies : un clic ouvre leur fiche (devis)

// Chaque élément garde sa phase pour le bouton Avant / Après.
const elements = [];
const obstacles = []; // rectangles au sol : { cx, cz, angle, hl, he, phase, niveau (0 = RDC, 1 = étage) }
let infoEscalier = null; // géométrie de l'escalier, pour monter en visite
const BASE_ETAGE = etage ? M(etage.niveau) : 0;

function ajouter(mesh, phase, ombre = true) {
  mesh.castShadow = ombre;
  mesh.receiveShadow = true;
  mesh.userData.phase = phase;
  scene.add(mesh);
  elements.push(mesh);
  return mesh;
}
construireJardin();

// ---------- Murs ----------

const piecesDeMur = [];

// Crépi extérieur : blanc cassé (Street View de 2008 : même teinte que la porte de
// garage blanche, à l'ombre) ; l'extension prend la même teinte. Grain fin en relief.
function texteCrepi() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  let graine = 3;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 9000; k++) {
    const n = 90 + Math.round(hasard() * 90);
    g.fillStyle = `rgba(${n},${n},${n},0.5)`;
    const r = 0.6 + hasard() * 1.6;
    g.beginPath(); g.arc(hasard() * 256, hasard() * 256, r, 0, 6.3); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const grainCrepi = texteCrepi();
// (02/12) Vraies textures photo (ambientCG, licence CC0 : libres, même en usage commercial),
// dossier textures/ : seulement le relief (« normales ») et la brillance, la couleur reste celle
// choisie dans la maquette. Chargées une fois, partagées par tous les matériaux.
const chargeurTextures = new THREE.TextureLoader();
const texturesPhoto = {};
function texturePhoto(nom, repetition = 1) {
  const cle = `${nom}|${repetition}`;
  if (texturesPhoto[cle]) return texturesPhoto[cle];
  const t = chargeurTextures.load(`textures/${nom}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repetition, repetition);
  t.anisotropy = 8; // reste net vu en biais (sol, murs le long d'un couloir)
  return (texturesPhoto[cle] = t);
}
// Murs intérieurs : enduit peint, relief très léger (une image = 50 cm, voir uvEchelle).
matMur.bumpMap = null;
matMur.normalMap = texturePhoto('platre-normale');
matMur.normalScale.set(0.22, 0.22);
// Plafond : mêmes UV en mètres que les sols, donc 2 images par mètre.
matPlafond.normalMap = texturePhoto('platre-normale', 2);
matPlafond.normalScale.set(0.15, 0.15);
// Photos du 18/11 : enduit blanc crème (plus clair et plus chaud qu'avant, qui ressortait gris à
// l'ombre), volets et portes gris anthracite, ardoise foncée.
// emissive : un peu de lumière propre, sinon l'enduit à l'ombre vire au beige.
const matCrepi = new THREE.MeshStandardMaterial({ color: '#fbf5ea', emissive: '#5c574d', roughness: 0.95, bumpMap: grainCrepi, bumpScale: 0.6 });
const matCrepiPignon = new THREE.MeshStandardMaterial({ color: '#fbf5ea', emissive: '#5c574d', roughness: 0.95, side: THREE.DoubleSide });
// Ardoise : 1 m de toit = 5 rangs de 20 cm de pureau, ardoises de 25 cm décalées d'un rang à
// l'autre, gris-bleu un peu varié, joints sombres.
function texteArdoise() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2e33';
  g.fillRect(0, 0, 256, 256);
  let graine = 7;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const rang = 256 / 5, larg = 256 / 4;
  for (let r = 0; r < 5; r++) {
    for (let k = -1; k < 5; k++) {
      const x = k * larg + (r % 2) * larg / 2, v = 62 + Math.round(hasard() * 18);
      g.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
      g.fillRect(x + 1.5, r * rang + 1.5, larg - 3, rang - 2.5);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const matArdoise = new THREE.MeshStandardMaterial({ color: '#ffffff', map: texteArdoise(), roughness: 0.7, side: THREE.DoubleSide });
const matVolet = new THREE.MeshStandardMaterial({ color: '#4b545e', roughness: 0.6 });
// (Claude, 28/12/2026) Creux entre deux lames de volet ; appuis de fenêtre et gouttières, clairs sur la photo de la façade.
const matRainureVolet = new THREE.MeshStandardMaterial({ color: '#262b31', roughness: 0.8 }), matAppui = new THREE.MeshStandardMaterial({ color: '#ece6d8', roughness: 0.85 }), matGouttiere = new THREE.MeshStandardMaterial({ color: '#f3f2ee', roughness: 0.45 });
const peintures = {};
// (02/12) Relief d'enduit photo, comme les murs (et non plus le grain dessiné).
const materiauPeinture = couleur => (peintures[couleur] ??= new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.92, normalMap: texturePhoto('platre-normale'), normalScale: new THREE.Vector2(0.22, 0.22) }));
// UV d'une boîte à l'échelle réelle (une image = « echelle » mètres), sans rotation.
function uvEchelle(geo, l, h, p, echelle) {
  const uv = geo.attributes.uv, tailles = [[p, h], [p, h], [l, p], [l, p], [l, h], [l, h]];
  for (let f = 0; f < 6; f++) for (let k = f * 4; k < f * 4 + 4; k++) {
    uv.setXY(k, uv.getX(k) * tailles[f][0] / echelle, uv.getY(k) * tailles[f][1] / echelle);
  }
  uv.needsUpdate = true;
}

function construireMur(m) {
  const [ax, ay] = m.a, [bx, by] = m.b;
  const longueur = Math.hypot(bx - ax, by - ay);
  const angle = Math.atan2(by - ay, bx - ax);
  const ux = (bx - ax) / longueur, uy = (by - ay) / longueur;
  const ep = M(m.ep);
  const ouvertures = (m.ouvertures || []).slice().sort((a, b) => a.pos - b.pos);

  // Face extérieure : celle dont le côté ne tombe dans aucune pièce (l'autre, si).
  // La face +Z locale de la boîte regarde vers (uy, -ux) dans le plan.
  // Testé en plusieurs points le long du mur (le milieu peut tomber sur un placard).
  const d = m.ep / 2 + 20;
  const dansUnePiece = (x, y) => pieces.some(p => (!p.phase || !m.phase || p.phase === m.phase) && dans(p.poly, x, y));
  let plus = 0, moins = 0;
  for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
    const p1 = dansUnePiece(px + uy * d, py - ux * d), p2 = dansUnePiece(px - uy * d, py + ux * d);
    if (p1 && !p2) plus++;
    if (p2 && !p1) moins++;
  }
  const faceExterieure = plus === moins ? -1 : plus > moins ? 5 : 4;

  // Peinture : une fine couche posée 3 mm devant chaque face qui donne sur une pièce
  // peinte (pièce.peinture, ou pièce.peintureMurs[id du mur]), limitée à la portion du
  // mur qui borde vraiment la pièce. Elle a la phase de la pièce (couleurs « après »).
  const peindre = (s, e, z0, z1) => {
    for (const cote of [1, -1]) {
      const nx = uy * cote, ny = -ux * cote, ecart = m.ep / 2 + 10;
      for (const p of pieces) {
        if (!p.peinture || (p.phase && m.phase && p.phase !== m.phase)) continue;
        const couleur = p.peintureMurs?.[m.id] || p.peinture;
        // Portions du mur (pas de 5 cm) dont le devant tombe dans la pièce.
        let debut = null;
        for (let u = s; u <= e + 0.01; u += Math.min(5, Math.max(e - s, 0.5))) {
          const ici = u <= e && dans(p.poly, ax + ux * u + nx * ecart, ay + uy * u + ny * ecart);
          if (ici && debut === null) debut = u;
          if ((!ici || u + 5 > e + 0.01) && debut !== null) {
            const fin = ici ? e : Math.min(e, u);
            if (fin - debut > 1) {
              // Face de mur repeinte à la bombe en VR (lot 2) : clé stable mur|pièce|phase|côté.
              const cle = `${m.id}|${p.nom}|${p.phase || ''}|${cote}`;
              const couche = new THREE.Mesh(new THREE.PlaneGeometry(M(fin - debut), z1 - z0), materiauPeinture(peinturesVR[cle] || couleur));
              couche.userData.peinture = { cle, origine: couleur };
              couchesVR.push(couche);
              const mil = (debut + fin) / 2, d = m.ep / 2 + 0.3;
              couche.position.set(M(ax + ux * mil + nx * d), (z0 + z1) / 2, -M(ay + uy * mil + ny * d));
              couche.rotation.y = angle + (cote === 1 ? 0 : Math.PI);
              if (p.peintureMurs?.[m.id]) couchesPeintes.push({ mur: m.id, piece: p, mesh: couche, couleur, base: p.peinture });
              ajouter(couche, p.phase || m.phase, false);
            }
            debut = null;
          }
        }
      }
    }
  };

  // Un pavé du mur entre s et e (cm, le long du mur), de z0 à z1 (m).
  const pave = (s, e, z0, z1, materiau = matMur, bloque = true) => {
    if (e - s < 0.5 || z1 - z0 < 0.005) return;
    const geo = new THREE.BoxGeometry(M(e - s), z1 - z0, materiau === matVitre ? 0.02 : ep);
    let mat = materiau;
    if (materiau === matMur && faceExterieure >= 0) {
      // Crépi sur la seule face extérieure, grain à l'échelle réelle.
      mat = [matMur, matMur, matMur, matMur, matMur, matMur];
      mat[faceExterieure] = matCrepi;
      uvEchelle(geo, M(e - s), z1 - z0, ep, 0.5);
    }
    const mesh = new THREE.Mesh(geo, mat);
    const milieu = (s + e) / 2;
    mesh.position.set(M(ax + ux * milieu), (z0 + z1) / 2, -M(ay + uy * milieu));
    mesh.rotation.y = angle;
    ajouter(mesh, m.phase, materiau !== matVitre);
    if (materiau === matMur) peindre(s, e, z0, z1);
    if (materiau !== matVitre) piecesDeMur.push(mesh); // pour cacher les cotes derrière un mur
    // Bloque la marche s'il occupe la hauteur d'une personne.
    if (bloque && z0 < 1.2 && z1 > 0.3) obstacles.push({ cx: mesh.position.x, cz: mesh.position.z, angle, hl: M(e - s) / 2, he: Math.max(ep, 0.06) / 2, phase: m.phase });
    return mesh;
  };

  // Menuiserie d'une fenêtre ou d'une baie : dormant de 6 cm et montants entre vantaux,
  // dans le plan de la vitre. Bouton « Fenêtres » pour les afficher ou les masquer.
  // Vantaux : ceux de l'ouverture (o.vantaux, d'après les devis) ; sinon 1 si la fenêtre fait
  // 80 cm ou moins, 2 au-delà ; une baie de 2,50 m et plus en a 3.
  const menuiserie = (s, e, o) => {
    const z0 = o.allege, z1 = o.haut, c = 6;
    const barre = (a, b, h0, h1) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(M(b - a), M(h1 - h0), 0.07), matMenuiserie);
      const mil = (a + b) / 2;
      mesh.position.set(M(ax + ux * mil), M((h0 + h1) / 2), -M(ay + uy * mil));
      mesh.rotation.y = angle;
      mesh.userData.menuiserie = true;
      ajouter(mesh, m.phase, false);
    };
    barre(s, e, z0, z0 + c); barre(s, e, z1 - c, z1);
    barre(s, s + c, z0, z1); barre(e - c, e, z0, z1);
    const n = o.vantaux || (o.type === 'baie' ? (o.largeur >= 250 ? 3 : 2) : o.largeur > 80 ? 2 : 1);
    // (04/12) Baie coulissante : les montants sont portés par les vantaux mobiles (bloc « Baies coulissantes »).
    if (!estCoulissant(o)) for (let k = 1; k < n; k++) { const x = s + (e - s) * k / n; barre(x - 4, x + 4, z0, z1); }
  };

  // Porte extérieure fermée, dans le plan du mur (photos du 18/11) : porte de garage blanche
  // coulissante latérale de 2007 (lames verticales étroites d'environ 12 cm, poignée), ou porte pleine
  // gris anthracite (entrée, garage côté jardin).
  const porteExterieure = (s, e, o) => {
    const garage = o.panneau === 'garage';
    const plaque = (a, b, h0, h1, mat, ep = 0.04) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(M(b - a), M(h1 - h0), ep), mat);
      const mil = (a + b) / 2;
      mesh.position.set(M(ax + ux * mil), M((h0 + h1) / 2), -M(ay + uy * mil));
      mesh.rotation.y = angle;
      ajouter(mesh, m.phase, false);
    };
    plaque(s, e, 0, o.haut, garage ? matPorteGarage : matVolet);
    if (garage) {
      const n = Math.round((e - s) / 12); // lames étroites, porte « à l'ancienne » (Yoann, 18/11)
      for (let k = 1; k < n; k++) { const x = s + (e - s) * k / n; plaque(x - 0.6, x + 0.6, 2, o.haut - 2, matRainure, 0.05); }
      // Poignée à gauche vue de dehors, serrure à clé dessous (Yoann, 18/11).
      plaque(s + 18, s + 30, 98, 104, matRainure, 0.07);
      plaque(s + 22.5, s + 25.5, 90, 93, matVolet, 0.075);
    }
  };

  let curseur = 0;
  for (const o of ouvertures) {
    pave(curseur, o.pos, 0, H);
    const s = o.pos, e = o.pos + o.largeur;
    if (o.allege > 0) pave(s, e, 0, M(o.allege));
    if (o.type === 'fenetre' || o.type === 'baie') {
      const vitre = pave(s, e, M(o.allege), M(o.haut), matVitre, true);
      if (vitre) { vitre.userData.ouverture = o; vitresCliquables.push(vitre); } // fiche au clic
      menuiserie(s, e, o);
      // (Débattement des portes ouvrantes : simulateur de portes, plus bas.)
    }
    // (Claude, 29/12/2026) Verre dépoli = porte JELD-WEN : ici le cadre fixe seulement, le vantail est dans le simulateur de portes.
    if (o.type === 'porte' && o.vitree) (o.depoli ? cadreGrandJour : porteVitree)(m, o, angle, ux, uy);
    if (o.type === 'porte' && o.panneau) porteExterieure(s, e, o);
    if (o.type === 'arche') arche(m, o, angle, ux, uy, ep);
    else pave(s, e, M(o.haut), H, matMur, false);
    curseur = e;
  }
  pave(curseur, longueur, 0, H);

  // Volets ouverts contre la façade, de part et d'autre des fenêtres extérieures.
  if (faceExterieure < 0) return;
  const sens = faceExterieure === 4 ? 1 : -1; // vers l'extérieur : (uy, -ux) * sens
  const decal = M(m.ep) / 2 + 0.025;
  for (const o of ouvertures) {
    if (o.type !== 'fenetre' || o.volet === false) continue; // volet: false = pas de volet
    const hv = M(o.haut - o.allege), lv = M(o.largeur / 2);
    for (const centre of [o.pos - o.largeur / 4, o.pos + o.largeur + o.largeur / 4]) {
      const volet = new THREE.Mesh(new THREE.BoxGeometry(lv, hv, 0.03), matVolet);
      volet.position.set(M(ax + ux * centre) + uy * sens * decal, M(o.allege) + hv / 2, -(M(ay + uy * centre) - ux * sens * decal));
      volet.rotation.y = angle;
      ajouter(volet, m.phase, true);
      // (Claude, 28/12/2026) Photo de la façade : volets en lames verticales, tenus par deux barres. Rainures puis barres, posées sur la plaque.
      const surVolet = (l, h, x, y, materiau, relief) => {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(l, h, relief), materiau), avance = decal + 0.015 + relief / 2 - 0.002; // posé devant la plaque
        piece.position.set(M(ax + ux * centre) + ux * x + uy * sens * avance, M(o.allege) + hv / 2 + y, -(M(ay + uy * centre) + uy * x - ux * sens * avance));
        piece.rotation.y = angle; ajouter(piece, m.phase, false);
      };
      const lames = Math.max(3, Math.round(lv / 0.09)); // lames d'environ 9 cm
      for (let k = 1; k < lames; k++) surVolet(0.006, hv - 0.02, -lv / 2 + lv * k / lames, 0, matRainureVolet, 0.004); // rainures sombres
      for (const y of [-hv / 2 + 0.14, hv / 2 - 0.14]) surVolet(lv - 0.03, 0.09, 0, y, matVolet, 0.022); // barres du bas et du haut
    }
    // Appui de fenêtre clair, qui dépasse de 5 cm de chaque côté et de 6 cm devant.
    const appui = new THREE.Mesh(new THREE.BoxGeometry(M(o.largeur + 10), 0.05, 0.12), matAppui), milieu = o.pos + o.largeur / 2, devant = M(m.ep) / 2; // à cheval sur le nu du mur
    appui.position.set(M(ax + ux * milieu) + uy * sens * devant, M(o.allege) - 0.025, -(M(ay + uy * milieu) - ux * sens * devant));
    appui.rotation.y = angle; ajouter(appui, m.phase, true);
  }
}

// Linteau en arc : un rectangle percé d'un demi-cercle, extrudé dans l'épaisseur.
// Porte vitrée à petits carreaux (fermée, dans le plan du mur) : cadre blanc, vitre,
// petits bois formant 3 × 5 carreaux, pour laisser passer la lumière.
const matMenuiserie = new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.5 });
function porteVitree(m, o, angle, ux, uy) {
  const [ax, ay] = m.a, c = o.pos + o.largeur / 2, g = new THREE.Group();
  const L = M(o.largeur) - 0.02, h = M(o.haut) - 0.01, e = 0.04, b = 0.07, f = 0.022;
  const pave = (l, hh, x, y, mat = matMenuiserie, ep = e) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(l, hh, ep), mat);
    p.position.set(x, y, 0);
    g.add(p);
  };
  pave(L, b, 0, h - b / 2); pave(L, b * 1.6, 0, b * 0.8);
  pave(b, h, -L / 2 + b / 2, h / 2); pave(b, h, L / 2 - b / 2, h / 2);
  const x0 = -L / 2 + b, x1 = L / 2 - b, y0 = b * 1.6, y1 = h - b;
  pave(x1 - x0, y1 - y0, 0, (y0 + y1) / 2, matVitre, 0.01);
  for (let k = 1; k < 3; k++) pave(f, y1 - y0, x0 + (x1 - x0) * k / 3, (y0 + y1) / 2, matMenuiserie, 0.03);
  for (let k = 1; k < 5; k++) pave(x1 - x0, f, 0, y0 + (y1 - y0) * k / 5, matMenuiserie, 0.03);
  pave(0.02, 0.12, L / 2 - b - 0.05, h * 0.47, new THREE.MeshStandardMaterial({ color: '#8f9296', metalness: 0.7, roughness: 0.3 }), 0.06);
  g.position.set(M(ax + ux * c), 0, -M(ay + uy * c));
  g.rotation.y = angle;
  ajouter(g, m.phase, false);
}
// (Claude, 29/12/2026) Porte de la buanderie : JELD-WEN « Plane Grand Jour » (choix de Yoann), prépeinte blanche, 204 cm de haut.
// Cotes de la vitre MESURÉES SUR LA PHOTO du fabricant (la fiche ne les donne pas) : à confirmer par le plan coté du vendeur.
const VITRE_GRAND_JOUR = { bas: 78, haut: 193, marge: 10.5 }; // bas et haut depuis le sol, marge de chaque côté (cm)
// (Claude, 29/12/2026) Verre dépoli éclairé par derrière (demande de Yoann) : il laisse passer la lumière, pas l'image.
// Chaque point du verre additionne ce qu'il reçoit des spots et des fenêtres placés de l'AUTRE côté, sans lampe ajoutée (fluidité).
const MAX_SOURCES_DEPOLI = 8; // nombre de sources gardées : les plus fortes
const sourcesDepoli = { value: Array.from({ length: MAX_SOURCES_DEPOLI }, () => new THREE.Vector4()) }; // x, y, z = place ; w = force (0 = éteinte)
const matVerreDepoli = new THREE.MeshStandardMaterial({ color: '#c6d0d4', roughness: 0.75, metalness: 0 }); // satiné, un peu plus sombre qu'un mur : une part de la lumière le traverse
matVerreDepoli.onBeforeCompile = shader => { // complète le calcul de couleur de three.js pour cette seule matière
  Object.assign(shader.uniforms, boiteReflet, { sourcesDepoli }); // réglages communs des reflets, plus nos sources
  shader.vertexShader = shader.vertexShader // place et orientation de chaque point dans la maison (suivent la porte qui tourne)
    .replace('#include <common>', '#include <common>\nvarying vec3 vPlaceDepoli; varying vec3 vNormaleDepoli;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvPlaceDepoli = (modelMatrix * vec4(transformed, 1.0)).xyz; vNormaleDepoli = mat3(modelMatrix) * normal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vPlaceDepoli; varying vec3 vNormaleDepoli; uniform vec4 sourcesDepoli[${MAX_SOURCES_DEPOLI}];`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 normaleDepoli = normalize(vNormaleDepoli), regardDepoli = normalize(vPlaceDepoli - cameraPosition); // face vue et sens du regard
      float lumiereTraversee = 0.0; // total reçu par derrière
      for (int i = 0; i < ${MAX_SOURCES_DEPOLI}; i++) {
        vec3 versSource = sourcesDepoli[i].xyz - vPlaceDepoli; // du verre vers la source
        float carre = max(dot(versSource, versSource), 0.04); // distance au carré, bornée tout près
        vec3 direction = versSource / sqrt(carre); // direction de la source
        float arriere = max(0.0, -dot(normaleDepoli, direction)); // nul si la source est du côté de l'œil
        float halo = pow(max(0.0, dot(regardDepoli, direction)), 5.0); // plus clair quand la lampe est derrière, dans l'axe du regard
        lumiereTraversee += sourcesDepoli[i].w * arriere / carre * (0.65 + 1.6 * halo); // force ÷ distance², comme une vraie lampe
      }
      totalEmissiveRadiance += vec3(0.86, 0.93, 0.95) * 0.8 * 1.6 * RECIPROCAL_PI * lumiereTraversee; // 80 % traverse ; × 1,6 : lumière renvoyée par les murs de la pièce derrière (estimé)`);
};
// Cherche les sources des deux pièces autour de la porte, puis tient leur force à jour (lampes éteintes, nuit…).
function relierLumiereDepoli(mur, ouverture, vantail) {
  const [ax, ay] = mur.a, [bx, by] = mur.b, longueur = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / longueur, uy = (by - ay) / longueur; // direction du mur
  const milieu = ouverture.pos + ouverture.largeur / 2, centreX = ax + ux * milieu, centreY = ay + uy * milieu, sources = []; // centre de la porte (cm)
  const recul = mur.ep / 2 + 15; // 15 cm devant le mur, comme piecesAutour
  for (const piece of piecesAutour(mur, ouverture)) {
    const cote = dans(piece.poly, centreX - uy * recul, centreY + ux * recul) ? 1 : -1; // côté du mur où se trouve la pièce
    const departX = centreX - uy * recul * cote, departY = centreY + ux * recul * cote; // point devant la porte, dans la pièce
    // La source éclaire la porte si elle est du bon côté et si rien de la pièce ne coupe la ligne droite.
    const enVue = (x, y) => (-uy * (x - centreX) + ux * (y - centreY)) * cote > 5
      && Array.from({ length: 20 }, (_, rang) => rang / 20).every(part => dans(piece.poly, departX + (x - departX) * part, departY + (y - departY) * part));
    for (const lampe of lampes) { // spots du plafond de cette pièce
      const x = lampe.position.x * 100, y = -lampe.position.z * 100; // retour aux centimètres du plan
      if (!lampe.isPointLight || lampe.parent !== scene || lampe.position.y > H + 0.05 || (lampe.userData.phase && lampe.userData.phase !== piece.phase) || !dans(piece.poly, x, y) || !enVue(x, y)) continue;
      sources.push({ place: lampe.position.clone(), force: () => lampesAllumees ? (lampe.userData.puissance ?? 5) * 0.5 : 0 }); // même force que choisirLampes
    }
    for (const autreMur of murs) for (const fenetre of autreMur.ouvertures || []) { // jour qui entre par les fenêtres de cette pièce
      if ((fenetre.type !== 'fenetre' && fenetre.type !== 'baie') || !piecesAutour(autreMur, fenetre).includes(piece)) continue;
      const [cx, cy] = autreMur.a, [dx, dy] = autreMur.b, portee = Math.hypot(dx - cx, dy - cy), vx = (dx - cx) / portee, vy = (dy - cy) / portee; // direction de son mur
      const le = fenetre.pos + fenetre.largeur / 2, x = cx + vx * le, y = cy + vy * le; // centre de la fenêtre
      const distance = Math.hypot(x - centreX, y - centreY), biais = Math.abs(-vy * (centreX - x) + vx * (centreY - y)) / distance; // vue de biais, elle éclaire moins
      if (!enVue(x, y)) continue; // cachée par un angle de la pièce
      const surface = M(fenetre.largeur) * M(fenetre.haut - fenetre.allege); // en mètres carrés
      sources.push({ place: new THREE.Vector3(M(x), M((fenetre.haut + fenetre.allege) / 2), -M(y)), force: () => 1.5 * surface * biais * soleilReel.force }); // nulle la nuit
    }
  }
  const centre = new THREE.Vector3(M(centreX), 1.35, -M(centreY)); // milieu de la vitre
  const vitre = vantail.children.find(piece => piece.material === matVerreDepoli); // le vitrage du vantail
  vitre.onBeforeRender = () => { // juste avant de dessiner le verre
    const actives = sources.map(source => ({ place: source.place, force: source.force() })).filter(source => source.force > 0) // sources allumées
      .sort((une, autre) => autre.force / autre.place.distanceToSquared(centre) - une.force / une.place.distanceToSquared(centre)); // les plus fortes d'abord
    sourcesDepoli.value.forEach((valeur, rang) => actives[rang] ? valeur.set(...actives[rang].place.toArray(), actives[rang].force) : valeur.set(0, 0, 0, 0)); // le reste est éteint
  };
}
const matPoigneeInox = new THREE.MeshStandardMaterial({ color: '#8f9296', metalness: 0.7, roughness: 0.3 }); // poignée en inox brossé
const matCadreChatiere = new THREE.MeshStandardMaterial({ color: '#d9d9d6', roughness: 0.5 }); // cadre de la chatière, gris clair
const matRabatChatiere = new THREE.MeshStandardMaterial({ color: '#3d4247', roughness: 0.3, transparent: true, opacity: 0.85 }); // rabat teinté du chat
// Cadre fixe autour du passage (huisserie blanche) : deux montants et une traverse, un peu plus épais que la cloison.
function cadreGrandJour(m, o, angle, ux, uy) {
  const groupe = new THREE.Group(), largeur = M(o.largeur), hauteur = M(o.haut), moulure = 0.05, epaisseur = M(m.ep) + 0.02; // tailles en mètres
  const piece = (l, h, x, y) => { // une pièce du cadre, centrée en (x, y)
    const bloc = new THREE.Mesh(new THREE.BoxGeometry(l, h, epaisseur), matMenuiserie); // bois blanc
    bloc.position.set(x, y, 0); // dans le plan du mur
    groupe.add(bloc); // rangée avec le reste du cadre
  };
  for (const cote of [-1, 1]) piece(moulure, hauteur + moulure, cote * (largeur + moulure) / 2, (hauteur + moulure) / 2); // montants gauche et droit
  piece(largeur, moulure, 0, hauteur + moulure / 2); // traverse du haut
  const milieu = o.pos + o.largeur / 2; // centre de l'ouverture le long du mur
  groupe.position.set(M(m.a[0] + ux * milieu), 0, -M(m.a[1] + uy * milieu)); // place dans la maison
  groupe.rotation.y = angle; // aligné sur la cloison en biais
  ajouter(groupe, m.phase, false); // visible seulement après travaux
}
// Vantail ouvrant : gonds en x = 0, poignée à l'autre bout. Renvoie un groupe à accrocher au pivot du simulateur de portes.
function vantailGrandJour(o) {
  const groupe = new THREE.Group(), largeur = M(o.largeur - 2), hauteur = M(o.haut - 2); // 1 cm de jeu tout autour
  const piece = (gauche, droite, bas, haut, materiau, epaisseur) => { // une pièce, donnée par ses quatre bords (mètres)
    const bloc = new THREE.Mesh(new THREE.BoxGeometry(droite - gauche, haut - bas, epaisseur), materiau); // sa forme
    bloc.position.set(0.01 + (gauche + droite) / 2, 0.01 + (bas + haut) / 2, 0); // décalée du jeu de 1 cm
    groupe.add(bloc); // rangée dans le vantail
  };
  const gauche = M(VITRE_GRAND_JOUR.marge), droite = largeur - gauche, bas = M(VITRE_GRAND_JOUR.bas), haut = M(VITRE_GRAND_JOUR.haut); // bords de la vitre
  piece(0, largeur, 0, bas, matMenuiserie, 0.04); // bas plein, sur toute la largeur
  piece(0, largeur, haut, hauteur, matMenuiserie, 0.04); // haut plein
  piece(0, gauche, bas, haut, matMenuiserie, 0.04); // montant côté gonds
  piece(droite, largeur, bas, haut, matMenuiserie, 0.04); // montant côté poignée
  piece(gauche, droite, bas, haut, matVerreDepoli, 0.01); // le grand vitrage dépoli, en un seul morceau
  const parclose = 0.02, relief = 0.05; // baguette de 2 cm qui tient la vitre et dépasse un peu
  piece(gauche, droite, bas, bas + parclose, matMenuiserie, relief); // baguette du bas
  piece(gauche, droite, haut - parclose, haut, matMenuiserie, relief); // baguette du haut
  piece(gauche, gauche + parclose, bas, haut, matMenuiserie, relief); // baguette de gauche
  piece(droite - parclose, droite, bas, haut, matMenuiserie, relief); // baguette de droite
  if (o.chatiere) { // chatière du chat, dans la partie pleine (Sophie, 19/11)
    const milieu = largeur / 2, demi = 0.1, seuil = 0.12; // rabat de 20 cm, à 12 cm du bas de la porte
    piece(milieu - demi - 0.02, milieu + demi + 0.02, seuil - 0.02, seuil + 2 * demi + 0.02, matCadreChatiere, 0.055); // cadre
    piece(milieu - demi, milieu + demi, seuil, seuil + 2 * demi, matRabatChatiere, 0.06); // rabat, visible des deux côtés
  }
  const axe = largeur - 0.05, hauteurPoignee = 1.03; // poignée à 5 cm du bord et 1,03 m du sol, comme sur la photo
  piece(axe - 0.025, axe + 0.025, hauteurPoignee - 0.025, hauteurPoignee + 0.025, matPoigneeInox, 0.055); // rosace, des deux côtés
  piece(axe - 0.01, axe + 0.01, hauteurPoignee - 0.01, hauteurPoignee + 0.01, matPoigneeInox, 0.13); // tige qui traverse la porte
  for (const face of [-1, 1]) { // une béquille par face
    const bequille = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.018), matPoigneeInox); // barre de 14 cm
    bequille.position.set(0.01 + axe - 0.06, 0.01 + hauteurPoignee, face * 0.06); // tournée vers les gonds, devant la porte
    groupe.add(bequille); // rangée dans le vantail
  }
  return groupe; // prêt à tourner sur ses gonds
}
function arche(m, o, angle, ux, uy, ep) {
  const w = M(o.largeur), r = w / 2, naissance = M(o.haut) - r;
  const forme = new THREE.Shape();
  forme.moveTo(-r, naissance);
  forme.lineTo(-r, H);
  forme.lineTo(r, H);
  forme.lineTo(r, naissance);
  forme.absarc(0, naissance, r, 0, Math.PI, false);
  const geo = new THREE.ExtrudeGeometry(forme, { depth: ep, bevelEnabled: false, curveSegments: 24 });
  geo.translate(0, 0, -ep / 2);
  const mesh = new THREE.Mesh(geo, matMur);
  const milieu = o.pos + o.largeur / 2;
  mesh.position.set(M(m.a[0] + ux * milieu), 0, -M(m.a[1] + uy * milieu));
  mesh.rotation.y = angle;
  ajouter(mesh, m.phase);
}

murs.forEach(construireMur);

// ---------- Sols, plafonds, objets ----------

let texteVeinage; // veinage du chêne, créé au premier meuble qui en a besoin
const formeDe = poly => new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(M(x), M(y))));

// Calepinages : un motif qui se répète, en cases de grille [x, y, largeur, hauteur].
const MOTIFS = {
  // Carrelage actuel (photos) : carrés identiques posés droit, 4 × 4 pour varier les teintes.
  // D'après la photo du sol (33 × 33) : blanc légèrement grisé, joints gris foncé, petits
  // éclats sombres dans le carreau et le long des bords.
  carre: { cases: 4, rects: Array.from({ length: 16 }, (_, k) => [k % 4, Math.floor(k / 4), 1, 1]),
    couleur: [232, 230, 224], ecart: 6, joint: '#5c5f60', largeurJoint: 3, mouchetis: 0, eclats: true },
  // Futur sol (provisoire, rien n'est choisi) : multi-formats façon carrelage ancien, grège.
  // Pose aléatoire sur 40 × 40 modules (8 m avec un module de 20 cm) : pas de motif
  // répété visible ni de centrage. Formats de 1 × 1 à 3 × 3 modules (20 à 60 cm).
  // relief : force du relief (carrelage ancien : joints creux, bords arrondis, usure).
  // Joint fin : 1 pixel pour 20 cm, soit environ 6 mm.
  multiformat: { cases: 40, px: 32, centre: false, relief: 3, ecart: 22, largeurJoint: 1,
    formats: [[1, 1, 1], [2, 1, 2], [1, 2, 2], [2, 2, 3], [3, 2, 3], [2, 3, 3], [3, 3, 2]],
    couleur: [196, 188, 175], joint: '#cfc9bf', mouchetis: 6 },
  // Roma Celio (Concept Mosaïque) : opus romain effet travertin, gris nuancé, finition douce.
  // Formats réels sur un module de 20,3 cm : 20,3 × 20,3, 20,3 × 40,6, 40,6 × 40,6, 40,6 × 60,9.
  // Teinte relevée sur la photo du fabricant (gris-beige chaud).
  romaCelio: { cases: 40, px: 32, centre: false, relief: 1.6, ecart: 14, largeurJoint: 1, travertin: true,
    formats: [[1, 1, 1], [2, 1, 1], [1, 2, 1], [2, 2, 2], [3, 2, 2], [2, 3, 2]],
    couleur: [194, 182, 164], joint: '#d3ccc0', mouchetis: 5 },
  // (Claude, 29/12/2026) Tiber Light (Novoceram, 9 mm). La matière vient du vrai carreau (voir materiauTiber) ; taille du dessin (cases) et
  // carreaux (rects) sont remplis par appliquerPose, d'après la pose choisie.
  tiberLight: { cases: 34, centre: false },
  // Lino imitation carreaux de ciment (buanderie) : carreaux de 20 cm imprimés en noir,
  // gris et blanc cassé ; chaque carreau tourné d'un quart de tour forme une rosace sur
  // 2 × 2 carreaux. Surface lisse : joints seulement imprimés, pas d'usure.
  cimentLino: { cases: 4, px: 128, rects: Array.from({ length: 16 }, (_, k) => [k % 4, Math.floor(k / 4), 1, 1]),
    ciment: true, usure: false, relief: 0.15, ecart: 0, largeurJoint: 1, mouchetis: 0,
    couleur: [238, 235, 228], joint: '#c9c5bd', encre: '#2e343b', gris: '#8f969c' },
};

// (Claude, 29/12/2026) Les carreaux au choix pour le futur sol : textes du panneau 🧱 et du calepinage (formats, prix, emballage).
const CARRELAGES = {
  romaCelio: { nom: 'Roma Celio', marque: 'Concept Mosaïque, réf. 4944', module: 20.3, prix: 41.04, datePrix: '15/11/2026', pastille: '#c2b6a4', note: 'Choix du 15/11',
    formats: { '1x1': '20,3 × 20,3', '1x2': '20,3 × 40,6', '2x2': '40,6 × 40,6', '2x3': '40,6 × 60,9' } },
  tiberLight: { nom: 'Tiber Light', module: 30.1, prix: 65.70, pastille: '#dac8b1' }, // le reste dépend de la pose : voir appliquerPose
};
// (Claude, 29/12/2026) Joints Kiesel Servoperl royal au choix : teintes mesurées sur le nuancier officiel (us.kiesel.com), indicatives comme lui.
const JOINTS_KIESEL = {
  camel: { nom: 'Camel', reference: '14627', teinte: '#c5b697' }, // beige kaki
  safariSand: { nom: 'Safari sand', reference: '14611', teinte: '#decbb3' }, // beige rosé, presque ton sur ton
};
// (Claude, 29/12/2026) Les compositions du catalogue « Tiber, les compositions modulaires » photographié par Yoann. Tout est compté en modules de 30 cm.
// carreaux : le groupe grisé du catalogue, [colonne, ligne, largeur, hauteur], ligne comptée depuis le haut.
// pas : [a, b, d], le groupe revient a colonnes plus loin et b lignes plus bas, et toutes les d lignes dans la même colonne.
// cases : taille du dessin complet, qui se répète ensuite tel quel. Chaque pose est comparée à la photo par outils/controler-calepinage.py.
const decalerCarreaux = (carreaux, droite, bas) => carreaux.map(([colonne, ligne, largeur, hauteur]) => [colonne + droite, ligne + bas, largeur, hauteur]); // même groupe, ailleurs
const DOMITIA_SOMBRE = [[6, 1, 2, 1], [6, 2, 2, 2], [6, 4, 2, 1], [6, 5, 2, 1], [6, 6, 2, 2], [6, 8, 2, 1], [6, 9, 2, 2], [6, 11, 2, 4]]; // bande gris foncé
const DOMITIA_CLAIRE = [[8, 1.5, 2, 1], [8, 2.5, 2, 4], [8, 6.5, 2, 2], [8, 8.5, 2, 1], [8, 9.5, 2, 2], [8, 11.5, 2, 1], [8, 12.5, 2, 1], [8, 13.5, 2, 2]]; // bande gris clair
// (Claude, 29/12/2026, défi de Yoann : « du jamais vu, un temple antique ») Oculus : la coupole du Panthéon de Rome posée à plat. Un œil 30 × 30, des caissons qui
// grandissent en s'éloignant, un cadre de 4,5 m de côté en 30 × 60, puis de grandes dalles. Chaque couronne tourne autour de la précédente, sans jamais quatre coins au même point.
// Une couronne : [largeur en modules, 1 si elle tourne dans l'autre sens, longueurs des carreaux d'un côté]. Suites trouvées par calcul.
const COURONNES_OCULUS = [[1, 1, [2]], [1, 1, [2, 2]], [2, 0, [1, 2, 4]], [2, 0, [4, 2, 4, 1]], [1, 1, [2, 2, 2, 2, 2, 2, 2]], [2, 1, [4, 4, 4, 4, 1]], [2, 1, [4, 4, 1, 4, 4, 4]],
  [2, 1, [4, 4, 1, 4, 4, 4, 4]], [2, 1, [1, 4, 4, 4, 4, 4, 4, 4]], [2, 1, [4, 4, 4, 4, 4, 4, 4, 1, 4]], [2, 1, [4, 4, 4, 4, 4, 4, 4, 1, 4, 4]], [2, 1, [4, 1, 4, 4, 4, 4, 4, 4, 4, 4, 4]],
  [2, 1, [4, 4, 4, 4, 4, 4, 4, 4, 4, 1, 4, 4]], [2, 1, [4, 4, 4, 4, 4, 4, 4, 4, 4, 1, 4, 4, 4]], [2, 1, [4, 4, 4, 4, 4, 1, 4, 4, 4, 4, 4, 4, 4, 4]],
  [2, 1, [4, 4, 4, 4, 4, 4, 1, 4, 4, 4, 4, 4, 4, 4, 4]], [2, 1, [4, 4, 4, 4, 1, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]]];
const CENTRE_OCULUS = [22.5, -22.5]; // l'œil, en modules : à 6,77 m et 6,77 m sur le plan, dans l'axe de l'ouverture vers l'extension
function carreauxOculus() {
  const minces = [[-0.5, -0.5, 1, 1]], larges = []; // l'œil et les couronnes de 30 cm d'abord (colorés dans la vignette), puis les autres
  let cote = 1; // côté du carré déjà posé, en modules
  for (const [epaisseur, inverse, longueurs] of COURONNES_OCULUS) {
    let depart = -cote / 2; // le premier côté part du coin haut gauche
    let bras = longueurs.map(longueur => { const carreau = [depart, -cote / 2 - epaisseur, longueur, epaisseur]; depart += longueur; return carreau; }); // côté du haut
    if (inverse) bras = bras.map(([colonne, ligne, largeur, hauteur]) => [-colonne - largeur, ligne, largeur, hauteur]); // vu dans un miroir
    for (let quart = 0; quart < 4; quart++) { // les quatre côtés
      (epaisseur === 1 ? minces : larges).push(...bras);
      bras = bras.map(([colonne, ligne, largeur, hauteur]) => [-ligne - hauteur, colonne, hauteur, largeur]); // quart de tour
    }
    cote += 2 * epaisseur; // le carré a grandi
  }
  return decalerCarreaux([...minces, ...larges], ...CENTRE_OCULUS); // à sa place dans la maison
}
// (Claude, 29/12/2026, idée de Sophie : « comme si c'est la nature qui avait posé du carrelage ») Natura : un ruisseau de grandes dalles serpente de l'entrée à la baie
// de l'extension, les petites pierres se déposent sur ses rives. Rien ne se répète dans la maison. Trouvé par un calcul qui « refroidit » le sol comme un cristal.
// Un chiffre par carreau, dans l'ordre de lecture : chaque carreau se pose dans la première case libre. Le chiffre est son rang dans FORMES_NATURA.
const FORMES_NATURA = [[1, 1], [2, 1], [1, 2], [2, 2], [4, 2], [2, 4]], COTE_NATURA = 48, COIN_NATURA = [8, -48]; // [largeur, hauteur] ; côté du dessin ; son coin haut gauche, en modules
const SUITE_NATURA =
  '141312041404251021530403302232013222500325325025353201201530020320412104130252204322025230333103014033013132004151315042505343340405043503220431230030' +
  '403250210523143132004045040212135331012301402031202300130304303525012143520303204152230304303131235303023030204010502402350330221224312315235105031501' +
  '320300444002324235335204033131530310535302502502013043130305022502513153333305303242000130303021040055003221413043115250250413120023015140032141331013' +
  '134303205035002130331502350025140312005245312303050150330040340025501501323134021253031200500320305304043521133033030121241300235003002310205304120413' +
  '4052335021524352311050303020102300520533140521314220433122323002132030324010101101011010';
function carreauxNatura() {
  const pris = new Set(), carreaux = []; let rang = 0; // cases couvertes ; carreaux posés ; prochain chiffre à lire
  for (let ligne = 0; ligne < COTE_NATURA; ligne++) for (let colonne = 0; colonne < COTE_NATURA; colonne++) { // de gauche à droite, puis de haut en bas
    if (pris.has(ligne * COTE_NATURA + colonne)) continue; // déjà sous un carreau
    const [largeur, hauteur] = FORMES_NATURA[SUITE_NATURA[rang++]]; carreaux.push([colonne, ligne, largeur, hauteur]); // carreau suivant
    for (let bas = 0; bas < hauteur; bas++) for (let droite = 0; droite < largeur; droite++) pris.add((ligne + bas) * COTE_NATURA + colonne + droite); // ses cases
  }
  return decalerCarreaux(carreaux, ...COIN_NATURA); // à sa place dans la maison
}
const POSES_TIBER = {
  avenio: { nom: 'Avenio', reference: 'L765', cases: 28, pas: [1, 3, 7], carreaux: [[0, 0, 2, 2], [0, 2, 1, 2], [1, 2, 1, 1]] }, // seule pose dont le prix est lu sur l'étiquette du magasin
  brestia: { nom: 'Brestia', cases: 28, pas: [1, 4, 7], carreaux: [[7, 7, 2, 2], [6, 9, 2, 1], [8, 9, 1, 1]] },
  massilia: { nom: 'Massilia', reference: 'M488', cases: 34, pas: [1, 13, 34], carreaux: [[0, 0, 2, 4], [2, 0, 2, 2], [2, 2, 2, 1], [4, -1, 1, 2], [4, 1, 2, 2], [2, 3, 1, 1], [3, 3, 4, 2], [1, 4, 2, 2], [-1, 1, 1, 1]] },
  nicea: { nom: 'Nicea', cases: 36, pas: [4, 3, 9], carreaux: [[5, 6, 2, 4], [7, 3, 1, 2], [8, 4, 1, 1], [9, 4, 1, 2], [10, 5, 2, 1], [7, 5, 2, 2], [9, 6, 2, 2], [7, 7, 1, 2], [8, 7, 1, 1], [8, 8, 2, 1], [10, 8, 1, 1], [6, 10, 1, 1], [7, 9, 2, 2], [8, 11, 1, 2]] },
  carcaso: { nom: 'Carcaso', cases: 26, pas: [1, 5, 13], carreaux: [[6, 6, 2, 2], [8, 6, 1, 1], [8, 7, 1, 2], [9, 7, 1, 1], [5, 8, 2, 1], [7, 8, 1, 1], [7, 9, 2, 1]] },
  divio: { nom: 'Divio', cases: 42, pas: [1, 18, 21], carreaux: [[5, 6, 2, 2], [4, 8, 2, 1], [6, 8, 1, 1], [7, 7, 1, 2], [8, 7, 2, 2], [6, 9, 2, 1], [8, 9, 1, 1], [9, 9, 1, 1], [10, 8, 1, 2], [9, 10, 2, 1]] },
  lutetia: { nom: 'Lutetia', cases: 30, pas: [1, 11, 30], carreaux: [[6, 4, 4, 2], [6, 6, 2, 2], [8, 6, 1, 2], [9, 6, 1, 1], [6, 8, 1, 1], [7, 8, 2, 4], [5, 9, 2, 1], [5, 10, 2, 2]] },
  salinae: { nom: 'Salinae', exterieur: true, cases: 24, pas: [1, 7, 24], carreaux: [[4, 6, 2, 3], [6, 6, 2, 1], [6, 7, 2, 2], [8, 6, 3, 2], [8, 8, 2, 2], [10, 8, 1, 2]] },
  aquitania: { nom: 'Aquitania', bandes: true, cases: 30, pas: [6, 0, 6], carreaux: [[5, 6.5, 1, 1], [5, 7.5, 1, 2], [5, 9.5, 1, 1], [5, 10.5, 1, 2], [6, 6, 2, 2], [6, 8, 2, 4], [8, 6.5, 1, 2], [8, 8.5, 1, 1], [8, 9.5, 1, 2], [8, 11.5, 1, 1], [9, 5, 2, 4], [9, 9, 2, 2]] },
  // Domitia : une fois sur deux, la bande foncée monte d'un module et la claire descend d'un module. Le dessin compte donc deux groupes.
  domitia: { nom: 'Domitia', bandes: true, cases: 56, pas: [8, 0, 14], groupes: 2, carreaux: [...DOMITIA_SOMBRE, ...DOMITIA_CLAIRE, ...decalerCarreaux(DOMITIA_SOMBRE, 4, -1), ...decalerCarreaux(DOMITIA_CLAIRE, 4, 1)] },
  iulia: { nom: 'Iulia', bandes: true, exterieur: true, cases: 30, pas: [6, 0, 5], carreaux: [[6, 7.5, 1, 2], [6, 9.5, 1, 1], [6, 10.5, 1, 2], [7, 6, 2, 2], [7, 8, 2, 3], [9, 6.5, 1, 2], [9, 8.5, 1, 1], [9, 9.5, 1, 2], [10, 7, 2, 3], [10, 10, 2, 2]] },
  // (Claude, 29/12/2026, défi de Yoann : « digne de Jules César ») Deux poses inventées, trouvées par calcul : exactement les proportions de carreaux de Massilia
  // (donc les mêmes lots), et jamais quatre coins au même point. enCouleur : nombre de carreaux colorés dans la vignette du menu.
  // Testudo : la tortue des légions, quatre boucliers 60 × 120 qui tournent autour d'un 60 × 60. Le dessin compte deux groupes Massilia.
  testudo: { nom: 'Testudo', reference: 'M488', creation: true, enCouleur: 5, cases: 34, pas: [2, 8, 34], groupes: 2, carreaux: [[2, 2, 2, 2], [0, 0, 4, 2], [4, 0, 2, 4], [2, 4, 4, 2], [0, 2, 2, 4], [0, 6, 1, 1], [5, -1, 1, 1], [-3, -1, 2, 2], [-2, 1, 2, 2], [6, 3, 2, 2], [-2, 3, 2, 1], [6, 2, 2, 1], [6, 5, 1, 1], [-1, 0, 1, 1], [3, -2, 2, 2], [1, 6, 2, 2], [2, -2, 1, 2], [3, 6, 1, 2]] },
  // Caesar : les 60 × 120 marchent en rangs, en long puis en travers. Un seul groupe Massilia.
  caesar: { nom: 'Caesar', reference: 'M488', creation: true, cases: 34, pas: [1, 4, 34], carreaux: [[0, 0, 2, 4], [-2, 0, 2, 2], [-1, 2, 1, 2], [-2, 2, 1, 1], [-3, 3, 2, 2], [2, -1, 4, 2], [4, 1, 1, 2], [2, 1, 2, 2], [2, 3, 1, 1]] },
  // unique : un seul dessin centré, plus grand que la maison, donc jamais répété ; bord : où il s'arrête (colonne, ligne), hors de la maison.
  oculus: { nom: 'Oculus', creation: true, unique: true, enCouleur: 41, bord: [54, 9], cases: 63, pas: [63, 0, 63], carreaux: carreauxOculus() },
  // Natura : jamais répétée non plus ; lot : elle s'achète en lots Massilia, dont elle suit les proportions. vignette : ce que montre le menu [colonne, ligne, côté].
  natura: { nom: 'Natura', reference: 'M488', creation: true, unique: true, lot: 'massilia', enCouleur: 0, vignette: [15, -33, 15], bord: [8, 0], cases: 48, pas: [48, 0, 48], carreaux: carreauxNatura() },
  augusta: { nom: 'Augusta', bandes: true, exterieur: true, cases: 56, pas: [4, 13, 14], carreaux: [[6, 1.5, 2, 2], [6, 3.5, 2, 3], [6, 6.5, 2, 2], [6, 8.5, 2, 1], [6, 9.5, 2, 2], [6, 11.5, 2, 1], [6, 12.5, 2, 1], [6, 13.5, 2, 2], [8, 1, 2, 2], [8, 3, 2, 1], [8, 4, 2, 1], [8, 5, 2, 2], [8, 7, 2, 1], [8, 8, 2, 2], [8, 10, 2, 3], [8, 13, 2, 2]] },
};
// Répète le groupe jusqu'à remplir le dessin complet.
function repeterGroupe({ cases, pas: [versDroite, versBas, memeColonne], carreaux }) {
  const rects = [], ramener = nombre => (nombre % cases + cases) % cases; // ce qui sort d'un côté rentre de l'autre
  for (let rang = 0; rang < cases / versDroite; rang++) for (let etage = 0; etage < cases / memeColonne; etage++) // chaque départ de groupe
    for (const [colonne, ligne, largeur, hauteur] of carreaux) rects.push([ramener(colonne + rang * versDroite), ramener(ligne + rang * versBas + etage * memeColonne), largeur, hauteur]);
  return rects;
}
for (const pose of Object.values(POSES_TIBER)) {
  pose.rects = repeterGroupe(pose); pose.groupe = {}; // carreaux du dessin complet ; nombre de carreaux de chaque format dans un groupe
  for (const [, , largeur, hauteur] of pose.carreaux) { const format = `${Math.min(largeur, hauteur)}x${Math.max(largeur, hauteur)}`; pose.groupe[format] = (pose.groupe[format] || 0) + 1 / (pose.groupes || 1); }
  if (pose.lot) pose.groupe = { ...POSES_TIBER[pose.lot].groupe }; // achetée avec les lots d'une autre pose, déjà calculée plus haut
  pose.surface = Object.entries(pose.groupe).reduce((somme, [format, combien]) => somme + combien * format.split('x').reduce((a, b) => a * b, 1), 0) * 9 / 100; // m² d'un groupe : 0,09 m² par module
}
const NOMS_FORMATS_TIBER = { '1x1': '30 × 30', '1x2': '30 × 60', '2x2': '60 × 60', '2x3': '60 × 90', '2x4': '60 × 120' }; // en cm
function appliquerPose() {
  const pose = POSES_TIBER[poseChoisie]; // pose à montrer
  Object.assign(MOTIFS.tiberLight, { cases: pose.cases, rects: pose.rects }); // dessin suivi par la 3D et par le calepinage
  const prixSur = pose.reference === 'L765', epaisseur = pose.exterieur ? '20 mm, R11, pour l’extérieur' : '9 mm, R10 A+B'; // prix lu en magasin ; épaisseur du catalogue
  Object.assign(CARRELAGES.tiberLight, { marque: `Novoceram, ${pose.reference ? `réf. ${pose.reference}` : 'réf. à demander'}, ${pose.creation ? 'création' : 'pose'} ${pose.nom} (${epaisseur})`,
    datePrix: prixSur ? '03/12/2026' : '03/12/2026, étiquette de la L765', note: `Pose ${pose.nom}${prixSur ? '' : ' · prix à confirmer'}`,
    formats: Object.fromEntries(Object.keys(NOMS_FORMATS_TIBER).filter(format => pose.groupe[format]).map(format => [format, NOMS_FORMATS_TIBER[format]])) }); // textes du panneau et du plan
}
appliquerPose(); // au départ
// Motif d'un carreau de ciment dans le carré (x, y, s), tourné de rot quarts de tour :
// quart de cercle sombre dans un coin, pétale gris vers le centre, losange au centre.
function dessinCiment(g, m, x, y, s, rot) {
  g.save();
  g.translate(x + s / 2, y + s / 2);
  g.rotate(rot * Math.PI / 2);
  g.translate(-s / 2, -s / 2);
  g.fillStyle = m.encre;
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s * 0.5, 0, Math.PI / 2); g.closePath(); g.fill();
  g.fillStyle = `rgb(${m.couleur.join(',')})`;
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s * 0.32, 0, Math.PI / 2); g.closePath(); g.fill();
  g.fillStyle = m.gris;
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s * 0.18, 0, Math.PI / 2); g.closePath(); g.fill();
  // Pétale en diagonale vers le coin opposé (centre de la rosace voisine).
  g.fillStyle = m.gris;
  g.beginPath(); g.ellipse(s * 0.72, s * 0.72, s * 0.2, s * 0.08, Math.PI / 4, 0, 2 * Math.PI); g.fill();
  g.fillStyle = m.encre;
  g.beginPath(); g.moveTo(s, s - s * 0.16); g.lineTo(s - s * 0.16, s); g.lineTo(s, s); g.closePath(); g.fill();
  // Filets sur les bords.
  g.strokeStyle = m.encre;
  g.lineWidth = Math.max(1, s * 0.02);
  g.strokeRect(s * 0.04, s * 0.04, s * 0.92, s * 0.92);
  g.restore();
}

// Remplit la grille au hasard : à chaque case libre, un format tiré au sort
// (selon son poids) parmi ceux qui tiennent sans chevaucher.
function poseAleatoire(m, hasard) {
  const n = m.cases, pris = Array.from({ length: n }, () => new Array(n).fill(false)), rects = [];
  const libre = (i, j, l, h) => {
    if (i + l > n || j + h > n) return false;
    for (let a = i; a < i + l; a++) for (let b = j; b < j + h; b++) if (pris[b][a]) return false;
    return true;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (pris[j][i]) continue;
    const possibles = m.formats.filter(([l, h]) => libre(i, j, l, h));
    let t = hasard() * possibles.reduce((s, f) => s + f[2], 0), choix = possibles[0];
    for (const f of possibles) { t -= f[2]; if (t <= 0) { choix = f; break; } }
    const [l, h] = choix;
    for (let a = i; a < i + l; a++) for (let b = j; b < j + h; b++) pris[b][a] = true;
    rects.push([i, j, l, h]);
  }
  return rects;
}

// Deux images du même calepinage : les couleurs, et le relief (clair = haut) qui
// creuse les joints, arrondit les bords et rend la surface irrégulière.
function texteCarrelage(nom) {
  const m = MOTIFS[nom], px = m.px || 96, taille = px * m.cases;
  const toile = () => { const c = document.createElement('canvas'); c.width = c.height = taille; return [c, c.getContext('2d')]; };
  const [c, g] = toile(), [cr, gr] = toile();
  g.fillStyle = m.joint;
  g.fillRect(0, 0, taille, taille);
  gr.fillStyle = '#000';
  gr.fillRect(0, 0, taille, taille);
  let graine = 7;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  // largeurJoint : largeur totale du joint en pixels de la texture.
  const joint = px >= 64 ? 2 : 1, ecart = m.ecart || 12, bord = m.relief ? 2 : 1;
  const lj = m.largeurJoint ?? 2 * joint, dj = Math.floor(lj / 2);
  for (const [i, j, l, h] of m.rects || poseAleatoire(m, hasard)) {
    const v = Math.round(hasard() * ecart - ecart / 2), [r, v2, b] = m.couleur;
    const x = i * px + dj, y = j * px + dj, w = l * px - lj, hh = h * px - lj;
    g.fillStyle = `rgb(${r + v}, ${v2 + v}, ${b + v})`;
    g.fillRect(x, y, w, hh);
    // Relief : bords arrondis (dégradé vers le joint), chaque carreau un peu plus haut ou bas.
    const haut = 200 + Math.round(hasard() * 40 - 20);
    for (let k = 0; k <= bord; k++) {
      const n = Math.round(90 + (haut - 90) * Math.sin((k / bord) * Math.PI / 2));
      gr.fillStyle = `rgb(${n}, ${n}, ${n})`;
      gr.fillRect(x + k, y + k, w - 2 * k, hh - 2 * k);
    }
    if (m.eclats) {
      // Voile plus clair ou plus gris, puis éclats sombres : quelques-uns dans le carreau,
      // davantage en bordure (bords ébréchés).
      for (let k = 0; k < 6; k++) {
        const rx = x + hasard() * w, ry = y + hasard() * hh, rr = px * (0.15 + hasard() * 0.3);
        const d = g.createRadialGradient(rx, ry, 0, rx, ry, rr);
        d.addColorStop(0, hasard() < 0.5 ? 'rgba(205,203,198,0.07)' : 'rgba(250,250,247,0.08)');
        d.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = d;
        g.fillRect(x, y, w, hh);
      }
      const eclat = (ex, ey, taille) => {
        g.fillStyle = `rgba(${55 + hasard() * 30},${55 + hasard() * 30},${55 + hasard() * 30},${0.6 + hasard() * 0.3})`;
        g.beginPath();
        for (let a = 0; a < 6; a++) {
          const r = taille * (0.5 + hasard() * 0.7), t = a / 6 * 2 * Math.PI;
          a ? g.lineTo(ex + Math.cos(t) * r, ey + Math.sin(t) * r) : g.moveTo(ex + Math.cos(t) * r, ey + Math.sin(t) * r);
        }
        g.fill();
        gr.fillStyle = 'rgba(0,0,0,0.6)';
        gr.beginPath(); gr.arc(ex, ey, taille, 0, 2 * Math.PI); gr.fill();
      };
      for (let k = 0; k < 5; k++) eclat(x + 4 + hasard() * (w - 8), y + 4 + hasard() * (hh - 8), 0.5 + hasard() * 0.8);
      for (let k = 0; k < 10; k++) {
        const bordH = hasard() < 0.5, loin = hasard() < 0.5;
        const ex = bordH ? x + hasard() * w : (loin ? x + w - 1.5 : x + 1.5);
        const ey = bordH ? (loin ? y + hh - 1.5 : y + 1.5) : y + hasard() * hh;
        eclat(ex, ey, 0.6 + hasard() * 1.1);
      }
    }
    if (m.ciment) dessinCiment(g, m, x, y, w, (i % 2) + 2 * (j % 2) === 0 ? 0 : (i % 2) && !(j % 2) ? 1 : (i % 2) && (j % 2) ? 2 : 3);
    // Usure : taches plus claires ou foncées, et creux dans le relief.
    if (m.relief && m.usure !== false) for (let k = 0; k < 3 * l * h; k++) {
      const rx = x + bord + hasard() * (w - 2 * bord), ry = y + bord + hasard() * (hh - 2 * bord), rr = px * (0.08 + hasard() * 0.25);
      // Taches floues (dégradé radial) pour éviter les ronds nets.
      const tache = (ctx, rgb, a) => {
        const d = ctx.createRadialGradient(rx, ry, 0, rx, ry, rr);
        d.addColorStop(0, `rgba(${rgb},${a})`);
        d.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = d;
        ctx.fillRect(Math.max(x, rx - rr), Math.max(y, ry - rr), Math.min(x + w, rx + rr) - Math.max(x, rx - rr), Math.min(y + hh, ry + rr) - Math.max(y, ry - rr));
      };
      tache(g, hasard() < 0.5 ? '120,110,95' : '250,245,235', 0.14);
      tache(gr, hasard() < 0.6 ? '0,0,0' : '255,255,255', 0.15);
    }
    // Travertin : petits pores allongés dans le sens de la veine, plus foncés et creux.
    if (m.travertin) {
      const sens = hasard() < 0.5;
      for (let k = 0; k < 2 * l * h; k++) {
        const lg = 2 + hasard() * px * 0.12, px0 = x + 1 + hasard() * (w - lg - 2), py0 = y + 1 + hasard() * (hh - lg - 2);
        const [lw, lh] = sens ? [lg, 1] : [1, lg];
        g.fillStyle = 'rgba(125,110,90,0.18)';
        g.fillRect(px0, py0, lw, lh);
        gr.fillStyle = 'rgba(0,0,0,0.25)';
        gr.fillRect(px0, py0, lw, lh);
      }
    }
    for (let k = 0; k < m.mouchetis * l * h; k++) {
      const sombre = hasard() < 0.5, mx = x + 1 + hasard() * (w - 2), my = y + 1 + hasard() * (hh - 2);
      g.fillStyle = sombre ? 'rgba(130,120,105,0.3)' : 'rgba(255,250,240,0.35)';
      g.fillRect(mx, my, joint, joint);
      if (m.relief && sombre) { gr.fillStyle = 'rgba(0,0,0,0.35)'; gr.fillRect(mx, my, joint, joint); }
    }
  }
  const texture = (toile, couleurs) => {
    const t = new THREE.CanvasTexture(toile);
    if (couleurs) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = rendu.capabilities.getMaxAnisotropy();
    return t;
  };
  return { couleurs: texture(c, true), relief: texture(cr, false) };
}

const textures = {};
// Carrelage { motif, module (cm) } d'une pièce, centré sur elle pour rester symétrique.
function materiauCarrelage(p, { motif, module }) {
  if (motif === 'tiberLight') return materiauTiber(module); // (Claude, 29/12/2026) vraie matière, calculée par la carte graphique
  textures[motif] ??= texteCarrelage(motif);
  // Les UV d'une ShapeGeometry sont les coordonnées du plan, en mètres.
  const rep = 1 / (MOTIFS[motif].cases * M(module));
  const [map, bumpMap] = [textures[motif].couleurs, textures[motif].relief].map(source => {
    const t = source.clone();
    t.needsUpdate = true;
    t.repeat.set(rep, rep);
    if (motif === 'carre' && p.origineAvant) {
      // Pose réelle : un croisement de joints au point donné (même quadrillage partout).
      t.offset.set(-M(p.origineAvant[0]) * rep, -M(p.origineAvant[1]) * rep);
    } else if (MOTIFS[motif].centre !== false) {
      const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]);
      const cx = M((Math.min(...xs) + Math.max(...xs)) / 2), cy = M((Math.min(...ys) + Math.max(...ys)) / 2);
      t.offset.set(0.5 - cx * rep, 0.5 - cy * rep);
    }
    return t;
  });
  const relief = MOTIFS[motif].relief || 0.6;
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: relief, roughness: MOTIFS[motif].relief ? 0.75 : 0.5 });
}

// (Claude, 29/12/2026, « ton rendu n'est pas à la hauteur, regarde mes photos ») Tiber Light : la matière vient de trois feuilles de 120 × 120 cm (les trois aspects du carreau)
// cousues à partir du vrai carreau photographié au magasin (outils/fabriquer-matiere-tiber.py). La carte graphique cherche dans un plan à quel carreau
// de la pose choisie appartient chaque point du sol, prend un morceau propre à ce carreau dans l'un des trois aspects, et trace un joint net de 3 mm.
const FEUILLE_TIBER_CM = 120, JOINT_TIBER_CM = 0.3; // taille de la feuille ; largeur du joint (3 mm sur le panneau du magasin)
const teinteUnieTiber = () => { // en attendant l'image : la teinte moyenne du carreau
  const unie = new THREE.DataTexture(new Uint8Array([218, 200, 177, 255]), 1, 1); unie.colorSpace = THREE.SRGBColorSpace; unie.needsUpdate = true; return unie;
};
const aspectsTiber = [teinteUnieTiber(), teinteUnieTiber(), teinteUnieTiber()].map(value => ({ value })); // piqué fin, piqué marqué, nuageux
let aspectsTiberCharges = -1; // -1 : pas demandés ; ensuite, nombre d'images arrivées
function chargerAspectsTiber() {
  if (aspectsTiberCharges >= 0) return; // déjà demandés
  aspectsTiberCharges = 0;
  aspectsTiber.forEach((aspect, rang) => chargeurTextures.load(`textures/tiber-light-${rang + 1}${TELEPHONE ? '-telephone' : ''}.jpg`, image => { // deux fois moins de points au téléphone
    image.colorSpace = THREE.SRGBColorSpace; image.wrapS = image.wrapT = THREE.RepeatWrapping; // chaque feuille se répète sans raccord
    image.anisotropy = rendu.capabilities.getMaxAnisotropy(); // reste nette vue en biais
    aspect.value.dispose(); aspect.value = image; aspectsTiberCharges++; // remplace la teinte unie
    if (rang === 0 && carrelageChoisi === 'tiberLight') poserCarrelageChoisi(); // la première est l'image principale des sols déjà affichés
  }, undefined, () => console.warn(`Aspect ${rang + 1} du Tiber Light introuvable : teinte unie gardée`)));
}
// Une case par demi-module de 15 cm (les bandes romaines se décalent d'un demi) : [tirage du carreau, aspect et second tirage, place de la case dans son carreau, taille du carreau en modules].
function planDePose() {
  const cases = MOTIFS.tiberLight.cases * 2, donnees = new Uint8Array(cases * cases * 4); // quatre nombres par case
  const aspectCase = new Int8Array(cases * cases).fill(-1), dejaPoses = [0, 0, 0]; // aspect de chaque case posée, nombre de carreaux par aspect
  const place = (colonne, ligne) => ((ligne + cases) % cases) * cases + (colonne + cases) % cases; // numéro d'une case, la pose se répète
  MOTIFS.tiberLight.rects.forEach((carreau, numero) => { // chaque carreau de la pose
    const [colonne, ligne, largeur, hauteur] = carreau.map(cote => cote * 2); // en demi-modules
    const voisins = [0, 0, 0]; // combien de cases voisines ont déjà chaque aspect
    const compter = (x, y) => { const aspect = aspectCase[place(x, y)]; if (aspect >= 0) voisins[aspect]++; };
    for (let droite = 0; droite < largeur; droite++) { compter(colonne + droite, ligne - 1); compter(colonne + droite, ligne + hauteur); } // au-dessus et en dessous
    for (let bas = 0; bas < hauteur; bas++) { compter(colonne - 1, ligne + bas); compter(colonne + largeur, ligne + bas); } // à gauche et à droite
    const aspect = [0, 1, 2].sort((a, b) => voisins[a] - voisins[b] || dejaPoses[a] - dejaPoses[b])[0]; // le moins présent autour, puis le moins posé
    dejaPoses[aspect]++;
    for (let droite = 0; droite < largeur; droite++) for (let bas = 0; bas < hauteur; bas++) aspectCase[place(colonne + droite, ligne + bas)] = aspect;
    const tirage = (numero * 7919 + 13) % 256, second = aspect + 3 * ((numero * 104729 + 71) % 83); // toujours les mêmes d'une ouverture à l'autre
    for (let droite = 0; droite < largeur; droite++) for (let bas = 0; bas < hauteur; bas++) // chacune de ses cases
      donnees.set([tirage, second, droite + 8 * bas, (largeur + 8 * hauteur) / 2], 4 * (((ligne + bas) % cases) * cases + (colonne + droite) % cases));
  });
  const plan = new THREE.DataTexture(donnees, cases, cases); plan.needsUpdate = true; // sans lissage : chaque case garde ses nombres exacts
  return plan;
}
const planTiber = { value: planDePose() }, casesTiber = { value: MOTIFS.tiberLight.cases }; // pose montrée, partagée par tous les sols
// (Claude, 29/12/2026) Teinte du joint : celle du nuancier, un peu assombrie parce qu'il est en creux entre deux carreaux. Le bouton « Voir les joints » les
// fonce franchement, pour comparer les poses : le Safari sand a presque la couleur du carreau.
const OMBRE_CREUX = 0.72, JOINT_MARQUE = '#4a3c2b'; // part de lumière qui reste au fond du joint ; brun du mode « voir »
let jointsMarques = false; // réglage de cet écran seulement, jamais partagé
const teinteJoint = couleur => jointsMarques ? couleur.set(JOINT_MARQUE) : couleur.set(JOINTS_KIESEL[jointChoisi].teinte).multiplyScalar(OMBRE_CREUX);
const jointTiber = { value: teinteJoint(new THREE.Color()) }; // couleur du joint, partagée par tous les sols
// Calcul ajouté à la matière : remplace la simple lecture d'image de three.js.
function calculTiber(shader) {
  Object.assign(shader.uniforms, boiteReflet, { planTiber, casesTiber, aspect2Tiber: aspectsTiber[1], aspect3Tiber: aspectsTiber[2], jointTiber }); // reflets communs, plan de pose, joint
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform highp sampler2D planTiber; uniform float casesTiber; uniform sampler2D aspect2Tiber; uniform sampler2D aspect3Tiber; uniform vec3 jointTiber;')
    .replace('#include <map_fragment>', `
      vec2 placeTiber = vec2(vMapUv.x, -vMapUv.y) * casesTiber; // place au sol, en modules, du haut vers le bas du plan
      vec2 caseTiber = floor(placeTiber * 2.0); // demi-module de 15 cm sous ce point
      vec4 ficheTiber = floor(texelFetch(planTiber, ivec2(mod(caseTiber, casesTiber * 2.0)), 0) * 255.0 + 0.5); // son carreau
      vec2 dansCarreau = vec2(mod(ficheTiber.b, 8.0), floor(ficheTiber.b / 8.0)) * 0.5 + placeTiber - caseTiber * 0.5; // place dans le carreau
      vec2 tailleCarreau = vec2(mod(ficheTiber.a, 8.0), floor(ficheTiber.a / 8.0)); // largeur et hauteur, en modules
      vec2 variationX = dFdx(placeTiber), variationY = dFdy(placeTiber); // ce que couvre un point de l'écran
      // Morceau de feuille : décalage, quart de tour et miroir tirés pour ce carreau, pour que deux voisins ne se ressemblent pas.
      float quartTiber = mod(ficheTiber.r, 4.0), aspectTiber = mod(ficheTiber.g, 3.0), miroirTiber = mod(floor(ficheTiber.r / 4.0), 2.0) < 0.5 ? 1.0 : -1.0;
      mat2 sensTiber = quartTiber < 0.5 ? mat2(1, 0, 0, 1) : quartTiber < 1.5 ? mat2(0, 1, -1, 0) : quartTiber < 2.5 ? mat2(-1, 0, 0, -1) : mat2(0, -1, 1, 0);
      sensTiber = mat2(miroirTiber, 0, 0, 1) * sensTiber * ${(CARRELAGES.tiberLight.module / FEUILLE_TIBER_CM).toFixed(6)}; // des modules à la feuille
      vec2 lieuTiber = sensTiber * dansCarreau + ficheTiber.rg * vec2(0.6180, 0.7549), pasX = sensTiber * variationX, pasY = sensTiber * variationY; // place dans la feuille
      vec3 couleurTiber = aspectTiber < 0.5 ? textureGrad(map, lieuTiber, pasX, pasY).rgb // aspect de ce carreau : piqué fin,
        : aspectTiber < 1.5 ? textureGrad(aspect2Tiber, lieuTiber, pasX, pasY).rgb : textureGrad(aspect3Tiber, lieuTiber, pasX, pasY).rgb; // piqué marqué ou nuageux
      // Joint : part du point de l'écran couverte par le trait, donc jamais d'escalier ni de scintillement au loin.
      vec2 finesse = max(sqrt(variationX * variationX + variationY * variationY), vec2(1e-5)); // taille d'un point de l'écran au sol
      vec2 bord = min(dansCarreau, tailleCarreau - dansCarreau); // distance au bord le plus proche
      const float demiJoint = ${(JOINT_TIBER_CM / 2 / CARRELAGES.tiberLight.module).toFixed(6)}; // demi-largeur, en modules
      vec2 couvert = clamp((min(bord + finesse * 0.5, vec2(demiJoint)) - max(bord - finesse * 0.5, vec2(-demiJoint))) / finesse, 0.0, 1.0);
      diffuseColor.rgb *= mix(couleurTiber, jointTiber, max(couvert.x, couvert.y));`);
}
function materiauTiber(module) {
  chargerAspectsTiber(); const image = aspectsTiber[0].value; // mêmes images pour toutes les pièces
  image.repeat.setScalar(1 / (MOTIFS.tiberLight.cases * M(module))); // une répétition = la pose complète, comme dans le calepinage
  const materiau = new THREE.MeshStandardMaterial({ map: image, roughness: 0.62 }); // grès mat légèrement satiné
  materiau.defines.TIBER = ''; materiau.onBeforeCompile = calculTiber; // sa propre version du calcul
  return materiau;
}

function materiauSol(p, ph) {
  // carrelageAvant : côté des carreaux actuels (cm) ; carrelageApres : { motif, module }.
  if (ph === 'avant' && p.carrelageAvant) return materiauCarrelage(p, { motif: 'carre', module: p.carrelageAvant });
  if (ph === 'apres' && p.carrelageApres) {
    const materiau = materiauCarrelage(p, carrelageDe(p)); // (Claude, 29/12/2026) carrelage choisi avec 🧱
    if (p.carrelageApres.motif === 'romaCelio') solsAuChoix.push({ piece: p, materiau }); // à changer quand on bascule
    return materiau;
  }
  return new THREE.MeshStandardMaterial({ color: p.sol, roughness: 0.85 });
}
// (Claude, 29/12/2026) Sols dont le carrelage se choisit : partout où la maquette prévoit le Roma Celio (la buanderie garde son lino).
const solsAuChoix = []; // { piece, materiau }
function carrelageDe(p) {
  return p.carrelageApres.motif === 'romaCelio' ? { motif: carrelageChoisi, module: CARRELAGES[carrelageChoisi].module } : p.carrelageApres; // motif et taille du module
}
// Remplace le carrelage sur place : même matériau, nouvelles images (la frise du chantier et les autres outils ne voient rien changer).
function poserCarrelageChoisi() {
  for (const { piece, materiau } of solsAuChoix) {
    const nouveau = materiauCarrelage(piece, carrelageDe(piece)); // images du carrelage choisi, placées pour cette pièce
    if (materiau.bumpMap) { materiau.map.dispose(); materiau.bumpMap.dispose(); } // libère les copies du Roma Celio ; les feuilles du Tiber sont partagées
    materiau.map = nouveau.map; materiau.bumpMap = nouveau.bumpMap; materiau.bumpScale = nouveau.bumpScale; materiau.roughness = nouveau.roughness; // teinte, relief, brillance
    if (nouveau.defines.TIBER === undefined) { delete materiau.defines.TIBER; delete materiau.onBeforeCompile; } // calcul ordinaire
    else { materiau.defines.TIBER = ''; materiau.onBeforeCompile = calculTiber; } // calcul du Tiber
    materiau.dispose(); // (Claude, 29/12/2026) oublie l'ancien calcul : sinon, au retour sur le Tiber, three.js le reprend sans le plan de pose et le sol disparaît
    materiau.needsUpdate = true; // à redessiner
  }
}
// (Claude, 29/12/2026) Change la couleur du joint : une seule valeur envoyée à la carte graphique, donc immédiat.
function poserJointChoisi() { teinteJoint(jointTiber.value); }

// (Claude, 29/12/2026) Change la pose : nouveau plan envoyé à la carte graphique, mêmes images de carreau.
function poserPoseChoisie() {
  appliquerPose(); // dessin et textes
  planTiber.value.dispose(); planTiber.value = planDePose(); casesTiber.value = MOTIFS.tiberLight.cases; // plan lu par le calcul du sol
  aspectsTiber[0].value.repeat.setScalar(1 / (MOTIFS.tiberLight.cases * M(CARRELAGES.tiberLight.module))); // une répétition = la pose complète
}

// Forme d'une pièce percée d'un rectangle [x0, y0, x1, y1] (trémie), si le rectangle
// tombe dans la pièce ; sinon null. Le trou est gardé 1 cm à l'intérieur du contour.
function formeTrouee(poly, [x0, y0, x1, y1]) {
  if (!dans(poly, (x0 + x1) / 2, (y0 + y1) / 2)) return null;
  const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]);
  const a = Math.max(x0, Math.min(...xs) + 1), b = Math.min(x1, Math.max(...xs) - 1);
  const c = Math.max(y0, Math.min(...ys) + 1), d = Math.min(y1, Math.max(...ys) - 1);
  const forme = formeDe(poly);
  forme.holes.push(new THREE.Path([[a, c], [a, d], [b, d], [b, c]].map(([x, y]) => new THREE.Vector2(M(x), M(y)))));
  const geo = new THREE.ShapeGeometry(forme);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

const plafonds = [];
const plafondsRdc = []; // plafonds des pièces du RDC, montrés en transparence (bouton Plafonds)
for (const p of pieces) {
  const geo = new THREE.ShapeGeometry(formeDe(p.poly));
  geo.rotateX(-Math.PI / 2); // (x, y) du plan → (X, -Z)
  // Un sol par phase quand il change : carrelage actuel en « avant », futur sol en « après ».
  const deuxSols = !p.phase && (p.carrelageAvant || p.carrelageApres);
  for (const ph of deuxSols ? ['avant', 'apres'] : [p.phase]) {
    const solPiece = new THREE.Mesh(geo, materiauSol(p, ph));
    solPiece.position.y = 0.001;
    ajouter(solPiece, ph, false);
  }
  // Le plafond de la pièce où arrive l'escalier est percé par la trémie.
  const plafond = new THREE.Mesh(etage ? formeTrouee(p.poly, etage.tremie) || geo : geo, matPlafond);
  plafond.position.y = H;
  // Le plafond fait de l'ombre : le soleil n'entre que par les fenêtres.
  ajouter(plafond, p.phase, true);
  plafonds.push(plafond);
  plafondsRdc.push(plafond);
  // plafondChoixZones : zones possibles du plafond peint, une seule combinaison montrée à la
  // fois (sélecteur « 🎨 Plafond cuisine »). Elles remplacent alors plafondPeint.
  if (p.plafondChoixZones) {
    const couleur = p.plafondPeint?.[0]?.couleur || '#aecba0';
    p.plafondChoixZones.forEach((poly, k) => {
      const g = new THREE.ShapeGeometry(formeDe(poly));
      g.rotateX(-Math.PI / 2);
      const peint = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.95, side: THREE.DoubleSide }));
      peint.position.y = H - 0.004 - k * 0.0005;
      peint.userData.peint = true;
      ajouter(peint, p.phase, false);
      plafonds.push(peint);
      plafondsRdc.push(peint);
      zonesPlafondChoix.push({ piece: p, k, mesh: peint });
    });
  }
  // plafondPeint : [{ poly, couleur }] = zone du plafond peinte (ex. au-dessus de la cuisine).
  for (const z of p.plafondChoixZones ? [] : p.plafondPeint || []) {
    const g = new THREE.ShapeGeometry(formeDe(z.poly));
    g.rotateX(-Math.PI / 2);
    const peint = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: z.couleur, roughness: 0.95, side: THREE.DoubleSide }));
    peint.position.y = H - 0.004;
    peint.userData.peint = true;
    ajouter(peint, p.phase, false);
    plafonds.push(peint);
    plafondsRdc.push(peint);
  }
}

// Pièces de part et d'autre d'une ouverture (à une demi-épaisseur de mur + 15 cm).
function piecesAutour(m, o) {
  const [ax, ay] = m.a, [bx, by] = m.b, lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg;
  const mx = ax + ux * (o.pos + o.largeur / 2), my = ay + uy * (o.pos + o.largeur / 2), d = m.ep / 2 + 15;
  return pieces.filter(p => (!p.phase || !m.phase || p.phase === m.phase) &&
    (dans(p.poly, mx - uy * d, my + ux * d) || dans(p.poly, mx + uy * d, my - ux * d)));
}

// Sol continu sous les portes et les passages entre deux pièces (pas de seuil) :
// sans ça, on voit l'herbe dans l'épaisseur du mur. Même sol que la première pièce.
for (const m of murs) for (const o of m.ouvertures || []) {
  if (o.type === 'fenetre' || o.allege > 0) continue;
  const lieux = piecesAutour(m, o);
  if (lieux.length < 2) continue;
  const [ax, ay] = m.a, [bx, by] = m.b, lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg;
  const e = m.ep / 2 + 1, s0 = o.pos, s1 = o.pos + o.largeur;
  const coin = (s, d) => [ax + ux * s - uy * d, ay + uy * s + ux * d];
  const geo = new THREE.ShapeGeometry(formeDe([coin(s0, -e), coin(s1, -e), coin(s1, e), coin(s0, e)]));
  geo.rotateX(-Math.PI / 2);
  const p = lieux[0];
  const deuxSols = !p.phase && (p.carrelageAvant || p.carrelageApres);
  const phases = m.phase ? [m.phase] : p.phase ? [p.phase] : deuxSols ? ['avant', 'apres'] : [undefined];
  for (const ph of phases) {
    const raccord = new THREE.Mesh(geo, materiauSol(p, ph));
    raccord.position.y = 0.0012;
    ajouter(raccord, ph, false);
  }
}

// ---------- Éclairage intérieur (bouton Lumière) ----------
// Un spot au plafond au centre de chaque pièce, ou aux points « lampes » de la pièce.
// Lumière sans ombres portées pour rester fluide sur téléphone.
const lampes = [];
const matSpot = new THREE.MeshStandardMaterial({ color: '#f4f1ea', emissive: '#000000', roughness: 0.4 });
for (const p of pieces) {
  const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]);
  const points = p.lampes || [[(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]];
  for (const [x, y] of points) {
    const lampe = new THREE.PointLight('#fff0dc', 0, 0, 2); // blanc chaud (3000 K environ)
    // (02/12) Spot encastré : la lumière part du plan du plafond (1 cm au-dessus, dans
    // l'épaisseur) : elle éclaire la pièce sans dessiner de tache claire au plafond, ce qu'un
    // spot encastré ne fait pas (à 12 cm sous le plafond, puis à 1 cm, il restait un halo).
    lampe.position.set(M(x), H + 0.01, -M(y));
    lampe.userData.phase = p.phase;
    scene.add(lampe);
    elements.push(lampe);
    lampes.push(lampe);
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 20), matSpot);
    spot.position.set(M(x), H - 0.006, -M(y));
    ajouter(spot, p.phase, false);
    plafonds.push(spot); // caché en vue d'ensemble, comme le plafond
  }
}
// Les spots n'éclairent qu'en visite : en vue d'ensemble, sans plafond, ils éblouiraient.
let lumiere = true;
// (04/12, Yoann : « ça lag sur le téléphone ») 43 lampes étaient comptées dans le calcul de
// CHAQUE pixel, même éteintes. Désormais seules les plus proches de soi sont actives : 8 sur
// le PC, 4 sur le téléphone (les autres, loin ou derrière les murs, n'éclairaient presque pas).
// Le nombre de lampes actives reste toujours le même : pas de recompilation des matières.
const MAX_LAMPES = TELEPHONE ? 4 : 8;
let lampesAllumees = false, pointDeVue = null; // pointDeVue : position de la caméra (mise par la boucle)
const vLampeA = new THREE.Vector3(), vLampeB = new THREE.Vector3();
function parentsVisibles(objet) {
  for (let p = objet.parent; p; p = p.parent) if (!p.visible) return false;
  return true;
}
function choisirLampes() {
  const points = lampes.filter(l => l.isPointLight);
  const allumables = points.filter(l => l.userData.allumable !== false && parentsVisibles(l));
  if (pointDeVue) allumables.sort((a, b) => a.getWorldPosition(vLampeA).distanceToSquared(pointDeVue) - b.getWorldPosition(vLampeB).distanceToSquared(pointDeVue));
  const choisies = new Set(allumables.slice(0, MAX_LAMPES));
  // Complète avec des lampes éteintes pour garder toujours le même nombre actif.
  const total = Math.min(MAX_LAMPES, points.length), bouche = new Set();
  for (const l of points) if (choisies.size + bouche.size < total && !choisies.has(l)) bouche.add(l);
  for (const l of points) {
    l.visible = choisies.has(l) || bouche.has(l);
    l.intensity = lampesAllumees && choisies.has(l) ? (l.userData.puissance ?? 5) * 0.5 : 0;
  }
}
function reglerLampes(visite) {
  // (02/12) × 0,5 : la lumière du ciel (reflets) éclaire déjà les pièces ; à pleine force,
  // les murs proches d'un spot viraient au blanc.
  lampesAllumees = lumiere && visite;
  reglerClartePlafondPeint(); // (Claude, 29/12/2026) le plafond peint suit les lampes, comme les murs
  for (const l of lampes) if (!l.isPointLight) l.intensity = lampesAllumees ? (l.userData.puissance ?? 5) * 0.5 : 0;
  choisirLampes();
  matSpot.emissive.set(lumiere ? '#fff1d6' : '#000000');
  invaliderSondes(); // (02/12) la lumière a changé : les photos des pièces sont à refaire
  document.getElementById('lumiere')?.setAttribute('aria-pressed', String(lumiere));
}
document.getElementById('lumiere')?.addEventListener('click', () => {
  lumiere = !lumiere;
  reglerLampes(mode === 'visite');
});

for (const o of objets) {
  // (Claude, 16/12/2026) Nombre d'éléments et d'obstacles avant cet objet : ce qui s'ajoute
  // ensuite lui appartient (sert au bouton « Cuisine », voir marquerCuisine plus bas).
  const elementsAvant = elements.length, obstaclesAvant = obstacles.length;
  // Marque la cuisine Ixina une fois l'objet construit (appelé en fin de tour de boucle)
  const marquerCuisine = () => {
    // Objet hors cuisine : rien à marquer
    if (!o.cuisineIxina) return;
    // Chaque morceau 3D de l'objet est marqué « cuisine » pour pouvoir le cacher
    for (const element of elements.slice(elementsAvant)) element.userData.cuisineIxina = true;
    // Ses obstacles aussi : cuisine cachée, on peut traverser en visite
    for (const obstacle of obstacles.slice(obstaclesAvant)) obstacle.cuisineIxina = true;
  };
  if (o.type === 'escalier') escalier(o);
  else if (o.type === 'tabouret') tabouret(o);
  else if (o.type === 'meuble') continue; // construits plus bas (mobilier déplaçable)
  else if (o.type === 'ouvrant') continue; // (04/12) façades de cuisine qui s'ouvrent : bloc « Cuisine pour de faux »
  else if (o.type === 'spot') {
    // Spot encastré sous un meuble haut : petit disque et lumière douce vers le bas.
    // Cône vers le bas : sans ombres, une lumière ponctuelle éclairerait aussi l'intérieur
    // de la niche à travers la tablette.
    const lampe = new THREE.SpotLight('#fff0dc', 0, 2.5, 1.0, 0.7, 2);
    lampe.position.set(M(o.x), M(o.z) - 0.01, -M(o.y));
    lampe.target.position.set(M(o.x), 0, -M(o.y));
    Object.assign(lampe.userData, { phase: o.phase, puissance: 2.5 });
    scene.add(lampe, lampe.target);
    elements.push(lampe);
    lampes.push(lampe);
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 16), matSpot);
    spot.position.set(M(o.x), M(o.z) - 0.003, -M(o.y));
    ajouter(spot, o.phase, false);
  } else {
    const h = M(o.h);
    // Briquettes de parement (o.matiere 'briquette') : motif de 45 × 30 cm (2 briquettes de
    // 22 × 6,5 cm par rang, joints de 1 cm), répété sur la largeur et la hauteur du bloc.
    let mapBrique = null;
    if (o.matiere === 'briquette') {
      mapBrique = briquettes().clone();
      mapBrique.needsUpdate = true;
      mapBrique.repeat.set(Math.max(o.p, o.l) / 45, o.h / 30);
    }
    const mat = o.matiere === 'chene'
      ? new THREE.MeshStandardMaterial({ color: o.couleur, map: veinage(), roughness: 0.65 })
      : mapBrique ? new THREE.MeshStandardMaterial({ map: mapBrique, roughness: 0.92 })
      : new THREE.MeshStandardMaterial({ color: o.couleur, roughness: 0.7 });
    const geo = new THREE.BoxGeometry(M(o.l), h, M(o.p));
    if (o.matiere === 'chene') uvBois(geo, M(o.l), h, M(o.p));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(M(o.x + o.l / 2), M(o.z || 0) + h / 2, -M(o.y + o.p / 2));
    // angle (degrés) : tourne l'objet sur lui-même, pour suivre un mur en biais.
    const angle = (o.angle || 0) * Math.PI / 180;
    mesh.rotation.y = angle;
    ajouter(mesh, o.phase);
    if (!o.z) obstacles.push({ cx: mesh.position.x, cz: mesh.position.z, angle, hl: M(o.l) / 2, he: M(o.p) / 2, phase: o.phase });
  }
  marquerCuisine(); // (Claude, 16/12/2026) marque l'objet s'il fait partie de la cuisine Ixina
}

// Briquettes beiges (parement derrière le poêle, Yoann et Sophie 19/11) : 4 rangs décalés de
// 2 briquettes, teintes beiges variées, joints clairs. Une image, clonée par bloc.
function briquettes() {
  if (briquettes.t) return briquettes.t;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#e6dfd2'; x.fillRect(0, 0, 256, 256);
  const teintes = ['#d8c3a0', '#ccb38c', '#e0cfae', '#c8a982', '#d3bb95', '#dcc8a6'];
  let n = 0;
  for (let r = 0; r < 4; r++) {
    const y = r * 64 + 4, dec = r % 2 ? 64 : 0;
    for (let b = -1; b < 3; b++) {
      const bx = b * 128 + dec + 4;
      x.fillStyle = teintes[(n++ * 5 + r) % teintes.length];
      x.fillRect(bx, y, 120, 56);
      // grain : petites taches plus claires / plus foncées
      for (let k = 0; k < 40; k++) {
        x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(90,60,30,0.10)';
        x.fillRect(bx + Math.random() * 116, y + Math.random() * 52, 3 + Math.random() * 4, 2 + Math.random() * 3);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return (briquettes.t = t);
}

// Veinage de chêne clair (gris sur blanc, multiplié par la couleur du meuble) :
// fils fins et ondulés, quelques nœuds. Une seule image pour tous les meubles.
function veinage() {
  if (texteVeinage) return texteVeinage;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 512, 512);
  let graine = 11;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 170; k++) {
    const x0 = hasard() * 512, amp = 2 + hasard() * 6, per = 80 + hasard() * 200, ph = hasard() * 6.3;
    g.strokeStyle = `rgba(120, 90, 50, ${0.05 + hasard() * 0.12})`;
    g.lineWidth = 0.6 + hasard() * 1.8;
    g.beginPath();
    for (let y = 0; y <= 512; y += 8) {
      const x = x0 + amp * Math.sin(y / per * 6.28 + ph);
      y ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  for (let k = 0; k < 4; k++) {
    const x = hasard() * 512, y = hasard() * 512;
    g.strokeStyle = 'rgba(110, 80, 45, 0.18)';
    for (let r = 2; r < 12; r += 3) { g.beginPath(); g.ellipse(x, y, r * 0.6, r * 1.8, 0, 0, 6.3); g.stroke(); }
  }
  // Fentes sombres dans le fil, comme sur l'échantillon Chêne San Rémo.
  for (let k = 0; k < 9; k++) {
    const x0 = hasard() * 512, y0 = hasard() * 512, lg = 60 + hasard() * 220;
    g.strokeStyle = `rgba(60, 45, 32, ${0.35 + hasard() * 0.3})`;
    g.lineWidth = 0.8 + hasard() * 1.2;
    g.beginPath();
    for (let y = 0; y <= lg; y += 6) {
      const x = x0 + Math.sin((y0 + y) / 40) * 2 + (hasard() - 0.5) * 1.5;
      y ? g.lineTo(x, (y0 + y) % 512) : g.moveTo(x, y0);
      if ((y0 + y) % 512 < 6 && y) g.moveTo(x, (y0 + y) % 512);
    }
    g.stroke();
  }
  texteVeinage = new THREE.CanvasTexture(c);
  texteVeinage.wrapS = texteVeinage.wrapT = THREE.RepeatWrapping;
  texteVeinage.colorSpace = THREE.SRGBColorSpace;
  texteVeinage.anisotropy = rendu.capabilities.getMaxAnisotropy();
  return texteVeinage;
}

// (02/12) Trame de tissu : fils croisés fins et un peu irréguliers (relief seulement), répétée
// 6 fois par face pour ne pas paraître grossière sur un canapé.
let texteTrame = null;
function trameTissu() {
  if (texteTrame) return texteTrame;
  const taille = 128, toile = document.createElement('canvas');
  toile.width = toile.height = taille;
  const c = toile.getContext('2d');
  c.fillStyle = '#808080'; c.fillRect(0, 0, taille, taille);
  let graine = 23;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < taille; k += 2) {
    const n = 100 + Math.round(hasard() * 80), m = 100 + Math.round(hasard() * 80);
    c.fillStyle = `rgba(${n},${n},${n},0.7)`; c.fillRect(0, k, taille, 1);   // fils de trame
    c.fillStyle = `rgba(${m},${m},${m},0.5)`; c.fillRect(k, 0, 1, taille);   // fils de chaîne
  }
  texteTrame = new THREE.CanvasTexture(toile);
  texteTrame.wrapS = texteTrame.wrapT = THREE.RepeatWrapping;
  texteTrame.repeat.set(6, 6);
  return texteTrame;
}

// UV d'une boîte à l'échelle réelle (une image de veinage = 80 cm), pour que le bois
// ne soit pas étiré. Le fil suit la plus grande longueur de chaque face (vertical sur
// les colonnes, en long sur les plans de travail, la crédence et les meubles hauts).
function uvBois(geo, l, h, p) {
  const uv = geo.attributes.uv, echelle = 0.8;
  // Ordre des faces d'une BoxGeometry : +x, -x, +y, -y, +z, -z (4 sommets chacune).
  const tailles = [[p, h], [p, h], [l, p], [l, p], [l, h], [l, h]];
  for (let f = 0; f < 6; f++) {
    const [tu, tv] = tailles[f], tourner = tu > tv;
    for (let k = f * 4; k < f * 4 + 4; k++) {
      const u = uv.getX(k) * tu / echelle, v = uv.getY(k) * tv / echelle;
      tourner ? uv.setXY(k, v, u) : uv.setXY(k, u, v);
    }
  }
  uv.needsUpdate = true;
}

// Tabouret de bar : assise ronde rembourrée, petit dossier, 4 pieds fins et repose-pieds.
// x, y : centre (cm) ; assise : hauteur d'assise ; dos : côté du dossier (angle en degrés,
// 0 = vers l'est, 90 = vers le nord, 180 = vers l'ouest).
// ---------- Mobilier déplaçable ----------
// Meubles modélisés d'après les photos (table, chaises, vaisselier, meuble bas).
// x, y : centre (cm) ; angle (degrés) : 0 = façade vers le sud (−y), -90 = vers l'ouest,
// 90 = vers l'est, 180 = vers le nord. Repère du modèle : largeur sur X, profondeur
// sur Z, façade (ou devant de l'assise) côté +Z. Les positions déplacées par le foyer
// sont enregistrées (Supabase dans l'appli, navigateur sinon) et remplacent celles-ci.
const meubles = [];
let positionsMeubles = {};
try { positionsMeubles = window.MAISON_MOBILIER || JSON.parse(localStorage.getItem('maquette-mobilier') || '{}'); } catch { positionsMeubles = {}; }
// Version de la disposition : quand les places d'origine sont refaites, les positions
// enregistrées avant ne valent plus et sont ignorées (une seule fois).
const VERSION_MOBILIER = 3; // 3 : salon recalé sur les photos du 16/11/2026
// Objets ajoutés par le foyer (achats prévus…) : { id, nom, modele, l, p, h, couleur… }.
// Ils survivent à un changement de version (ils repartent alors en réserve).
const ajouts = Array.isArray(positionsMeubles?._ajouts) ? positionsMeubles._ajouts : [];
if (positionsMeubles?._version !== VERSION_MOBILIER) positionsMeubles = {};
const matsMeuble = {};
function matMeuble(nom) {
  if (matsMeuble[nom]) return matsMeuble[nom];
  // Une couleur « #rrggbb » donne un matériau uni (tissus, laqués, linge).
  // (02/12) Tissus : trame fine en relief, mate.
  // (02/12) Textures photo : trame de tissu, fil du bois (relief + brillance variable), métal brossé.
  if (nom[0] === '#') return (matsMeuble[nom] = new THREE.MeshStandardMaterial({ color: nom, roughness: 0.9, normalMap: texturePhoto('tissu-normale', 6), normalScale: new THREE.Vector2(0.45, 0.45) }));
  const bois = (couleur) => new THREE.MeshStandardMaterial({ color: couleur, map: veinage(), roughness: 0.75,
    normalMap: texturePhoto('bois-normale'), normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: texturePhoto('bois-rugosite') });
  const metal = (couleur, rugosite, metallique) => new THREE.MeshStandardMaterial({ color: couleur, roughness: rugosite, metalness: metallique,
    normalMap: texturePhoto('metal-normale'), normalScale: new THREE.Vector2(0.3, 0.3) });
  const defs = {
    chene: () => bois('#c99a63'), cheneFonce: () => bois('#8f6a47'), teck: () => bois('#c9904f'), lattes: () => bois('#7a5536'),
    bambou: () => bois('#c79a5c'), // (04/12) lampadaire du salon
    pin: () => bois('#d6a86c'), boisClair: () => bois('#dcc19a'), boisFonce: () => bois('#5e4330'),
    noir: () => new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.5 }),
    inox: () => metal('#b9bcbf', 0.3, 0.7),
    miroir: () => new THREE.MeshStandardMaterial({ color: '#dfe7ea', roughness: 0.05, metalness: 0.9 }),
    ombre: () => new THREE.MeshStandardMaterial({ color: '#4a4640', roughness: 1 }),
    ecran: () => new THREE.MeshStandardMaterial({ color: '#0d0f12', roughness: 0.2, metalness: 0.3 }),
    porcelaine: () => new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: 0.2 }),
    gris: () => new THREE.MeshStandardMaterial({ color: '#8a8d90', roughness: 0.6 }),
    blanc: () => new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.55 }),
    metalNoir: () => metal('#1e1f21', 0.45, 0.4),
    metalBlanc: () => new THREE.MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.4, metalness: 0.2 }),
    ceramique: () => new THREE.MeshStandardMaterial({ color: '#6c6a67', roughness: 0.5, bumpMap: grainCrepi, bumpScale: 0.4 }),
    vitre: () => new THREE.MeshStandardMaterial({ color: '#d7e3ea', transparent: true, opacity: 0.35, roughness: 0.1 }),
    joint: () => new THREE.MeshStandardMaterial({ color: '#b9b4aa', roughness: 0.8 }),
    poignee: () => new THREE.MeshStandardMaterial({ color: '#8a6a3a', roughness: 0.4, metalness: 0.6 }),
  };
  return (matsMeuble[nom] = defs[nom]());
}
// Pavé (cm) centré en (x, y, z) dans le repère du meuble, y = hauteur du centre.
// (04/12) Abat-jour en bandes de papier tressées : texture dessinée une fois (rangs de tuiles
// arrondies décalés d'une demi-tuile, fentes lumineuses entre les rangs), éclairée de l'intérieur.
function matAbatJourTresse() {
  if (matAbatJourTresse.mat) return matAbatJourTresse.mat;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d'), rangs = 6, parRang = 12, hr = c.height / rangs, lt = c.width / parRang;
  x.fillStyle = '#fff6df'; x.fillRect(0, 0, c.width, c.height); // la lumière entre les bandes
  for (let r = 0; r < rangs; r++) for (let k = -1; k <= parRang; k++) {
    const x0 = k * lt + (r % 2 ? lt / 2 : 0) + 3, y0 = r * hr + 4;
    const degrade = x.createLinearGradient(x0, 0, x0 + lt - 6, 0);
    degrade.addColorStop(0, '#d9d6cf'); degrade.addColorStop(0.5, '#f1eee7'); degrade.addColorStop(1, '#d9d6cf');
    x.fillStyle = degrade;
    x.beginPath(); x.roundRect(x0, y0, lt - 6, hr - 8, 14); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return (matAbatJourTresse.mat = new THREE.MeshStandardMaterial({ map: t, emissive: '#6b604c', emissiveMap: t, roughness: 0.95, side: THREE.DoubleSide }));
}
function piece3d(g, l, h, p, x, y, z, mat, rx = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(M(l), M(h), M(p)), matMeuble(mat));
  m.position.set(M(x), M(y), M(z));
  m.rotation.set(rx, 0, rz);
  g.add(m);
  return m;
}
// Barre ou lame (cm) tendue entre deux points a et b [x, y, z] du repère du meuble.
function barre3d(g, a, b, larg, ep, mat) {
  const A = new THREE.Vector3(...a.map(M)), B = new THREE.Vector3(...b.map(M)), d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.BoxGeometry(M(larg), d.length(), M(ep)), matMeuble(mat));
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.add(m);
  return m;
}
// Table à rallonge : pose les deux moitiés et la rallonge (fermée 200 cm, dépliée 340 cm).
function deplierTable(g, ouvert) {
  const r = g.rallonge;
  if (!r) return;
  r.ouvert = ouvert;
  for (const m of r.moities) m.position.z = M(m.userData.sens * (ouvert ? 120 : 50));
  r.allonge.visible = ouvert;
  // Emprise pour la marche : la longueur change avec la rallonge.
  if (g.userData.obstacle) g.userData.obstacle.he = M(ouvert ? 170 : 100);
}
// Déplie ou replie la table (bouton de la barre, ou A/B au casque en visant la table).
function basculerRallonge(g) {
  deplierTable(g, !g.rallonge.ouvert);
  rallongeOuverte = g.rallonge.ouvert;
  caleTableBanquette();
  sauverMeubles();
}
let rallongeOuverte = !!positionsMeubles._rallonge;
const MODELES = {
  // Table à rallonge (photos de Yoann, 16/11) : plateau céramique gris 200 × 95 en deux
  // moitiés (joint au milieu), chant brun, ceinture noire, et sur chaque grand côté deux
  // pieds en V (deux lames noires jointes au sol, l'une penchée vers le bout de la table).
  // (04/12, Yoann) La rallonge se déplie : table fermée 200 cm (comme avant), dépliée 340 cm.
  // Deux moitiés de 100 cm (plateau, ceinture, pieds) qui s'écartent de 70 cm chacune, et une
  // rallonge en bois de 140 cm au milieu. État partagé par le foyer (« _rallonge » dans le mobilier).
  table: { l: 95, p: 200, construire(g) {
    const moities = [-1, 1].map(sz => {
      const m = new THREE.Group();
      piece3d(m, 95, 1.2, 100, 0, 75.4, 0, 'ceramique');
      piece3d(m, 95, 1, 100, 0, 74.3, 0, 'boisFonce');
      piece3d(m, 95, 0.2, 0.4, 0, 76.05, -50 * sz, 'noir'); // joint côté rallonge
      piece3d(m, 84, 7, 88, 0, 70.3, -6 * sz, 'metalNoir');
      for (const sx of [-1, 1]) {
        const pied = [sx * 44, 0, sz * 16];
        barre3d(m, pied, [sx * 39, 67, sz * 2], 7, 2, 'metalNoir');
        barre3d(m, pied, [sx * 39, 67, sz * 36], 7, 2, 'metalNoir');
      }
      m.userData.sens = sz;
      g.add(m);
      return m;
    });
    const allonge = new THREE.Group();
    piece3d(allonge, 95, 1.2, 140, 0, 75.4, 0, 'chene'); // la rallonge est couleur bois (Yoann, 04/12)
    piece3d(allonge, 95, 1, 140, 0, 74.3, 0, 'boisFonce');
    piece3d(allonge, 84, 7, 140, 0, 70.3, 0, 'metalNoir');
    g.add(allonge);
    g.rallonge = { moities, allonge, ouvert: false };
    deplierTable(g, !!positionsMeubles._rallonge);
  } },
  // Chaise en chêne massif : assise 44 × 43 à 46 cm, dossier plein.
  chaise: { l: 44, p: 46, construire(g, o) {
    const b = o.teinte || 'chene';
    piece3d(g, 44, 4, 43, 0, 45, 1, b);
    for (const sx of [-1, 1]) {
      piece3d(g, 4, 45, 4, sx * 19, 22.5, 19, b);            // pieds avant
      piece3d(g, 4, 88, 4, sx * 19, 44, -20, b, -0.06);      // montants arrière
    }
    piece3d(g, 42, 20, 2.5, 0, 76, -21, b, -0.08);           // dossier
  } },
  // Chaise pliante de bistrot : armature blanche, lattes de bois.
  // Photos de Yoann (16/11) : de face, pieds droits avec une barre en bas ; de côté, les
  // pieds se croisent en X (le montant du dossier descend jusqu'au pied avant, le pied
  // arrière part de l'avant de l'assise). Assise 5 lattes, dossier 2 lattes.
  chaisePliante: { l: 42, p: 46, construire(g) {
    for (let k = 0; k < 5; k++) piece3d(g, 40, 1.5, 6.5, 0, 45, -15 + k * 7.6, 'boisClair');
    for (const sx of [-1, 1]) {
      const x = sx * 19;
      barre3d(g, [x, 0, 15], [x, 45, -18], 2, 1.2, 'metalBlanc');   // pied avant → arrière de l'assise
      barre3d(g, [x, 45, -18], [x, 88, -22], 2.5, 1.2, 'metalBlanc'); // montant du dossier
      barre3d(g, [x, 44, 17], [x, 0, -17], 1.6, 1.6, 'metalBlanc');  // pied arrière, croise le premier
      barre3d(g, [x, 44, -18], [x, 44, 17], 1.6, 1.6, 'metalBlanc'); // cadre de l'assise
    }
    piece3d(g, 38, 1, 1, 0, 6, 14, 'metalBlanc');   // barre basse entre les pieds avant
    piece3d(g, 38, 1, 1, 0, 6, -16, 'metalBlanc');
    piece3d(g, 44, 6.5, 1.5, 0, 72, -20.5, 'boisClair', -0.1);
    piece3d(g, 46, 7, 1.5, 0, 84, -21.7, 'boisClair', -0.1);
  } },
  // Vaisselier blanc : buffet bas (3 portes, 3 tiroirs) et haut vitré (3 portes coulissantes).
  // Photos de Yoann (16/11) : bas à 3 tiroirs, un tiroir central dessous, 3 portes, boutons
  // blancs, plinthe ; haut à 3 portes coulissantes vitrées de 2 × 2 carreaux, poignées
  // noires encastrées, corniche moulurée.
  // Vaisselier : après travaux, repeint de la couleur de la banquette posée au coin repas
  // (majCouleurVaisselier) ; blanc avant travaux et sans banquette.
  vaisselier: { l: 152, p: 50, construire(g) {
    const peint = vaisselierPeint = matMeuble('blanc').clone();
    const corps = (...a) => { piece3d(g, ...a, 'blanc').material = peint; };
    corps(150, 10, 48, 0, 5, 0);
    corps(146, 76, 45, 0, 48, -0.5);
    corps(154, 3, 51, 0, 87.5, 0.5);
    const z = 22.4, bouton = (x, y) => piece3d(g, 3, 3, 2.5, x, y, z + 1, 'porcelaine');
    piece3d(g, 146, 0.6, 0.4, 0, 71, z, 'joint');
    for (const x of [-24.5, 24.5]) piece3d(g, 0.6, 74, 0.4, x, 47, z, 'joint');
    piece3d(g, 49, 0.6, 0.4, 0, 57, z, 'joint');
    for (const x of [-48, 0, 48]) bouton(x, 78);
    bouton(0, 64); bouton(-30, 46); bouton(30, 46); bouton(-14, 40);
    // Haut vitré (Sophie, 19/11 : « ça fait lourd sans les verres ») : vraie vitrine creuse,
    // intérieur blanc avec une étagère et de la vaisselle, cadres peints, vitres claires.
    // Avant : bloc plein peint derrière les vitres, qui paraissait massif une fois coloré.
    piece3d(g, 144, 113, 1.5, 0, 145.5, -24.3, 'blanc'); // fond
    for (const x of [-71.1, 71.1]) corps(1.8, 113, 36, x, 145.5, -7); // côtés
    piece3d(g, 140, 1.8, 32, 0, 145, -7, 'blanc'); // étagère
    for (const [y0, hA] of [[90.8, 22], [146.8, 22]]) for (let i = 0; i < 6; i++) {
      piece3d(g, hA - 1, hA, 1, -55 + i * 22, y0 + hA / 2, -21, 'porcelaine'); // assiettes debout, face à la vitre
    }
    for (const [y, h] of [[95.5, 13], [145, 6], [195, 14]]) corps(144, h, 2, 0, y, 10.2); // traverses
    for (const [k, x] of [-47, 0, 47].entries()) {
      for (const [dx, w] of [[-21.5, 4], [0, 3], [21.5, 4]]) corps(w, 113, 2, x + dx, 145.5, 10.2); // montants
      for (const dx of [-10.5, 10.5]) for (const y of [122, 168]) piece3d(g, 18, 40, 0.4, x + dx, y, 10.6, 'vitre');
      piece3d(g, 0.6, 108, 0.4, x + 23.5, 145, 11.5, 'joint');
      piece3d(g, 2, 8, 0.5, x + (k === 2 ? -20 : 20), 145, 11.6, 'noir'); // poignée encastrée
    }
    corps(152, 3, 40, 0, 203.5, -6);
    corps(158, 8, 44, 0, 209, -6);
  } },
  // Meuble bas en bois : deux tiroirs vitrés et deux portes coulissantes.
  buffetBois: { l: 112, p: 46, construire(g) {
    piece3d(g, 108, 78, 44, 0, 41, 0, 'teck');
    piece3d(g, 112, 3, 47, 0, 81.5, 0.5, 'teck');
    piece3d(g, 108, 0.6, 0.4, 0, 60, 22.2, 'joint');
    piece3d(g, 0.6, 78, 0.4, 0, 41, 22.2, 'joint');
    for (const x of [-27, 27]) {
      piece3d(g, 30, 7, 0.4, x, 67, 22.3, 'vitre');
      piece3d(g, 8, 2, 1.5, x, 74, 22.6, 'poignee');
    }
  } },

  // ----- Kit paramétrique : chaque meuble de la vidéo est un « ordre » d'une ligne
  // (maison.js, ORDRES) qui donne le modèle, la place et les cotes l × p × h (cm). -----

  // Caisson : corps plein et façades rangées du bas vers le haut. rangs = « T3:20,P2 » :
  // lettre (P porte, T tiroir, V vitrée, M miroir, C coulissante, O niche ouverte),
  // nombre de cases, hauteur (le dernier rang prend le reste). pieds = hauteur des pieds.
  caisson: { construire(g, o) {
    const { l, p, h } = o, m = o.mat || 'blanc', pz = o.pieds || 0, z = p / 2;
    piece3d(g, l, h - pz, p, 0, pz + (h - pz) / 2, 0, m);
    if (pz) for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 3, pz, 3, sx * (l / 2 - 4), pz / 2, sz * (z - 4), o.matPieds || m);
    let y = pz;
    const rangs = String(o.rangs || 'P2').split(',');
    rangs.forEach((r, i) => {
      // « P2 » = 2 portes ; « MP » = une case miroir puis une case porte.
      const lettres = r.match(/^[A-Z]+/)[0], hr = i === rangs.length - 1 ? h - y : +r.split(':')[1];
      const n = lettres.length > 1 ? lettres.length : parseInt(r.slice(1)) || 1, lw = l / n;
      for (let k = 0; k < n; k++) {
        const t = lettres[Math.min(k, lettres.length - 1)];
        const x = -l / 2 + lw * (k + 0.5), yc = y + hr / 2;
        if (t === 'O') {
          // Niche : fond sombre en retrait et tablette au milieu si la niche est haute.
          // Fond de niche : un peu plus sombre que le meuble (un meuble blanc reste blanc).
          piece3d(g, lw - 3, hr - 3, 0.4, x, yc, z + 0.05, o.fond || (m === 'blanc' ? '#d6d1c8' : 'ombre'));
          if (hr > 45) piece3d(g, lw - 3, 1.8, 0.6, x, yc, z + 0.2, m);
          continue;
        }
        piece3d(g, 0.5, hr, 0.5, x - lw / 2 + 0.25, yc, z + 0.1, 'joint');
        piece3d(g, lw, 0.5, 0.5, x, y + 0.25, z + 0.1, 'joint');
        if (t === 'V') piece3d(g, lw - 8, hr - 8, 0.4, x, yc, z + 0.15, 'vitre');
        if (t === 'M') piece3d(g, lw - 8, hr - 10, 0.4, x, yc, z + 0.2, 'miroir');
        if (t === 'T') piece3d(g, Math.min(14, lw / 3), 1.2, 1.5, x, y + hr - 4, z + 0.7, o.poignee || 'poignee');
        if (t === 'P' || t === 'V' || t === 'M') {
          const cote = n === 1 ? 1 : k < n / 2 ? 1 : -1;
          piece3d(g, 1.2, Math.min(14, hr / 3), 1.5, x + cote * (lw / 2 - 4), yc, z + 0.7, o.poignee || 'poignee');
        }
      }
      y += hr;
    });
    piece3d(g, 0.5, h - pz, 0.5, l / 2 - 0.25, pz + (h - pz) / 2, z + 0.1, 'joint');
  } },
  // Bibliothèque blanche à cases décalées (salon, photos du 18/11) : côté gauche et montant droit
  // pleine hauteur ; rang du haut fermé sur 80 % (niche de droite ouverte, livres penchés) ;
  // rang du milieu : petite case à gauche, grande case jusqu'au montant ; rang du bas : une case
  // sur 73 %, vide à droite. Livres en couleurs dans les cases.
  biblioDecalee: { construire(g, o) {
    const { l, p, h } = o, m = o.mat || 'blanc', e = 2, z = 0, X = f => -l / 2 + f * l;
    const planche = (f0, f1, y) => piece3d(g, (f1 - f0) * l, e, p, X((f0 + f1) / 2), y, z, m);
    const montant = (f, y0, y1) => piece3d(g, e, y1 - y0, p, X(f) + (f === 0 ? e / 2 : f === 1 ? -e / 2 : 0), (y0 + y1) / 2, z, m);
    const fond = (f0, f1, y0, y1) => piece3d(g, (f1 - f0) * l - e, y1 - y0, 0.6, X((f0 + f1) / 2), (y0 + y1) / 2, -p / 2 + 0.3, '#e4e0d8');
    const y1 = h * 0.34, y2 = h * 0.64;
    montant(0, 0, h); montant(1, 0, h * 0.97);
    planche(0, 0.8, h - e / 2); planche(0, 1, y2); planche(0, 1, y1); planche(0, 0.73, e / 2);
    montant(0.8, y2, h); montant(0.29, y1, y2); montant(0.73, 0, y1);
    fond(0, 0.8, y2, h); fond(0, 1, y1, y2); fond(0, 0.73, 0, y1);
    // Livres : tranches de couleurs, hauteur et épaisseur variables, un peu en retrait du bord.
    const teintes = ['#f2efe6', '#e8c33a', '#2f8f8a', '#1f2a3a', '#d8552b', '#f0f0ee', '#c43b6b', '#3d7a3a', '#3a5fa8', '#8a6b4a'];
    let n = 0;
    const livres = (f0, f1, yb, hmax) => {
      for (let x = X(f0) + e + 1; x < X(f1) - e - 2;) {
        const ep = 2 + (n * 7 % 5), hl = hmax * (0.72 + (n * 13 % 9) / 40);
        piece3d(g, ep, hl, p * 0.7, x + ep / 2, yb + e / 2 + hl / 2, z + p * 0.08, teintes[n++ % teintes.length]);
        x += ep + 0.3;
      }
    };
    livres(0, 0.8, y2, h - y2 - 4); livres(0.8, 1, y2, h * 0.3);
    livres(0, 0.29, y1, y2 - y1 - 6); livres(0.29, 1, y1, y2 - y1 - 6);
    livres(0, 0.73, 0, y1 - 6);
  } },
  // Banquette de restaurant (module à juxtaposer, 18/11) : pieds métal noir de 12 cm, assise
  // à 47 cm comme les chaises, dossier à coutures verticales, hauteur totale h. Avant = +Z.
  banquetteChr: { construire(g, o) {
    const { l, p } = o, h = o.h || 98, c = o.couleur || '#1f6f78', pied = 12, assise = 47, ep = 16;
    // Pieds arrière 2,5 cm derrière le dossier : contre la plinthe, le dossier ne touche pas le mur.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 3, pied, 3, sx * (l / 2 - 5), pied / 2, sz < 0 ? -p / 2 - 1 : p / 2 - 6, 'noir');
    piece3d(g, l, assise - pied, p - ep, 0, pied + (assise - pied) / 2, ep / 2, c);       // assise
    piece3d(g, l, h - pied, ep, 0, pied + (h - pied) / 2, -p / 2 + ep / 2, c);           // dossier
    const couture = o.couture || '#' + new THREE.Color(c).multiplyScalar(0.62).getHexString(); // un ton plus foncé
    for (let x = -l / 2 + 12.5; x < l / 2 - 1; x += 12.5) piece3d(g, 0.6, h - assise - 6, 0.3, x, assise + (h - assise) / 2, -p / 2 + ep + 0.2, couture);
    piece3d(g, l, 0.8, 0.4, 0, assise - 0.4, p / 2 + 0.2, couture);                        // passepoil de l'assise
  } },
  // Banc Espen (Bronx71, Livin24, 18/11) : 190 × 58 × 79 cm, assise 48 cm, coussin d'assise et
  // dossier séparés en éco-cuir cognac capitonné, structure en métal noir (pieds luge aux bouts).
  banquetteEspen: { construire(g, o) {
    const { l, p } = o, h = o.h || 79, c = o.couleur || '#a0612d', assise = 48, fonce = '#' + new THREE.Color(c).multiplyScalar(0.7).getHexString();
    for (const sx of [-1, 1]) { // luges noires aux deux bouts : 2 montants, traverse basse, traverse sous l'assise
      const x = sx * (l / 2 - 2);
      piece3d(g, 3, h - 1, 3, x, (h - 1) / 2, -p / 2 + 3, 'noir');
      piece3d(g, 3, assise - 10, 3, x, (assise - 10) / 2, p / 2 - 3, 'noir');
      piece3d(g, 3, 3, p - 3, x, 1.5, 0, 'noir');
      piece3d(g, 3, 3, p - 3, x, assise - 11.5, 0, 'noir');
    }
    piece3d(g, l - 4, 3, 3, 0, assise - 11.5, -p / 2 + 3, 'noir'); // longerons
    piece3d(g, l - 4, 3, 3, 0, assise - 11.5, p / 2 - 3, 'noir');
    piece3d(g, l - 6, 3, p - 8, 0, assise - 11.5, 0, '#2a2a2c'); // fond d'assise
    piece3d(g, l - 29, 10, 42.5, 0, assise - 5, 3, c);            // coussin d'assise (161 cm)
    piece3d(g, l - 29, 24, 8, 0, h - 13, -p / 2 + 8, c);          // dossier séparé
    for (const y of [h - 21, h - 13, h - 5]) piece3d(g, l - 31, 0.5, 0.4, 0, y, -p / 2 + 12.2, fonce); // capitons
    for (let x = -(l - 29) / 2 + 20; x < (l - 29) / 2 - 5; x += 20) piece3d(g, 0.5, 9, 0.4, x, assise - 5, 3 + 21.4, fonce);
    piece3d(g, l - 4, 2, 2, 0, h - 1, -p / 2 + 3, 'noir');        // barre haute du dossier
  } },
  // Banc Gino (GGM Möbel, 18/11) : 103,5 × 52,5 × 79 cm, assise 48 cm, similicuir marron, dossier
  // rembourré de 31 cm à coutures verticales et clous décoratifs, pieds acier noir un peu inclinés.
  banquetteGino: { construire(g, o) {
    const { l, p } = o, h = o.h || 79, c = o.couleur || '#6b4a32', assise = 48, fonce = '#' + new THREE.Color(c).multiplyScalar(0.65).getHexString();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pied = piece3d(g, 2.5, assise - 12, 2.5, sx * (l / 2 - 6), (assise - 12) / 2, sz * (p / 2 - 6), 'noir');
      pied.rotation.set(sz * 0.08, 0, -sx * 0.08); // légèrement inclinés vers l'extérieur
    }
    piece3d(g, l - 8, 2, p - 10, 0, assise - 13, 0, 'noir');      // cadre
    piece3d(g, l, 12, p - 8, 0, assise - 6, 4, c);                // assise
    piece3d(g, l, h - assise, 10, 0, assise + (h - assise) / 2, -p / 2 + 5, c); // dossier
    for (let x = -l / 2 + 10; x < l / 2 - 5; x += 10) piece3d(g, 0.5, h - assise - 4, 0.4, x, assise + (h - assise) / 2, -p / 2 + 10.2, fonce);
    for (let x = -l / 2 + 4; x <= l / 2 - 4; x += 4) piece3d(g, 1, 1, 0.6, x, h - 3, -p / 2 + 10.4, '#c9a646'); // clous décoratifs
  } },
  // Lit : sommier, matelas, couette (linge) sur les deux tiers, oreillers ; tete = tête de lit.
  lit: { construire(g, o) {
    // pieds = hauteur des pieds sous le sommier (lit de Marine : pieds en bois, photos du 16/11).
    const { l, p } = o, h = o.h || 45, m = o.mat || 'blanc', pz = o.pieds || 0;
    piece3d(g, l, h - 20 - pz, p, 0, pz + (h - 20 - pz) / 2, 0, m);
    if (pz) for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 5, pz, 5, sx * (l / 2 - 10), pz / 2, sz * (p / 2 - 12), o.matPieds || 'boisClair');
    piece3d(g, l - 2, 20, p - 2, 0, h - 10, 0, '#f4f2ee');
    piece3d(g, l + 3, 5, p * 0.7, 0, h + 1, p * 0.15, o.linge || '#e9e9e6');
    for (const x of l > 110 ? [-l / 4, l / 4] : [0]) piece3d(g, l > 110 ? l / 2 - 10 : l - 20, 12, 35, x, h + 6, -p / 2 + 22, o.oreiller || '#f6f5f2');
    if (o.tete) piece3d(g, l + 4, o.tete, 6, 0, o.tete / 2, -p / 2 - 3, m);
  } },
  // Canapé : assise, dossier, accoudoirs ; meridienne = g ou d (longueur totale lm).
  canape: { construire(g, o) {
    const { l, p } = o, h = o.h || 85, c = o.couleur || '#8e9196';
    piece3d(g, l, 42, p, 0, 21, 0, c);
    // (Claude, 29/12/2026) accoudoirs=30 : accoudoirs larges, de l'avant à l'arrière ; le dossier tient entre les deux (photos du salon).
    const bras = o.accoudoirs || 20, dossier = o.accoudoirs ? l - 2 * bras : l; // largeur d'un accoudoir, longueur du dossier
    piece3d(g, dossier, h, 22, 0, h / 2, -p / 2 + 11, c); // dossier
    for (const s of [-1, 1]) piece3d(g, bras, 62, p, s * (l / 2 - bras / 2), 31, 0, c); // accoudoirs gauche et droit
    const places = o.accoudoirs ? 2 : 3; // deux grands coussins sur le vrai canapé
    for (let k = 1; k < places; k++) piece3d(g, 0.6, 14, p - 24, -l / 2 + bras + k * (l - 2 * bras) / places, o.accoudoirs ? 35.3 : 42, 10, 'ombre'); // joint entre coussins (au ras de l'assise)
    if (o.meridienne) {
      const s = o.meridienne === 'g' ? -1 : 1, lm = o.lm || 160, lw = o.lmLarg || 85;
      piece3d(g, lw, 42, lm - p, s * (l / 2 - lw / 2), 21, p / 2 + (lm - p) / 2, c);
      piece3d(g, 20, 62, lm - p, s * (l / 2 - 10), 31, p / 2 + (lm - p) / 2, c);
    }
  } },
  // Pouf rond ou table basse ronde.
  pouf: { construire(g, o) {
    // carre=1 : gros pouf rectangulaire en tissu (salon, photos du 16/11), coussin sur une base.
    if (o.carre) {
      const c = o.couleur || '#5d5f62';
      piece3d(g, o.l - 4, o.h - 16, o.p - 4, 0, (o.h - 16) / 2, 0, c);
      piece3d(g, o.l, 16, o.p, 0, o.h - 8, 0, c);
      return;
    }
    const m = new THREE.Mesh(new THREE.CylinderGeometry(M(o.l) / 2, M(o.l) / 2, M(o.h), 28), matMeuble(o.couleur || o.mat || 'gris'));
    m.position.y = M(o.h) / 2;
    g.add(m);
  } },
  // Bureau : plateau, pieds (mat) ou caissons ; retour « d60 » = retour d'angle de 60 cm
  // à droite ; ecrans = nombre d'écrans posés au fond.
  bureau: { construire(g, o) {
    const { l, p } = o, h = o.h || 74, m = o.mat || 'boisClair';
    piece3d(g, l, 2.5, p, 0, h - 1.25, 0, m);
    if (o.caissons) for (const s of [-1, 1]) piece3d(g, 40, h - 2.5, p - 4, s * (l / 2 - 21), (h - 2.5) / 2, 0, o.caissons);
    else for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 4, h - 2.5, 4, sx * (l / 2 - 5), (h - 2.5) / 2, sz * (p / 2 - 5), o.pied || 'metalNoir');
    if (o.retour) {
      const s = o.retour[0] === 'g' ? -1 : 1, lr = +o.retour.slice(1);
      piece3d(g, 60, 2.5, lr, s * (l / 2 - 30), h - 1.25, p / 2 + lr / 2, m);
      piece3d(g, 4, h - 2.5, 4, s * (l / 2 - 5), (h - 2.5) / 2, p / 2 + lr - 5, o.pied || 'metalNoir');
    }
    const n = o.ecrans || 0;
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 58;
      piece3d(g, 55, 33, 2, x, h + 24, -p / 2 + 14, 'ecran');
      piece3d(g, 4, 8, 4, x, h + 4, -p / 2 + 12, 'noir');
    }
  } },
  // Chaise de bureau pivotante : piètement en étoile, vérin, assise et dossier.
  chaiseBureau: { construire(g, o) {
    const c = o.couleur || '#f2f2f0';
    for (let k = 0; k < 5; k++) {
      const b = piece3d(g, 30, 3, 4, 0, 6, 0, o.pied || 'gris');
      b.rotation.y = k * Math.PI * 2 / 5;
      b.position.set(Math.cos(k * 1.2566) * M(15), M(6), -Math.sin(k * 1.2566) * M(15));
    }
    piece3d(g, 5, 38, 5, 0, 25, 0, o.pied || 'gris');
    piece3d(g, 46, 7, 46, 0, 47, 0, c);
    piece3d(g, 44, 45, 5, 0, 75, -22, c, -0.1);
  } },
  // Tapis : simple épaisseur au sol, ne gêne pas la marche.
  tapis: { construire(g, o) { piece3d(g, o.l, 1.2, o.p, 0, 0.6, 0, o.couleur || '#9a9a98'); } },
  // Table basse : plateau et 4 pieds.
  tableBasse: { construire(g, o) {
    const { l, p } = o, h = o.h || 42, m = o.mat || 'boisClair';
    piece3d(g, l, 4, p, 0, h - 2, 0, m);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 5, h - 4, 5, sx * (l / 2 - 5), (h - 4) / 2, sz * (p / 2 - 5), m);
    if (o.tablette) piece3d(g, l - 6, 2, p - 6, 0, 12, 0, m); // tablette basse
  } },
  // Poêle à granulés rond (photos) : cylindre noir brillant, porte vitrée bombée avec la
  // flamme, conduit noir jusqu'au plafond (conduit = longueur).
  // Poêle Jolly Mec (photo du 18/11) : cylindre noir brillant, couvercle plat un peu débordant,
  // bandeau de verre noir en haut de façade, porte avec une haute vitre de flamme au centre
  // (avant = +Z), conduit Ø 15 cm jusqu'au plafond.
  poele: { construire(g, o) {
    const { l, h } = o, r = M(l / 2);
    const laque = new THREE.MeshStandardMaterial({ color: '#0f1012', roughness: 0.18, metalness: 0.35 });
    const corps = new THREE.Mesh(new THREE.CylinderGeometry(r, r, M(h - 3), 48), laque);
    corps.position.y = M((h - 3) / 2);
    g.add(corps);
    const couvercle = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.015, r + 0.015, 0.03, 48), laque);
    couvercle.position.y = M(h - 1.5);
    g.add(couvercle);
    const coque = (y0, y1, ouverture, mat, dr) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r + dr, r + dr, M(y1 - y0), 32, 1, true, -ouverture / 2, ouverture), mat);
      m.position.y = M((y0 + y1) / 2);
      g.add(m);
    };
    const verreNoir = new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.05, metalness: 0.5, side: THREE.DoubleSide });
    coque(h * 0.78, h * 0.93, 1.6, verreNoir, 0.002);                                   // bandeau en verre
    coque(h * 0.06, h * 0.76, 1.1, new THREE.MeshStandardMaterial({ color: '#1b1c1f', roughness: 0.3, side: THREE.DoubleSide }), 0.003); // porte
    // Vitre : flamme en dégradé (jaune en bas au centre, orange, puis sombre vers les bords).
    const toile = document.createElement('canvas');
    toile.width = 64; toile.height = 128;
    const gc = toile.getContext('2d'), dg = gc.createRadialGradient(32, 110, 4, 32, 100, 80);
    dg.addColorStop(0, '#ffe08a'); dg.addColorStop(0.3, '#f39a2e'); dg.addColorStop(0.6, '#a8380f'); dg.addColorStop(1, '#1a0d08');
    gc.fillStyle = dg; gc.fillRect(0, 0, 64, 128);
    const flamme = new THREE.CanvasTexture(toile);
    flamme.colorSpace = THREE.SRGBColorSpace;
    coque(h * 0.27, h * 0.72, 0.75, new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: flamme, emissiveIntensity: 0.9, roughness: 0.1, side: THREE.DoubleSide }), 0.005); // vitre
    const c = o.conduit || 160;
    const tuyau = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, M(c), 24), matMeuble('noir'));
    tuyau.position.set(0, M(h + c / 2), 0);
    g.add(tuyau);
  } },
  // Chaise longue (le « morceau de canapé » à part) : piètement métal, assise gris foncé,
  // dossier gris clair au bout (côté -Z).
  chaiseLongue: { construire(g, o) {
    const { l, p } = o;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 3, 14, 3, sx * (l / 2 - 5), 7, sz * (p / 2 - 6), 'metalBlanc');
    piece3d(g, l, 6, p, 0, 17, 0, 'gris');
    piece3d(g, l - 4, 14, p - 4, 0, 27, 0, o.couleur || '#4a4c50');
    piece3d(g, l, 45, 16, 0, 52, -p / 2 + 8, o.dos || '#b9b8b3');
    piece3d(g, 14, 22, 45, -l / 2 + 7, 45, -p / 2 + 30, o.dos || '#b9b8b3');
  } },
  // Lampadaire arc : socle, mât qui monte puis s'incurve, abat-jour noir suspendu (en +Z).
  lampadaire: { construire(g, o) {
    const metal = matMeuble('inox'), h = o.h || 200, port = o.p || 120;
    const socle = new THREE.Mesh(new THREE.CylinderGeometry(M(16), M(16), M(3), 24), metal);
    socle.position.y = M(1.5);
    g.add(socle);
    const courbe = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, M(h * 1.15), 0), new THREE.Vector3(0, M(h * 0.82), M(port)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(courbe, 24, M(1), 6), metal));
    const abat = new THREE.Mesh(new THREE.CylinderGeometry(M(18), M(20), M(22), 24, 1, true), new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.8, side: THREE.DoubleSide }));
    abat.position.set(0, M(h * 0.82 - 14), M(port));
    g.add(abat);
  } },
  // Écran plat (télévision, tableau, miroir, cadre) : panneau mince, posé à z cm du sol.
  panneau: { construire(g, o) {
    piece3d(g, o.l, o.h, o.p || 3, 0, o.h / 2, 0, o.mat || 'ecran');
    if (o.cadre) piece3d(g, o.l - 2 * o.cadre, o.h - 2 * o.cadre, 0.4, 0, o.h / 2, (o.p || 3) / 2 + 0.1, o.fond || '#f4f2ee');
    if (o.pied) piece3d(g, o.l / 3, o.pied, 20, 0, -o.pied / 2, 0, 'noir');
  } },
  // Enceinte colonne.
  // (04/12, photos de Yoann) Meuble TV blanc scandinave : niche ouverte au centre (le Marantz),
  // une porte de chaque côté avec une poignée bâton verticale en chêne près de la niche, quatre
  // pieds fuselés en chêne écartés vers l'extérieur. pieds = hauteur des pieds, niche = largeur.
  meubleTvScandi: { construire(g, o) {
    const { l, p, h } = o, pz = o.pieds || 15, n = o.niche || 52, hb = h - pz, z = p / 2, lp = (l - n) / 2;
    piece3d(g, l, 2, p, 0, h - 1, 0, 'blanc');                       // dessus
    piece3d(g, l, 2, p, 0, pz + 1, 0, 'blanc');                      // dessous
    piece3d(g, n, hb - 4, 1.5, 0, pz + hb / 2, -z + 0.75, '#e9e6df'); // fond de la niche
    for (const s of [-1, 1]) {
      const x = s * (n / 2 + lp / 2);
      piece3d(g, lp, hb - 4, p - 2, x, pz + hb / 2, -1, 'blanc');                 // caisson
      piece3d(g, lp - 0.6, hb - 4.6, 1.8, x, pz + hb / 2, z - 0.9, 'blanc');      // porte
      piece3d(g, 0.4, hb - 4, 0.4, s * (n / 2) + s * 0.2, pz + hb / 2, z + 0.1, 'joint');
      piece3d(g, 2.4, Math.min(14, hb * 0.6), 2.2, s * (n / 2 + 4.5), pz + hb / 2, z + 1.1, 'chene'); // poignée bâton
      for (const sz of [-1, 1]) piece3d(g, 3.2, pz + 1, 3.2, s * (l / 2 - 9), pz / 2, sz * (z - 8), 'chene', -sz * 0.12, s * 0.14); // pied écarté : le bas part vers l'extérieur
    }
  } },
  // Télé Sony (photos) : cadre noir fin, logo argent en bas, pied chromé en boucle (rectangle
  // à bouts arrondis posé à plat, relevé vers l'arrière). l × h = écran, z = hauteur du bas.
  teleSony: { construire(g, o) {
    const { l, h } = o, pied = o.pied || 4;
    piece3d(g, l, h, 3, 0, pied + h / 2, 0, 'noir');
    piece3d(g, l - 1.6, h - 2.2, 0.3, 0, pied + h / 2 + 0.3, 1.6, 'ecran');
    piece3d(g, 8, 1.6, 0.4, 0, pied + 0.9, 1.7, 'inox');               // logo SONY
    const lb = l * 0.5, pb = 20;                                       // boucle chromée
    for (const sz of [-1, 1]) piece3d(g, lb - 4, 1.2, 1.2, 0, 0.6, sz * pb / 2, 'inox');
    for (const s of [-1, 1]) piece3d(g, 1.2, 1.2, pb - 2, s * (lb / 2 - 1), 0.6, 0, 'inox');
    piece3d(g, 1.4, pied, 1.4, 0, pied / 2, -1, 'inox');               // attache sous l'écran
  } },
  // Amplificateur home cinéma Marantz (photo) : façade argent brossé à joues arrondies, deux grosses
  // molettes (source à gauche, volume à droite), hublot d'affichage rond au centre, rangée de touches.
  amplificateur: { construire(g, o) {
    const { l, p, h } = o, z = p / 2;
    piece3d(g, l, h, p, 0, h / 2, 0, '#b9b6ae');
    piece3d(g, l - 12, h * 0.75, 0.6, 0, h * 0.55, z + 0.3, '#cfccc4');            // façade brossée
    const rond = (r, x, y, ep, mat) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(M(r), M(r), M(ep), 32), matMeuble(mat));
      m.rotation.x = Math.PI / 2; m.position.set(M(x), M(y), M(z + ep / 2)); g.add(m);
    };
    rond(4.2, 0, h * 0.62, 1.2, 'inox'); rond(3.3, 0, h * 0.62, 1.4, '#0e1520');      // hublot et écran
    for (const x of [-l * 0.34, l * 0.34]) { rond(3.6, x, h * 0.62, 2.5, 'inox'); rond(3, x, h * 0.62, 3.2, '#d6d6d6'); } // molettes
    piece3d(g, l * 0.55, 1.4, 0.8, -2, h * 0.2, z + 0.5, '#a9a69e');                 // touches
  } },
  enceinte: { construire(g, o) {
    piece3d(g, o.l, o.h, o.p, 0, o.h / 2, 0, o.mat || 'noir');
    piece3d(g, o.l - 4, o.h - 20, 0.4, 0, o.h / 2 + 4, o.p / 2 + 0.1, 'gris');
  } },
  // Luminaires (sélecteur « Éclairage salon », 18/11), blanc chaud 2700 K, gradables. Chaque
  // point a sa lumière (allumée en visite avec 💡 Lumière). o.points : [dx, dy] en cm autour du
  // centre (plan). Formes : spots (encastrés), gorge (LED indirecte en périphérie), rail (noir,
  // spots orientables), profils (LED linéaires encastrés), suspension (+ appliques), lampePied,
  // lampeAPoser.
  luminaire: { construire(g, o) {
    const plafond = (o.plafond || HAUTEUR) - 1, puissance = o.puissance || 1.5;
    const lueur = new THREE.MeshStandardMaterial({ color: '#fff6e8', emissive: '#ffe2b8', emissiveIntensity: 0.9 });
    const lum = (dx, dy, z, p = puissance) => {
      const l = new THREE.PointLight('#ffd9a8', 0, 0, 2);
      l.position.set(M(dx), M(z), -M(dy));
      l.userData.puissance = p; g.add(l); lampes.push(l);
    };
    const pts = o.points || [[0, 0]], f = o.forme;
    if (f === 'spots') for (const [dx, dy] of pts) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(M(4.5), M(4.5), M(1), 24), lueur); s.position.set(M(dx), M(plafond), -M(dy)); g.add(s);
      piece3d(g, 10, 0.5, 10, dx, plafond + 0.2, -dy, 'blanc');
      lum(dx, dy, plafond - 10);
    }
    if (f === 'gorge') {
      const { l, p } = o;
      for (const [w, d, dx, dy] of [[l, 3, 0, p / 2], [l, 3, 0, -p / 2], [3, p, l / 2, 0], [3, p, -l / 2, 0]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(M(w), M(1), M(d)), lueur); b.position.set(M(dx), M(plafond - 6), -M(dy)); g.add(b);
        piece3d(g, w + 6, 12, d + 6, dx, plafond - 6, -dy, 'blanc'); // corniche qui cache le ruban
        lum(dx * 0.8, dy * 0.8, plafond - 15, puissance);
      }
    }
    if (f === 'rail') {
      const [a, b] = [pts[0], pts[pts.length - 1]], lg = Math.hypot(b[0] - a[0], b[1] - a[1]) + 30;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const r = piece3d(g, lg, 3, 4, (a[0] + b[0]) / 2, plafond - 1.5, -(a[1] + b[1]) / 2, 'noir'); r.rotation.y = ang;
      for (const [dx, dy] of pts) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(M(3.5), M(3), M(12), 16), matMeuble('noir'));
        s.position.set(M(dx), M(plafond - 11), -M(dy)); s.rotation.x = 0.5; g.add(s);
        const d = new THREE.Mesh(new THREE.CircleGeometry(M(3), 16), lueur); d.rotation.x = Math.PI / 2 + 0.5; d.position.set(M(dx), M(plafond - 17), -M(dy) + 0.03); g.add(d);
        lum(dx, dy, plafond - 25);
      }
    }
    if (f === 'profils') for (const [dx, dy] of pts) {
      piece3d(g, o.longueur || 200, 1, 5, dx, plafond, -dy, 'blanc');
      const b = new THREE.Mesh(new THREE.BoxGeometry(M((o.longueur || 200) - 4), M(0.6), M(3)), lueur); b.position.set(M(dx), M(plafond - 0.6), -M(dy)); g.add(b);
      lum(dx - 50, dy, plafond - 15, puissance / 2); lum(dx + 50, dy, plafond - 15, puissance / 2);
    }
    if (f === 'suspension') {
      const [dx, dy] = pts[0], hs = o.hSuspension || 175, rr = (o.diametre || 60) / 2;
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(M(0.3), M(0.3), M(plafond - hs - 15), 6), matMeuble('noir'));
      cable.position.set(M(dx), M((plafond + hs + 15) / 2), -M(dy)); g.add(cable);
      const abat = new THREE.Mesh(new THREE.CylinderGeometry(M(rr), M(rr), M(30), 40, 1, true), new THREE.MeshStandardMaterial({ color: '#efe7da', emissive: '#ffd9a8', emissiveIntensity: 0.35, side: THREE.DoubleSide }));
      abat.position.set(M(dx), M(hs + 15), -M(dy)); g.add(abat);
      lum(dx, dy, hs + 10, puissance * 2);
      for (const [ax, ay, angA] of o.appliques || []) { // appliques murales : demi-cylindre lumineux
        const ap = new THREE.Mesh(new THREE.CylinderGeometry(M(7), M(7), M(18), 20, 1, false, 0, Math.PI), lueur);
        ap.position.set(M(ax), M(180), -M(ay)); ap.rotation.y = angA * Math.PI / 180; g.add(ap);
        lum(ax, ay, 175, puissance * 0.6);
      }
    }
    // Petite lampe à poser directement sur un meuble (caissons du hall, 19/11) : pied céramique
    // beige et abat-jour lin, ~40 cm, lumière chaude.
    if (f === 'petiteLampe') for (const [dx, dy] of pts) {
      piece3d(g, 11, 18, 11, dx, 9, -dy, '#d8cdb9');
      piece3d(g, 1.5, 8, 1.5, dx, 22, -dy, '#b8955a');
      const ab = new THREE.Mesh(new THREE.CylinderGeometry(M(10), M(13), M(16), 32, 1, true),
        new THREE.MeshStandardMaterial({ color: '#efe6d6', emissive: '#ffcf95', emissiveIntensity: 0.45, side: THREE.DoubleSide }));
      ab.position.set(M(dx), M(32), -M(dy)); g.add(ab);
      lum(dx, dy, 30, puissance);
    }
    if (f === 'lampePied' || f === 'lampeAPoser') for (const [dx, dy] of pts) {
      const surTable = f === 'lampeAPoser', base = surTable ? 55 : 0, haut = surTable ? 45 : 155;
      if (surTable) { piece3d(g, 45, 2, 45, dx, 54, -dy, 'chene'); piece3d(g, 4, 52, 4, dx, 26, -dy, 'noir'); }
      piece3d(g, 3, haut - 25, 3, dx, base + (haut - 25) / 2, -dy, '#b8955a'); // pied laiton
      const ab = new THREE.Mesh(new THREE.CylinderGeometry(M(surTable ? 14 : 20), M(surTable ? 18 : 24), M(surTable ? 22 : 30), 32, 1, true),
        new THREE.MeshStandardMaterial({ color: '#efe4d2', emissive: '#ffcf95', emissiveIntensity: 0.4, side: THREE.DoubleSide }));
      ab.position.set(M(dx), M(base + haut - 12), -M(dy)); g.add(ab);
      lum(dx, dy, base + haut - 15, puissance);
    }
  } },
  // Enceinte encastrée (23/11) : Focal 100 IW6, cadre blanc 19,5 × 29,8 cm et grille micro-
  // perforée, posée à fleur du mur (verticale). Avant = +Z.
  enceinteEncastree: { l: 19.5, p: 1.2, construire(g, o) {
    const l = o.l || 19.5, h = o.h || 29.8;
    piece3d(g, l, h, 1.2, 0, h / 2, 0, '#f2f1ec');
    piece3d(g, l - 1.6, h - 1.6, 0.3, 0, h / 2, 0.7, '#dcdcd6');
    for (let k = 1; k < 14; k++) piece3d(g, l - 2.4, 0.15, 0.1, 0, 0.8 + k * (h - 1.6) / 14, 0.9, '#c8c8c2');
  } },
  // Enceinte compacte sur pied (18/11) : Focal Chorus 706 (39 × 22 × 26,3 cm, boomer 16,5 cm,
  // tweeter 25 mm en haut) sur pied Focal S 700 noir de 60 cm (socle, colonne, plateau). Avant = +Z.
  enceinteSurPied: { construire(g, o) {
    const pied = o.pied || 60, he = o.hEnceinte || 39, le = o.lEnceinte || 22, pe = o.pEnceinte || 26.3, c = o.couleur || '#1b1b1d';
    // (04/12, photo de Yoann) Pied Focal : socle épais à l'avant arrondi, colonne carrée de 9 cm.
    piece3d(g, 28, 3, 24, 0, 1.5, 0, 'noir');                    // socle
    const bout = new THREE.Mesh(new THREE.CylinderGeometry(M(5), M(5), M(3), 24), matMeuble('noir'));
    for (const s of [-1, 1]) { const b = bout.clone(); b.position.set(M(s * 9), M(1.5), M(12)); g.add(b); } // coins avant arrondis
    piece3d(g, 9, pied - 3, 9, 0, 3 + (pied - 3) / 2, -2, 'noir'); // colonne
    piece3d(g, le, 1, pe - 2, 0, pied - 0.5, 0, 'noir');          // plateau
    // (04/12, photos du dessus) Caisse en « luth » : façade droite pleine largeur, côtés qui se
    // resserrent en courbe vers l'arrière (dos à 60 % de la largeur). Forme dessinée vue de dessus
    // puis tirée sur la hauteur (comme une extrusion).
    const w = le / 2, wDos = le * 0.3, forme = new THREE.Shape();
    forme.moveTo(M(-w), M(-pe / 2)); forme.lineTo(M(w), M(-pe / 2));               // façade (devant = -y de la forme)
    forme.quadraticCurveTo(M(w), M(pe * 0.25), M(wDos), M(pe / 2));                // flanc droit qui se resserre
    forme.lineTo(M(-wDos), M(pe / 2));                                               // dos
    forme.quadraticCurveTo(M(-w), M(pe * 0.25), M(-w), M(-pe / 2));               // flanc gauche
    const caisse = new THREE.Mesh(new THREE.ExtrudeGeometry(forme, { depth: M(he), bevelEnabled: false, curveSegments: 16 }), matMeuble(c));
    caisse.rotation.x = -Math.PI / 2; caisse.position.y = M(pied); g.add(caisse); // la profondeur d'extrusion devient la hauteur
    // Grille en tissu noir sur toute la façade, petit logo Focal blanc en bas au milieu.
    piece3d(g, le - 0.6, he - 0.8, 0.8, 0, pied + he / 2 - 0.2, pe / 2 + 0.4, '#141416');
    piece3d(g, 1.6, 1.2, 0.2, 0, pied + 2, pe / 2 + 0.9, '#e6e6e6');
    // Plaque métal « FOCAL » sur le dessus, au bord avant, qui retombe un peu sur la façade.
    piece3d(g, 6.5, 0.3, 5.5, 0, pied + he + 0.15, pe / 2 - 2.6, '#5d6064');
    piece3d(g, 6.5, 1.2, 0.3, 0, pied + he - 0.45, pe / 2 + 0.85, '#5d6064');
    piece3d(g, 3.6, 0.05, 0.6, 0, pied + he + 0.32, pe / 2 - 1.4, '#d8d8d8');     // lettres FOCAL
    piece3d(g, 1.6, 0.3, 1.2, -9, 3.05, 9, '#e6e6e6');                           // logo sur le socle
  } },
  // (04/12, photos de Yoann) Caisson de basses Focal : cube noir mat aux arêtes arrondies,
  // évent rond à l'avant, logo métal sur le dessus, quatre petits pieds.
  caissonBasses: { construire(g, o) {
    const { l, p, h } = o, pieds = 1.5, r = 2.5, c = o.couleur || '#2a2b2d';
    // Cube gris anthracite mat, toutes les arêtes arrondies : un rectangle aux coins ronds vu de
    // dessus, tiré sur la hauteur avec un chanfrein arrondi (bevel) qui arrondit aussi le haut et le bas.
    const cote = (l - 2 * r) / 2, prof = (p - 2 * r) / 2, coin = 1, forme = new THREE.Shape();
    forme.moveTo(M(-cote + coin), M(-prof)); forme.lineTo(M(cote - coin), M(-prof)); forme.quadraticCurveTo(M(cote), M(-prof), M(cote), M(-prof + coin));
    forme.lineTo(M(cote), M(prof - coin)); forme.quadraticCurveTo(M(cote), M(prof), M(cote - coin), M(prof));
    forme.lineTo(M(-cote + coin), M(prof)); forme.quadraticCurveTo(M(-cote), M(prof), M(-cote), M(prof - coin));
    forme.lineTo(M(-cote), M(-prof + coin)); forme.quadraticCurveTo(M(-cote), M(-prof), M(-cote + coin), M(-prof));
    const corps = new THREE.Mesh(new THREE.ExtrudeGeometry(forme, { depth: M(h - 2 * r), bevelEnabled: true, bevelThickness: M(r), bevelSize: M(r), bevelSegments: 5, curveSegments: 8 }),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    corps.rotation.x = -Math.PI / 2; corps.position.y = M(pieds + r); g.add(corps);
    // Gros évent bass-reflex en façade, au milieu : pavillon noir brillant évasé et trou sombre.
    const brillant = new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.12, metalness: 0.3 });
    const pavillon = new THREE.Mesh(new THREE.TorusGeometry(M(5), M(1.1), 16, 40), brillant);
    pavillon.position.set(0, M(pieds + h * 0.48), M(p / 2)); g.add(pavillon);
    const trou = new THREE.Mesh(new THREE.CylinderGeometry(M(4.4), M(4.4), M(1), 32), matMeuble('#030304'));
    trou.rotation.x = Math.PI / 2; trou.position.set(0, M(pieds + h * 0.48), M(p / 2 - 0.3)); g.add(trou);
    // Logo Focal rond au milieu du dessus (cercle gravé et sigle blanc).
    const pastille = new THREE.Mesh(new THREE.CylinderGeometry(M(3.2), M(3.2), M(0.2), 32), matMeuble('#1c1c1e'));
    pastille.position.set(0, M(pieds + h + 0.05), 0); g.add(pastille);
    piece3d(g, 3, 0.25, 0.5, 0, pieds + h + 0.15, -0.8, '#eeeeee');
    piece3d(g, 2.2, 0.25, 0.5, 0, pieds + h + 0.15, 0.2, '#eeeeee');
    piece3d(g, 0.5, 0.25, 1.6, 0.2, pieds + h + 0.15, 1.2, '#eeeeee');
    // Quatre petits pieds ronds.
    const pied = new THREE.Mesh(new THREE.CylinderGeometry(M(1.4), M(1.4), M(pieds), 16), matMeuble('#0c0c0d'));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const q = pied.clone(); q.position.set(M(sx * (l / 2 - 4)), M(pieds / 2), M(sz * (p / 2 - 4))); g.add(q); }
  } },
  // (04/12, photo de Yoann) Le chat roux, couché « en pain » (pattes rentrées), tête vers l'avant.
  // (04/12, 10 photos de Yoann) Il dort en « pain » : corps ovale à fond plat, arrière haut et rond,
  // grosses cuisses rondes plus claires sur les flancs, pattes et queue rentrées (on ne les voit pas).
  // Tête posée, menton sur l'accoudoir, nez vers le bas, yeux fermés (deux traits), nez rose,
  // museau crème, longues moustaches blanches, oreilles larges un peu écartées, roses dedans.
  // Collier gris foncé avec sa plaque. Roux tigré discret : rayures sur le dos, le front et les joues.
  chat: { construire(g, o) {
    const roux = new THREE.Color(o.couleur || '#dc9650'), creme = new THREE.Color('#f1c995'), fonce = new THREE.Color('#a9632b');
    const borne = THREE.MathUtils.clamp;
    // Fourrure : texture de petits poils clairs/sombres, multipliée par la couleur de chaque point.
    if (!this.fourrure) {
      const toile = document.createElement('canvas'); toile.width = toile.height = 256;
      const x = toile.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 4000; k++) {
        const gris = 190 + Math.floor(Math.random() * 65), px = Math.random() * 256, py = Math.random() * 256, a = Math.random() * 0.6 - 0.3;
        x.strokeStyle = `rgb(${gris},${gris},${gris})`; x.lineWidth = 1;
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.sin(a) * 6, py + Math.cos(a) * 6); x.stroke();
      }
      const t = new THREE.CanvasTexture(toile);
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 5);
      this.fourrure = new THREE.MeshStandardMaterial({ vertexColors: true, map: t, roughness: 1 });
    }
    // Forme molle : une sphère de 1 dont on déplace chaque point (deformer donne x, y, z en cm),
    // et dont chaque point reçoit sa couleur (teinte) : c'est ce qui dessine cuisses et rayures.
    const formeMolle = (parent, deformer, teinte) => {
      const geo = new THREE.SphereGeometry(1, 64, 48), pos = geo.attributes.position, couleurs = [];
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const p = deformer(v);
        pos.setXYZ(i, M(p[0]), M(p[1]), M(p[2]));
        const c = teinte(p, v); couleurs.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, this.fourrure); parent.add(m);
      return m;
    };
    const simple = (couleur, rugosite = 1) => new THREE.MeshStandardMaterial({ color: couleur, roughness: rugosite });
    // Le corps : 48 cm de long, 28 de large aux cuisses, 22 de haut à l'arrière, fond plat.
    formeMolle(g, v => {
      const haut = 22 - 4 * Math.max(0, v.z);
      let x = v.x * 14;
      const y = v.y >= 0 ? 5 + v.y * (haut - 5) : 5 + v.y * 5, z = v.z * 24 - 2;
      const cuisse = 2.8 * Math.exp(-((v.z + 0.45) ** 2) / 0.05 - ((v.y - 0.1) ** 2) / 0.12); // bosse de la cuisse
      x += Math.sign(v.x) * cuisse * Math.abs(v.x);
      return [x, y, z];
    }, (p, v) => {
      const c = roux.clone();
      c.lerp(creme, borne((7 - p[1]) / 9, 0, 0.7));                                   // ventre et bas des flancs plus clairs
      const dansCuisse = Math.hypot((p[2] + 12.8) / 9.5, (p[1] - 8.5) / 7.5);           // ovale de la cuisse
      if (Math.abs(v.x) > 0.45 && dansCuisse < 1) c.lerp(creme, 0.2 + 0.35 * (1 - dansCuisse));
      const raie = Math.sin(p[2] * 0.75 + Math.sin(p[0] * 0.3) * 1.5);                  // rayures du dos vers les flancs
      if (p[1] > 8 && raie > 0.6) c.lerp(fonce, (raie - 0.6) * 0.5 * Math.min(1, (p[1] - 8) / 6));
      return c;
    });
    // La tête, posée devant, nez vers le bas (menton sur l'accoudoir).
    const tete = new THREE.Group();
    tete.position.set(0, M(7.6), M(24)); tete.rotation.x = 0.2; g.add(tete);
    formeMolle(tete, v => [v.x * 8.3 * (1 + 0.14 * Math.max(0, -v.y)), v.y * 7.2, v.z * 6.8], (p, v) => {
      const c = roux.clone();
      if (v.z > 0.2) c.lerp(creme, borne(-v.y * 0.7 + 0.1, 0, 0.6));                  // joues et bas du visage clairs
      if (v.y > 0.2 && v.z > -0.2 && Math.sin(p[0] * 1.9) > 0.55) c.lerp(fonce, 0.3);  // rayures du front (le « M » des tigrés)
      if (Math.abs(v.x) > 0.6 && v.y > -0.3 && Math.sin(p[1] * 1.4 + 1) > 0.7) c.lerp(fonce, 0.3); // traits des joues
      return c;
    });
    const matCreme = simple(creme);
    for (const s of [-1, 1]) {
      const coussinet = new THREE.Mesh(new THREE.SphereGeometry(M(1.9), 24, 16), matCreme); // coussinets des moustaches
      coussinet.scale.set(1, 0.85, 0.8); coussinet.position.set(M(s * 1.5), M(-2.6), M(6)); tete.add(coussinet);
      // Œil fermé : un trait courbe sombre (arc vers le bas).
      const oeil = new THREE.Mesh(new THREE.TorusGeometry(M(1.4), M(0.16), 8, 20, Math.PI * 0.8), simple('#4a2e18'));
      oeil.position.set(M(s * 2.9), M(1.3), M(6.1)); oeil.rotation.set(0, s * 0.4, Math.PI * 1.1); tete.add(oeil);
      // Oreille large, un peu écartée vers l'extérieur, rose à l'intérieur.
      const oreille = new THREE.Mesh(new THREE.ConeGeometry(M(3.4), M(5.6), 24), simple(roux));
      oreille.scale.set(1, 1, 0.45); oreille.position.set(M(s * 4.6), M(6.3), M(-0.3)); oreille.rotation.set(-0.1, 0, -s * 0.38); tete.add(oreille);
      const dedans = new THREE.Mesh(new THREE.ConeGeometry(M(2.4), M(4.1), 20), simple('#d9a194'));
      dedans.position.set(0, M(-0.4), M(0.9)); dedans.scale.set(1, 1, 0.5); oreille.add(dedans);
      // Moustaches blanches, longues, qui retombent (il dort).
      const points = [];
      for (let k = 0; k < 5; k++) points.push(M(s * 2.6), M(-2.6 - k * 0.25), M(6.6), M(s * 10), M(-4.5 - k * 0.9), M(6 - k * 1.3));
      const fils = new THREE.BufferGeometry(); fils.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      tete.add(new THREE.LineSegments(fils, new THREE.LineBasicMaterial({ color: '#f4f1ea', transparent: true, opacity: 0.85 })));
    }
    const nez = new THREE.Mesh(new THREE.SphereGeometry(M(0.95), 20, 12), simple('#c47f74', 0.6)); // nez rose
    nez.scale.set(1.1, 0.7, 0.8); nez.position.set(0, M(-1.2), M(7.1)); tete.add(nez);
    const menton = new THREE.Mesh(new THREE.SphereGeometry(M(1.6), 20, 12), matCreme);
    menton.position.set(0, M(-4.3), M(5)); tete.add(menton);
    // Collier gris foncé autour du cou, et sa plaque plate qui pend sur le côté.
    const collier = new THREE.Group();
    collier.position.set(0, M(8.3), M(17.6)); collier.rotation.x = 0.4; g.add(collier);
    const anneau = new THREE.Mesh(new THREE.TorusGeometry(M(6.4), M(0.45), 10, 48), simple('#3b3e42', 0.7));
    anneau.scale.z = 1.5; collier.add(anneau);
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(M(1.4), M(3.6), M(0.6)), simple('#3b3e42', 0.7));
    plaque.position.set(M(-2.6), M(-6.6), M(0.3)); plaque.rotation.z = 0.35; collier.add(plaque);
  } },
  // (05/12) Petit appareil rangé dans le meuble télé (box TV, lecteur DVD) : boîtier noir, façade
  // avec un voyant. On le voit en rendant le meuble transparent (⚡ puis 🔌 Voir les fils).
  boitier: { construire(g, o) {
    const { l, p, h } = o;
    piece3d(g, l, h, p, 0, h / 2, 0, o.couleur || '#1b1c1e');
    piece3d(g, l - 2, h - 1.5, 0.3, 0, h / 2, p / 2 + 0.1, '#0e0e10');                 // façade
    const voyant = new THREE.Mesh(new THREE.SphereGeometry(M(0.4), 8, 6), new THREE.MeshStandardMaterial({ color: '#2bd96b', emissive: '#2bd96b', emissiveIntensity: 1 }));
    voyant.position.set(M(l / 2 - 3), M(h / 2), M(p / 2 + 0.3)); g.add(voyant);
    if (o.tiroir) piece3d(g, l * 0.6, 0.6, 0.2, -l * 0.1, h * 0.65, p / 2 + 0.3, '#2a2b2e'); // fente du plateau DVD
  } },
  // (05/12) Téléphone posé à plat sur l'accoudoir, en charge. o.variante : 'iphone' (écran vers le
  // haut, îlot noir en haut de l'écran) ou 'android' (Pixel retourné : barre d'appareil photo au dos).
  telephone: { construire(g, o) {
    const l = o.l || 7.2, p = o.p || 14.8, e = 0.8, coin = 1;
    // Coque aux coins arrondis : rectangle arrondi vu de dessus, tiré sur l'épaisseur.
    const forme = new THREE.Shape(), a = l / 2 - coin, b = p / 2 - coin;
    forme.moveTo(M(-a), M(-p / 2)); forme.lineTo(M(a), M(-p / 2)); forme.quadraticCurveTo(M(l / 2), M(-p / 2), M(l / 2), M(-b));
    forme.lineTo(M(l / 2), M(b)); forme.quadraticCurveTo(M(l / 2), M(p / 2), M(a), M(p / 2));
    forme.lineTo(M(-a), M(p / 2)); forme.quadraticCurveTo(M(-l / 2), M(p / 2), M(-l / 2), M(b));
    forme.lineTo(M(-l / 2), M(-b)); forme.quadraticCurveTo(M(-l / 2), M(-p / 2), M(-a), M(-p / 2));
    const coque = new THREE.Mesh(new THREE.ExtrudeGeometry(forme, { depth: M(e), bevelEnabled: false, curveSegments: 6 }),
      new THREE.MeshStandardMaterial({ color: o.couleur || '#2c2d30', roughness: 0.35, metalness: 0.4 }));
    coque.rotation.x = -Math.PI / 2; g.add(coque);
    const dessus = e + 0.02;
    if (o.variante === 'iphone') {
      // Écran allumé (fond d'écran sombre) et îlot noir en haut.
      const ecran = new THREE.Mesh(new THREE.PlaneGeometry(M(l - 0.6), M(p - 0.6)), new THREE.MeshStandardMaterial({ color: '#10131a', emissive: '#27406e', emissiveIntensity: 0.5, roughness: 0.1 }));
      ecran.rotation.x = -Math.PI / 2; ecran.position.y = M(dessus); g.add(ecran);
      piece3d(g, 2.2, 0.05, 0.7, 0, dessus + 0.02, -p / 2 + 1.2, '#000000');
    } else {
      // Pixel posé écran contre l'accoudoir : dos et barre noire de l'appareil photo.
      piece3d(g, l, 0.5, 2, 0, dessus + 0.25, -p / 2 + 3, '#0f0f10');
      for (const x of [-1.3, 0.8]) {
        const objectif = new THREE.Mesh(new THREE.CylinderGeometry(M(0.55), M(0.55), M(0.2), 16), new THREE.MeshStandardMaterial({ color: '#1f2a33', roughness: 0.1, metalness: 0.6 }));
        objectif.position.set(M(x), M(dessus + 0.55), M(-p / 2 + 3)); g.add(objectif);
      }
    }
  } },
  // Piano numérique sur pied en X : caisse, touches blanches et noires.
  piano: { construire(g, o) {
    const { l, p } = o, h = o.h || 75;
    piece3d(g, l, 12, p, 0, h + 6, 0, o.mat || '#d9dadb');
    piece3d(g, l - 12, 2, 15, 0, h + 12.5, p / 2 - 8, 'porcelaine');
    for (let x = -l / 2 + 10; x < l / 2 - 10; x += 2.4 * 7 / 5) piece3d(g, 1.1, 1.2, 9, x, h + 14, p / 2 - 11, 'noir');
    for (const s of [-1, 1]) for (const r of [0.55, -0.55]) piece3d(g, 3, h * 1.15, 3, s * (l / 2 - 25), h / 2, 0, 'noir', 0, r);
  } },
  // Baignoire : coque blanche, fond creusé (plus clair).
  baignoire: { construire(g, o) {
    const { l, p } = o, h = o.h || 56;
    piece3d(g, l, h, p, 0, h / 2, 0, 'porcelaine');
    piece3d(g, l - 14, 1, p - 14, 0, h + 0.1, 0, '#e3eaed');
  } },
  // Meuble double vasque : caisson à tiroirs (mat), plan en chêne, vasques à poser.
  vasques: { construire(g, o) {
    const { l, p } = o, h = o.h || 85;
    MODELES.caisson.construire(g, { l, p, h: h - 3, mat: o.mat || 'gris', rangs: o.rangs || 'T2:40,T2', pieds: o.pieds });
    piece3d(g, l + 1, 3, p + 1, 0, h - 1.5, 0, o.plan || 'chene');
    for (const s of o.n === 1 ? [0] : [-1, 1]) {
      const v = new THREE.Mesh(new THREE.CylinderGeometry(M(20), M(16), M(14), 28), matMeuble('porcelaine'));
      v.position.set(M(s * l / 4), M(h + 7), 0);
      g.add(v);
    }
  } },
  // WC : cuvette, réservoir, abattant (couleur).
  wc: { construire(g, o) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(M(19), M(13), M(40), 24), matMeuble('porcelaine'));
    c.position.set(0, M(20), M(8));
    c.scale.z = 1.4;
    g.add(c);
    piece3d(g, 38, 38, 18, 0, 59, -22, 'porcelaine');
    piece3d(g, 38, 2.5, 48, 0, 41, 8, o.couleur || 'porcelaine');
  } },
  // Lampadaire trépied : trois pieds en bois clair, abat-jour blanc cylindrique.
  // (04/12, photos de Yoann) Lampadaire en bambou : deux cadres en A croisés à angle droit (quatre
  // pieds carrés de 3 cm qui se rejoignent sous l'abat-jour), chaque cadre fermé en bas par une
  // traverse posée au sol ; les deux traverses se croisent en « + ». Abat-jour tambour en bandes de
  // papier blanc tressées (rangs décalés, comme des briques arrondies), lumineux.
  trepied: { construire(g, o) {
    const h = o.h || 160, hAbat = 30, rAbat = 23, hPieds = h - hAbat + 4, ecart = 27, haut = 5;
    for (const tourne of [0, Math.PI / 2]) {
      const cadre = new THREE.Group();
      cadre.rotation.y = tourne;
      // Un pied : du sol (à ± ecart) jusque sous l'abat-jour (à ± haut), incliné.
      const pente = Math.atan2(ecart - haut, hPieds), longueur = Math.hypot(ecart - haut, hPieds);
      for (const s of [-1, 1]) {
        const pied = piece3d(cadre, 3, longueur, 3, s * (ecart + haut) / 2, hPieds / 2, 0, 'bambou');
        pied.rotation.z = s * pente;
      }
      piece3d(cadre, ecart * 2 + 3, 3, 3, 0, 1.5 + (tourne ? 3 : 0), 0, 'bambou'); // traverse du bas (l'une sur l'autre au croisement)
      g.add(cadre);
    }
    const abat = new THREE.Mesh(new THREE.CylinderGeometry(M(rAbat), M(rAbat), M(hAbat), 32, 1, true), matAbatJourTresse());
    abat.position.y = M(h - hAbat / 2);
    g.add(abat);
    const fond = new THREE.Mesh(new THREE.CircleGeometry(M(rAbat - 1), 32), new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#d8c9a8', side: THREE.DoubleSide }));
    fond.rotation.x = -Math.PI / 2; fond.position.y = M(h - hAbat + 1);
    g.add(fond);
  } },
  // Lave-linge ou sèche-linge : caisse blanche, hublot devant, bandeau de commande.
  lavelinge: { construire(g, o) {
    const { l, p, h } = o;
    piece3d(g, l, h, p, 0, h / 2, 0, 'porcelaine');
    piece3d(g, l - 4, 10, 0.5, 0, h - 7, p / 2 + 0.2, '#e4e6e8');
    const hublot = new THREE.Mesh(new THREE.CylinderGeometry(M(17), M(17), M(1.5), 32), matMeuble('vitre'));
    hublot.rotation.x = Math.PI / 2;
    hublot.position.set(0, M(h * 0.45), M(p / 2 + 0.6));
    const bague = new THREE.Mesh(new THREE.TorusGeometry(M(17), M(2), 8, 32), matMeuble('gris'));
    bague.position.copy(hublot.position);
    g.add(hublot, bague);
  } },
  // Vélo de route : deux roues, cadre en losange, selle, cintre (longueur sur X).
  velo: { construire(g, o) {
    const r = 34, e = o.l / 2 - r, mat = o.mat || '#2b2d31';
    for (const x of [-e, e]) {
      const roue = new THREE.Mesh(new THREE.TorusGeometry(M(r), M(1.5), 8, 32), matMeuble('noir'));
      roue.position.set(M(x), M(r), 0);
      g.add(roue);
    }
    const tube = (x1, y1, x2, y2) => {
      const lg = Math.hypot(x2 - x1, y2 - y1), t = piece3d(g, lg, 3, 3, (x1 + x2) / 2, (y1 + y2) / 2, 0, mat);
      t.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    };
    const pedalier = [-5, 30], selle = [-e + 25, 75], douille = [e - 12, 72];
    tube(-e, r, ...pedalier); tube(-e, r, ...selle); tube(...pedalier, ...selle);
    tube(...pedalier, ...douille); tube(...selle, ...douille); tube(...douille, e, r);
    piece3d(g, 25, 4, 12, selle[0] - 3, 80, 0, 'noir');
    piece3d(g, 4, 3, 42, douille[0] + 4, 84, 0, 'noir');
  } },
  // Coupes (trophées) dorées alignées, posées sur un meuble (z).
  coupes: { construire(g, o) {
    const or = new THREE.MeshStandardMaterial({ color: '#d4a93a', roughness: 0.3, metalness: 0.8 });
    const n = Math.max(1, Math.floor(o.l / 14));
    for (let k = 0; k < n; k++) {
      const h = o.h * (0.7 + 0.3 * ((k * 7) % 3) / 2), x = -o.l / 2 + 7 + k * (o.l - 14) / Math.max(1, n - 1);
      for (const [rh, r1, r2, y] of [[0.15, 4, 4, 0], [0.45, 1, 1, 0.15], [0.4, 6, 2, 0.6]]) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(M(r1), M(r2), M(h * rh), 16), or);
        m.position.set(M(x), M(h * y + h * rh / 2), 0);
        g.add(m);
      }
    }
  } },
  // Fauteuil modulable (photos du 16/11) : cadre et pieds alu, assise gris foncé, dossier et
  // accoudoir gris clair arrondis ; accoudoir = g ou d (vu assis).
  fauteuilModule: { construire(g, o) {
    const { l, p } = o, alu = 'inox', s = o.accoudoir === 'd' ? 1 : -1;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      piece3d(g, 4, 14, 4, sx * (l / 2 - 8), 7, sz * (p / 2 - 8), alu);
      piece3d(g, 9, 1, 9, sx * (l / 2 - 8), 0.5, sz * (p / 2 - 8), alu);
    }
    piece3d(g, l, 8, p, 0, 18, 0, alu);
    piece3d(g, l - 2, 14, p - 2, 0, 29, 0, '#3d3e40');
    piece3d(g, l - 16, 38, 14, -s * 7, 55, -p / 2 + 8, '#c9c6bf');
    piece3d(g, 14, 30, p - 14, s * (l / 2 - 8), 51, 6, '#c9c6bf');
  } },
  // Banquette de table en velours (projet, photos du 16/11) : assise et dossier capitonnés à
  // coutures verticales, dossier légèrement incliné aux bords évasés, 4 pieds noirs écartés.
  banquette: { construire(g, o) {
    const { l, p } = o, h = o.h || 86, c = o.couleur || '#5a5452', ligne = '#3f3a39', pieds = 'metalNoir';
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const haut = [sx * (l / 2 - 18), 38, sz * (p / 2 - 14)], bas = [sx * (l / 2 - 6), 0, sz * (p / 2 - 6)];
      barre3d(g, bas, haut, 3, 3, pieds);
    }
    piece3d(g, l - 6, 10, p - 6, 0, 43, 3, c);
    const n = Math.round(l / 16);
    for (let k = 1; k < n; k++) piece3d(g, 0.5, 0.4, p - 12, -l / 2 + 3 + k * (l - 6) / n, 48.1, 3, ligne);
    const dos = piece3d(g, l, h - 46, 9, 0, 46 + (h - 46) / 2, -p / 2 + 6, c, -0.14);
    for (let k = 1; k < n; k++) piece3d(g, 0.5, h - 52, 0.4, -l / 2 + k * l / n, 46 + (h - 46) / 2, -p / 2 + 10.9, ligne, -0.14);
    for (const sx of [-1, 1]) piece3d(g, 6, h - 46, 14, sx * (l / 2 - 1), 46 + (h - 46) / 2, -p / 2 + 9, c, -0.14, sx * 0.12);
    return dos;
  } },
  // Banc coffre capitonné (projet) : caisson tapissé, assise rembourrée à boutons,
  // petits pieds en bois ; l × p × h.
  bancCoffre: { construire(g, o) {
    const { l, p, h } = o, c = o.couleur || '#cbbfa8', pz = 5;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece3d(g, 4, pz, 4, sx * (l / 2 - 5), pz / 2, sz * (p / 2 - 5), o.matPieds || 'chene');
    piece3d(g, l, h - pz - 9, p, 0, pz + (h - pz - 9) / 2, 0, c);
    piece3d(g, l + 1, 9, p + 1, 0, h - 4.5, 0, c);
    piece3d(g, l + 1.2, 0.4, p + 1.2, 0, h - 9, 0, '#a89c86'); // joint du couvercle
    const nx = Math.round(l / 18), nz = 2;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(M(1), 8, 6), matMeuble('#9d917b'));
      b.position.set(M(-l / 2 + (i + 0.5 + (k % 2) * 0.5) * l / (nx + 0.5)), M(h + 0.2), M(-p / 4 + k * p / 2));
      g.add(b);
    }
  } },
  // Coussins muraux carrés posés en grille : colonnes × rangs de c cm (épaisseur p), joints fins.
  coussinsMuraux: { construire(g, o) {
    const c = o.cote || 45, nx = o.colonnes || Math.round(o.l / c), ny = o.rangs || Math.round(o.h / c), e = o.p || 3.7;
    for (let i = 0; i < nx; i++) for (let k = 0; k < ny; k++) {
      const x = -nx * c / 2 + c / 2 + i * c, y = c / 2 + k * c;
      piece3d(g, c - 0.6, c - 0.6, e - 0.8, x, y, 0, o.couleur || '#d8ccb6');
      piece3d(g, c - 3, c - 3, 0.8, x, y, e / 2 - 0.2, o.couleur || '#d8ccb6'); // bombé du coussin
    }
  } },
  // Coussin / galette d'assise : pavé souple l × p × h, posé à z cm (sur un banc).
  coussin: { construire(g, o) {
    piece3d(g, o.l, o.h, o.p, 0, o.h / 2, 0, o.couleur || '#3f9e9a');
    piece3d(g, o.l + 0.6, 0.6, o.p + 0.6, 0, o.h / 2, 0, o.passepoil || '#2f7f7b'); // couture
  } },
  // Patère murale : planche et crochets (n = nombre de crochets), accrochée à z cm.
  patere: { construire(g, o) {
    const n = o.n || 6, m = o.mat || 'blanc';
    piece3d(g, o.l, 8, 2, 0, 4, 0, m);
    for (let k = 0; k < n; k++) piece3d(g, 3, 3, 5, -o.l / 2 + 10 + k * (o.l - 20) / Math.max(1, n - 1), 4, 3, m, -0.4);
  } },
  // Suspension boule (plumes, papier) : sphère accrochée au plafond (z = bas de la boule).
  suspension: { construire(g, o) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(M(o.l) / 2, 24, 16), new THREE.MeshStandardMaterial({ color: '#fbf8f2', emissive: '#4a4236', roughness: 1 }));
    b.position.y = M(o.l) / 2;
    g.add(b);
  } },
};
function construireMeuble(o) {
  const pos = positionsMeubles[o.id];
  const g = new THREE.Group();
  MODELES[o.modele].construire(g, o);
  g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  // Une place par phase : la place « avant » (positions déjà enregistrées sous l'id) et
  // la place « après » (enregistrée sous id@apres ; par défaut l'option apres=x,y,angle
  // de l'ordre, sinon la même place qu'avant). Un meuble de phase 'avant' n'existe qu'avant.
  const defauts = { avant: { x: o.x, y: o.y, angle: o.angle ?? 0 } };
  const [ax, ay, aa] = String(o.apres ?? '').split(',').map(Number);
  defauts.apres = o.apres ? { x: ax, y: ay, angle: aa || 0 } : { ...defauts.avant };
  // Une place peut porter reserve: true : le meuble est rangé dans la réserve pour cette
  // phase (invisible, ne gêne pas). Un objet ajouté sans place enregistrée est en réserve.
  // reserve=1 dans un ordre : meuble connu mais pas encore placé (Yoann le sort de la réserve).
  // reserve='avant' ou 'apres' : en réserve dans cette phase seulement.
  const defaut = ph => (o.ajout || o.reserve === 1 || o.reserve === true || o.reserve === ph) ? { ...defauts[ph], reserve: true } : defauts[ph];
  const places = o.fixe ? { avant: defauts.avant, apres: defauts.apres } : {
    avant: positionsMeubles[o.id] ?? defaut('avant'),
    apres: positionsMeubles[o.id + '@apres'] ?? defaut('apres'),
  };
  g.userData = { phase: o.phase, meuble: o, defauts, places, ...places.apres };
  if (o.niveau) g.userData.niveau = 1;
  // Emprise au sol mesurée sur le meuble construit (méridienne, retour de bureau compris).
  const boite = new THREE.Box3().setFromObject(g), c = boite.getCenter(new THREE.Vector3());
  g.userData.decale = { x: c.x, z: c.z };
  scene.add(g);
  elements.push(g);
  meubles.push(g);
  // Tapis, cadres, suspensions et meubles posés en hauteur ne gênent pas la marche.
  g.userData.obstacle = { cx: 0, cz: 0, angle: 0, hl: o.libre || o.z ? 0 : (boite.max.x - boite.min.x) / 2, he: o.libre || o.z ? 0 : (boite.max.z - boite.min.z) / 2, phase: o.phase, niveau: o.niveau ? 1 : 0 };
  obstacles.push(g.userData.obstacle);
  placerMeuble(g);
  // Objet ajouté : son modèle 3D, s'il a été fabriqué, porte son id (objets3d/<id>.glb).
  if (o.glb || o.ajout) chargerObjet3d(g, o);
  return g;
}
// Objet 3D fabriqué sur le PC d'après une photo (objets3d/<id>.glb, Hunyuan3D-2) : il
// remplace le modèle simple une fois chargé, mis aux cotes l × p × h de l'ordre et tourné
// de glbAngle degrés. S'il manque (appli en ligne, fichier pas encore fait), le modèle simple reste.
// (chargeur créé au premier appel : les tabourets sont construits avant ce point du fichier)
async function chargerObjet3d(g, o) {
  try {
    const chargeur3d = (chargerObjet3d.chargeur ||= new GLTFLoader());
    // glb: true → objets3d/<id>.glb ; glb: 'nom' → objets3d/<nom>.glb (un modèle pour plusieurs meubles).
    const nom = typeof o.glb === 'string' ? o.glb : o.id;
    const url = window.MAISON_OBJET3D ? await window.MAISON_OBJET3D(nom) : `objets3d/${nom}.glb`;
    if (!url) return;
    const gltf = await chargeur3d.loadAsync(url);
    const modele = gltf.scene;
    // (02/12) Certains modèles (lot 3D) n'ont pas d'orientation de surface : l'ombrage de
    // contact les voyait tout noirs. On la calcule ici, une fois au chargement.
    modele.traverse(m => { if (m.isMesh && !m.geometry.attributes.normal) m.geometry.computeVertexNormals(); });
    modele.rotation.y = (o.glbAngle || 0) * Math.PI / 180;
    const pivot = new THREE.Group();
    pivot.add(modele);
    const boite = new THREE.Box3().setFromObject(pivot), t = boite.getSize(new THREE.Vector3());
    pivot.scale.set(M(o.l) / t.x, M(o.h) / t.y, M(o.p) / t.z);
    const c = boite.getCenter(new THREE.Vector3());
    modele.position.set(-c.x, -boite.min.y, -c.z);
    pivot.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    g.clear();
    g.add(pivot);
    // Le conduit du poêle n'est pas sur la photo découpée : on le remet jusqu'au plafond.
    if (o.conduit) {
      // Il part de 15 cm sous le dessus du poêle : aucun jour entre le poêle et le conduit (Ø 15 cm, photo du 18/11).
      const enfonce = 15, tuyau = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, M(o.conduit + enfonce), 24), matMeuble('noir'));
      tuyau.position.y = M(o.h - enfonce + (o.conduit + enfonce) / 2);
      g.add(tuyau);
    }
  } catch { /* pas de modèle 3D pour cet objet : on garde le modèle simple */ }
}
function placerMeuble(g) {
  const { x, y, angle, meuble: o, decale: d } = g.userData, a = angle * Math.PI / 180;
  g.position.set(M(x), (o.niveau ? BASE_ETAGE : 0) + M(o.z || 0), -M(y));
  g.rotation.y = a;
  const cos = Math.cos(a), sin = Math.sin(a);
  Object.assign(g.userData.obstacle, { cx: M(x) + d.x * cos + d.z * sin, cz: -M(y) - d.x * sin + d.z * cos, angle: a, range: !!g.userData.reserve });
}
for (const o of objets) if (o.type === 'meuble') construireMeuble(o);
for (const o of ajouts) construireMeuble({ ...o, type: 'meuble', ajout: true });
// (Claude, 29/12/2026) Le chat dort toujours SUR un accoudoir (remarque de Yoann) : sa place enregistrée pouvait être à côté,
// par exemple si le canapé avait bougé sans lui. S'il est mal posé, on le remet au milieu de l'accoudoir le plus proche.
function poserChatSurAccoudoir() {
  const chat = meubles.find(g => g.userData.meuble.id === 'chat'), canape = meubles.find(g => g.userData.meuble.id === 'canape'); // les deux meubles
  if (!chat || !canape) return; // l'un des deux manque : rien à faire
  for (const moment of ['avant', 'apres']) { // une place par phase de travaux
    const placeCanape = canape.userData.places[moment], placeChat = chat.userData.places[moment], angle = placeCanape.angle * Math.PI / 180; // places enregistrées
    const cote = [Math.cos(angle), Math.sin(angle)], avant = [Math.sin(angle), -Math.cos(angle)]; // sens de la largeur, sens du regard
    const ecart = [placeChat.x - placeCanape.x, placeChat.y - placeCanape.y]; // du canapé vers le chat
    const surCote = ecart[0] * cote[0] + ecart[1] * cote[1], surAvant = ecart[0] * avant[0] + ecart[1] * avant[1]; // même chose, vue du canapé
    const { l: longueur, accoudoirs = 20 } = canape.userData.meuble, milieu = (Math.sign(surCote) || -1) * (longueur - accoudoirs) / 2; // axe de l'accoudoir choisi
    const ecartAngle = Math.abs(((placeChat.angle - placeCanape.angle) % 360 + 540) % 360 - 180); // 0 = tourné comme le canapé
    if (Math.abs(surCote - milieu) <= 3 && Math.abs(surAvant) <= 15 && ecartAngle < 10) continue; // déjà bien posé : on respecte son choix
    chat.userData.places[moment] = { ...placeChat, x: placeCanape.x + cote[0] * milieu, y: placeCanape.y + cote[1] * milieu, angle: placeCanape.angle }; // au milieu, tête vers l'avant
  }
  Object.assign(chat.userData, chat.userData.places.apres); // même départ que les autres meubles
  placerMeuble(chat); // le déplace dans la maison
}
poserChatSurAccoudoir();

function tabouret(o) {
  const groupe = new THREE.Group();
  const matAssise = new THREE.MeshStandardMaterial({ color: o.couleur || '#e6e1d8', roughness: 0.9 });
  const matPied = new THREE.MeshStandardMaterial({ color: o.pieds || '#1e1e1e', roughness: 0.5, metalness: 0.3 });
  const hA = M(o.assise || 65), r = M(o.diametre || 42) / 2;
  const assise = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.95, 0.07, 28), matAssise);
  assise.position.y = hA - 0.035;
  const dossier = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.2, 28, 1, true, -Math.PI / 2 - 0.9, 1.8), matAssise);
  dossier.material = matAssise.clone();
  dossier.material.side = THREE.DoubleSide;
  dossier.position.y = hA + 0.1;
  groupe.add(assise);
  if (o.dossier !== false) groupe.add(dossier); // dossier: false = tabouret sans dossier
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const pied = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, hA - 0.07, 8), matPied);
    pied.position.set(dx * r * 0.62, (hA - 0.07) / 2, dz * r * 0.62);
    pied.rotation.set(dz * 0.06, 0, -dx * 0.06);
    groupe.add(pied);
  }
  const repose = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, 0.01, 6, 24), matPied);
  repose.rotation.x = Math.PI / 2;
  repose.position.y = 0.25;
  groupe.add(repose);
  groupe.position.set(M(o.x), 0, -M(o.y));
  // Le dossier est dessiné côté -X local : on tourne le tabouret pour le mettre du côté voulu.
  groupe.rotation.y = ((o.dos ?? 180) - 180) * Math.PI / 180;
  if (o.glb) chargerObjet3d(groupe, { l: o.diametre || 42, p: o.diametre || 42, h: o.assise || 65, ...o });
  groupe.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  groupe.userData.phase = o.phase;
  scene.add(groupe);
  elements.push(groupe);
  obstacles.push({ cx: M(o.x), cz: -M(o.y), angle: 0, hl: r, he: r, phase: o.phase });
}

// Escalier à quart tournant double (demi-tour à gauche), marches ouvertes,
// comme sur le plan et la photo : départ côté ouest/sud, volée vers l'est,
// marches balancées autour du noyau, puis volée vers l'ouest côté nord.
function escalier(o) {
  // n marches, puis le palier : n + 1 hauteurs jusqu'au plancher de l'étage.
  const n = o.marches, marche = (H + M(o.dalle)) / (n + 1);
  const mat = new THREE.MeshStandardMaterial({ color: '#9a9a96', roughness: 0.8 });
  const bas = o.bas, haut = o.haut, tour = n - bas - haut;
  const x0 = o.x, y0 = o.y, x1 = o.x + o.l, y1 = o.y + o.p;
  const cx = x1 - o.p / 2, cy = y0 + o.p / 2, w = o.p * 0.45, ep = 4;
  const gb = (cx - x0) / bas, gh = (cx - x0) / haut;
  // Point où un rayon partant du noyau touche le bord de la cage.
  const rayon = a => {
    const dx = Math.cos(a), dy = Math.sin(a);
    let t = Infinity;
    if (dx > 1e-9) t = Math.min(t, (x1 - cx) / dx);
    if (dx < -1e-9) t = Math.min(t, (x0 - cx) / dx);
    if (dy > 1e-9) t = Math.min(t, (y1 - cy) / dy);
    if (dy < -1e-9) t = Math.min(t, (y0 - cy) / dy);
    return [cx + dx * t, cy + dy * t];
  };
  const coins = [[x1, y0], [x1, y1]].map(p => ({ p, a: Math.atan2(p[1] - cy, p[0] - cx) }));
  for (let i = 0; i < n; i++) {
    let pts;
    if (i < bas) {
      const xa = x0 + i * gb;
      pts = [[xa, y0], [xa + gb, y0], [xa + gb, y0 + w], [xa, y0 + w]];
    } else if (i < bas + tour) {
      const pas = Math.PI / tour, a1 = -Math.PI / 2 + (i - bas) * pas, a2 = a1 + pas;
      pts = [[cx, cy], rayon(a1), ...coins.filter(c => c.a > a1 && c.a < a2).map(c => c.p), rayon(a2)];
    } else {
      const xa = cx - (i - bas - tour + 1) * gh;
      pts = [[xa, y1 - w], [xa + gh, y1 - w], [xa + gh, y1], [xa, y1]];
    }
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(M(x), M(y)))), { depth: M(ep), bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = marche * (i + 1) - M(ep);
    ajouter(mesh);
  }
  // Limons : planches inclinées sous les deux volées droites.
  const limon = (xa, xb, y, ha, hb) => {
    const dx = M(xb - xa), dh = hb - ha;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(dx, dh), 0.25, 0.04), mat);
    mesh.position.set(M(xa) + dx / 2, (ha + hb) / 2 - 0.06, -M(y));
    mesh.rotation.z = Math.atan2(dh, dx);
    ajouter(mesh);
  };
  const hTour = marche * bas, hHaut = marche * (bas + tour), hFin = marche * (n + 1);
  limon(x0, cx, y0 + 2, 0, hTour); limon(x0, cx, y0 + w - 2, 0, hTour);
  limon(cx, x0, y1 - 2, hHaut, hFin); limon(cx, x0, y1 - w + 2, hHaut, hFin);
  // Rampe (photos) : barreaux gris tous les 12 cm et main courante à 90 cm,
  // côté hall et autour du tournant, et des deux côtés du jour central.
  // Chaque point : [x, y, hauteur du dessus de marche en m].
  const rampe = pts => {
    for (let k = 1; k < pts.length; k++) {
      const [xa, ya, ha] = pts[k - 1], [xb, yb, hb] = pts[k];
      const nb = Math.max(1, Math.round(Math.hypot(xb - xa, yb - ya) / 12));
      for (let s = 0; s <= nb; s++) {
        if (s === nb && k < pts.length - 1) continue;
        const t = s / nb, h = ha + (hb - ha) * t;
        const barreau = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.9, 0.035), mat);
        barreau.position.set(M(xa + (xb - xa) * t), h + 0.45, -M(ya + (yb - ya) * t));
        ajouter(barreau);
      }
      const a = new THREE.Vector3(M(xa), ha + 0.92, -M(ya)), b = new THREE.Vector3(M(xb), hb + 0.92, -M(yb));
      const main = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, a.distanceTo(b) + 0.03), mat);
      main.position.copy(a).lerp(b, 0.5);
      main.lookAt(b);
      ajouter(main);
    }
  };
  const dessus = i => marche * (i + 1);
  rampe([[x0 + 4, y0 + 2, dessus(0)], [cx, y0 + 2, dessus(bas)],
    [x1 - 2, y0 + 2, dessus(bas + tour / 4)], [x1 - 2, y1 - 2, dessus(bas + tour * 3 / 4)]]);
  rampe([[x0 + 4, y0 + w - 2, dessus(0)], [cx, y0 + w - 2, dessus(bas)]]);
  rampe([[cx, y1 - w + 2, dessus(bas + tour - 1)], [x0 + 4, y1 - w + 2, dessus(n - 1)]]);
  // Noyau central et poteau de départ.
  for (const [x, y, h] of [[cx, cy, hFin], [x0 + 4, y0 + w - 4, 1]]) {
    const poteau = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), mat);
    poteau.position.set(M(x), h / 2, -M(y));
    ajouter(poteau);
  }
  // Pas d'obstacle : on peut monter. La hauteur sous les pieds suit les marches
  // (hauteurEscalier), et on ne peut pas entrer dans la cage par le côté.
  infoEscalier = { x0, y0, x1, y1, cx, cy, gb, gh, bas, tour, n, marche };
}

// ---------- Étiquettes des pièces ----------

const conteneurEtiquettes = document.getElementById('etiquettes');
const etiquettes = pieces.map(p => {
  const el = document.createElement('span');
  el.textContent = p.nom;
  conteneurEtiquettes.append(el);
  const [sx, sy] = p.poly.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
  return { el, p, pos: new THREE.Vector3(M(sx / p.poly.length), 0.1, -M(sy / p.poly.length)) };
});

// ---------- Cotes (bouton Cotes, vue d'ensemble) ----------
// Longueur intérieure de chaque côté de pièce (les pièces sont tracées au nu
// intérieur des murs) et largeur de chaque ouverture, avec un trait de cote.
const cotes = [];
const matCote = new THREE.LineBasicMaterial({ color: '#1f6fd1' });
let cotesVisibles = false;
const enMetres = cm => `${(cm / 100).toFixed(2).replace('.', ',')} m`;
function coter([ax, ay], [bx, by], hauteur, texte, phase, classe = 'cote', lieux = []) {
  const lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg;
  const t = 7; // demi-longueur des petits traits d'extrémité (cm)
  const pts = [[ax, ay], [bx, by], [ax - uy * t, ay + ux * t], [ax + uy * t, ay - ux * t], [bx - uy * t, by + ux * t], [bx + uy * t, by - ux * t]]
    .map(([x, y]) => new THREE.Vector3(M(x), hauteur, -M(y)));
  const ligne = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), matCote);
  ligne.visible = false;
  scene.add(ligne);
  const el = document.createElement('span');
  el.className = classe;
  el.textContent = texte;
  el.style.display = 'none';
  conteneurEtiquettes.append(el);
  cotes.push({ el, ligne, phase, lieux, pos: new THREE.Vector3(M((ax + bx) / 2), hauteur, -M((ay + by) / 2)) });
}
// Ouvertures portées par un côté de pièce : celles d'un mur parallèle à ce côté,
// à moins d'une demi-épaisseur de mur, dont le milieu tombe sur le côté.
// Renvoie [{ s, e, phase }] en cm le long du côté.
function ouverturesDuCote(a, b) {
  const lg = Math.hypot(b[0] - a[0], b[1] - a[1]), ex = (b[0] - a[0]) / lg, ey = (b[1] - a[1]) / lg;
  const surCote = ([x, y]) => (x - a[0]) * ex + (y - a[1]) * ey;
  const trouvees = [];
  for (const m of murs) {
    if (!m.ouvertures) continue;
    const [ax, ay] = m.a, [bx, by] = m.b, lm = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lm, uy = (by - ay) / lm;
    if (Math.abs(ux * ey - uy * ex) > 0.05) continue; // pas parallèle
    for (const o of m.ouvertures) {
      const point = d => [ax + ux * d, ay + uy * d];
      const [mx, my] = point(o.pos + o.largeur / 2);
      const ecart = Math.abs((mx - a[0]) * ey - (my - a[1]) * ex);
      const t = surCote([mx, my]);
      if (ecart > m.ep / 2 + 4 || t < 0 || t > lg) continue;
      const s = Math.max(0, Math.min(surCote(point(o.pos)), surCote(point(o.pos + o.largeur))));
      const e = Math.min(lg, Math.max(surCote(point(o.pos)), surCote(point(o.pos + o.largeur))));
      trouvees.push({ s, e, phase: m.phase });
    }
  }
  return trouvees;
}
for (const p of pieces) {
  const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  p.poly.forEach((a, i) => {
    const b = p.poly[(i + 1) % p.poly.length];
    const lg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (lg < 3) return;
    const ex = (b[0] - a[0]) / lg, ey = (b[1] - a[1]) / lg;
    let nx = -ey, ny = ex;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (nx * (cx - mx) + ny * (cy - my) < 0) { nx = -nx; ny = -ny; } // vers l'intérieur
    const le = (t, d) => [a[0] + ex * t + nx * d, a[1] + ey * t + ny * d];
    // Une pièce qui n'existe qu'après travaux ne garde que les ouvertures de sa phase.
    const ouvertures = ouverturesDuCote(a, b).filter(o => !p.phase || !o.phase || o.phase === p.phase);
    // Longueur totale du côté ; plus loin du mur s'il y a une chaîne de cotes devant.
    coter(le(0, ouvertures.length ? 48 : 22), le(lg, ouvertures.length ? 48 : 22), 0.03, enMetres(lg), p.phase, 'cote', [p]);
    // Chaîne de cotes par phase : morceaux de mur pleins entre les ouvertures.
    const phases = [...new Set(ouvertures.map(o => o.phase))];
    const parPhase = !ouvertures.length ? [] : phases.some(ph => ph) ? phases.filter(ph => ph) : [undefined];
    for (const ph of parPhase) {
      const liste = ouvertures.filter(o => !o.phase || o.phase === ph).sort((u, w) => u.s - w.s);
      let t = 0;
      for (const o of [...liste, { s: lg, e: lg }]) {
        if (o.s - t >= 2) coter(le(t, 22), le(o.s, 22), 0.03, enMetres(o.s - t), p.phase || ph, 'cote', [p]);
        t = Math.max(t, o.e);
      }
    }
  });
}
// Pièces ouvertes l'une sur l'autre (passage, arche) : en visite, on voit aussi
// les cotes de la pièce d'à côté.
const liens = [];
for (const m of murs) for (const o of m.ouvertures || []) {
  const [ax, ay] = m.a, [bx, by] = m.b, lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg;
  const lieux = piecesAutour(m, o);
  if ((o.type === 'passage' || o.type === 'arche') && lieux.length === 2) liens.push({ a: lieux[0], b: lieux[1], phase: m.phase });
  coter([ax + ux * o.pos, ay + uy * o.pos], [ax + ux * (o.pos + o.largeur), ay + uy * (o.pos + o.largeur)],
    H + 0.03, `↔ ${enMetres(o.largeur)}`, m.phase, 'cote ouverture', lieux);
  const c = cotes[cotes.length - 1];
  c.posVisite = c.pos.clone();
  c.posVisite.y = Math.min(H, M(o.haut)) - 0.07; // juste sous le linteau, dans le vide de l'ouverture
}
// Cotes des enceintes (Yoann, 23/11) : hauteur du centre au-dessus du sol (trait vertical) et
// distance du centre à chaque bout du mur où elle est posée (à gauche / à droite), à hauteur de
// l'enceinte. Enceintes encastrées (100 IW6) et Chorus sur pieds, à leur place « après ».
function coterVertical(x, y, z0, z1, texte, phase, lieux) {
  const pts = [[z0, 0], [z1, 0], [z0, -6], [z0, 6], [z1, -6], [z1, 6]].map(([z, d]) => new THREE.Vector3(M(x + d), z, -M(y)));
  const ligne = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), matCote);
  ligne.visible = false; scene.add(ligne);
  const el = document.createElement('span');
  el.className = 'cote'; el.textContent = texte; el.style.display = 'none';
  conteneurEtiquettes.append(el);
  cotes.push({ el, ligne, phase, lieux, pos: new THREE.Vector3(M(x), (z0 + z1) / 2, -M(y)) });
}
for (const o of objets) {
  if (!/^(iw6-|focal-)/.test(o.id || '')) continue;
  const [x, y] = (o.apres || `${o.x},${o.y}`).split(',').map(Number);
  const encastree = o.modele === 'enceinteEncastree';
  const centre = encastree ? (o.z || 0) + (o.h || 0) / 2 : 60 + 19.5; // Chorus : pied de 60 cm + demi-enceinte
  const piece = pieces.find(p => (!p.phase || p.phase === 'apres') && dans(p.poly, x, y)) ||
    pieces.find(p => (!p.phase || p.phase === 'apres') && p.poly.some((a, i) => { const b = p.poly[(i + 1) % p.poly.length]; const lg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return Math.abs(((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / lg) < 3; }));
  if (!piece) continue;
  // Hauteur : trait vertical décalé de 15 cm vers la pièce pour ne pas être caché par l'enceinte.
  const a = ((o.angle || 0) * Math.PI) / 180, vx = Math.sin(a), vy = -Math.cos(a); // devant de l'enceinte, en plan
  coterVertical(x + vx * 15, y + vy * 15, 0, M(centre), `↕ ${enMetres(centre)}`, 'apres', [piece]);
  // Mur porteur : côté de la pièce le plus proche ; distances du centre à ses deux bouts.
  let meilleur = null;
  piece.poly.forEach((p0, i) => {
    const p1 = piece.poly[(i + 1) % piece.poly.length], lg = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (lg < 20) return;
    const ux = (p1[0] - p0[0]) / lg, uy = (p1[1] - p0[1]) / lg, t = (x - p0[0]) * ux + (y - p0[1]) * uy, d = Math.abs((x - p0[0]) * uy - (y - p0[1]) * ux);
    if (t < 0 || t > lg) return;
    if (!meilleur || d < meilleur.d) meilleur = { p0, p1, ux, uy, t, lg, d };
  });
  if (!meilleur || meilleur.d > (encastree ? 8 : 60)) continue;
  const { p0, ux, uy, t, lg } = meilleur, dec = [vx * 6, vy * 6];
  const le = s => [p0[0] + ux * s + dec[0], p0[1] + uy * s + dec[1]];
  // Seulement vers le coin le plus proche (l'autre traverserait le mur et croiserait les
  // cotes de l'enceinte voisine) ; la longueur totale du mur est déjà cotée au sol.
  if (t <= lg - t) coter(le(0), le(t), M(centre), `↔ ${enMetres(t)} du coin`, 'apres', 'cote', [piece]);
  else coter(le(t), le(lg), M(centre), `↔ ${enMetres(lg - t)} du coin`, 'apres', 'cote', [piece]);
}
function reglerCotes() {
  for (const c of cotes) {
    c.ligne.visible = cotesVisibles && visible(c.phase) && niveauMontre(c.niveau);
    // En visite, la cote d'une ouverture descend juste sous le haut de l'ouverture
    // (en vue d'ensemble, elle est posée sur le dessus du mur).
    c.ligne.position.y = mode === 'visite' && c.posVisite ? c.posVisite.y - c.pos.y : 0;
  }
  document.getElementById('cotes')?.setAttribute('aria-pressed', String(cotesVisibles));
}
document.getElementById('cotes')?.addEventListener('click', () => {
  cotesVisibles = !cotesVisibles;
  reglerCotes();
});

// ---------- Étage ----------
// Combles : murs découpés sous le toit, plancher percé par la trémie, rampants,
// plafond plat, fenêtres de toit. Chaque élément porte userData.niveau = 1 pour le
// bouton Étage (vue d'ensemble) ; le toit (userData.toit) n'apparaît qu'en visite.
const piecesEtage = etage ? etage.pieces.map(p => ({ ...p, niveau: 1 })) : [];
const toit = etage?.toit;
// Hauteur sous toit (cm, au-dessus du plancher de l'étage) en un point du plan.
function hauteurToit(x, y) {
  // Dans l'épaisseur d'un mur bas, on garde la hauteur de sa face intérieure : le
  // haut du mur rejoint ainsi le rampant, sans jour.
  const yc = Math.max(toit.ySud, Math.min(toit.yNord, y));
  let h = Math.min(toit.plafond, toit.hSud + toit.pente * (yc - toit.ySud), toit.hNord + toit.pente * (toit.yNord - yc));
  // Avancée : son propre rampant, du mur bas du fond jusqu'au plafond plat.
  const l = toit.lucarne;
  const yPlafondNord = toit.yNord - (toit.plafond - toit.hNord) / toit.pente; // début du plafond plat côté nord
  if (l && x >= l.x0 - 4 && x <= l.x1 + 4 && y <= l.yFond + 6 && y >= yPlafondNord) {
    h = Math.max(h, Math.min(toit.plafond, l.hFond + toit.pente * (l.yFond - Math.min(y, l.yFond))));
  }
  return Math.max(h, 0);
}
function ajouterEtage(mesh, extra = {}) {
  mesh.position.y += BASE_ETAGE;
  Object.assign(mesh.userData, { niveau: 1 }, extra);
  return mesh;
}
// Mur de l'étage : pans pleins entre les ouvertures, dont le haut suit le toit.
function murEtage(m) {
  const [ax, ay] = m.a, [bx, by] = m.b, lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg;
  const haut = u => hauteurToit(ax + ux * u, ay + uy * u);
  const pan = (s, e, bas, plafonne) => {
    if (e - s < 0.5) return;
    const pts = [[s, bas], [e, bas]];
    for (let u = e; u >= s - 1e-6; u -= Math.min(10, Math.max(e - s, 0.5))) pts.push([u, plafonne ?? haut(u)]);
    if (pts[pts.length - 1][0] > s) pts.push([s, plafonne ?? haut(s)]);
    if (pts.slice(2).every(([, v]) => v - bas < 0.5)) return;
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(M(u), M(Math.max(v, bas))))), { depth: M(m.ep), bevelEnabled: false });
    geo.translate(0, 0, -M(m.ep) / 2);
    const mesh = new THREE.Mesh(geo, matMur);
    mesh.position.set(M(ax), 0, -M(ay));
    mesh.rotation.y = Math.atan2(by - ay, bx - ax);
    ajouter(ajouterEtage(mesh), undefined, true);
    piecesDeMur.push(mesh);
    if (bas < 120) obstacles.push({ cx: M(ax + ux * (s + e) / 2), cz: -M(ay + uy * (s + e) / 2), angle: Math.atan2(by - ay, bx - ax), hl: M(e - s) / 2, he: M(m.ep) / 2, niveau: 1 });
  };
  let t = 0;
  for (const o of (m.ouvertures || []).slice().sort((p, q) => p.pos - q.pos)) {
    pan(t, o.pos, 0);
    pan(o.pos, o.pos + o.largeur, o.haut);                       // linteau
    if (o.allege > 0) pan(o.pos, o.pos + o.largeur, 0, o.allege); // allège
    if (o.type === 'fenetre') {
      const vitre = new THREE.Mesh(new THREE.BoxGeometry(M(o.largeur), M(o.haut - o.allege), 0.02), matVitre);
      vitre.position.set(M(ax + ux * (o.pos + o.largeur / 2)), M((o.allege + o.haut) / 2), -M(ay + uy * (o.pos + o.largeur / 2)));
      vitre.rotation.y = Math.atan2(by - ay, bx - ax);
      ajouter(ajouterEtage(vitre), undefined, false);
    }
    t = o.pos + o.largeur;
  }
  pan(t, lg, 0);
}
// Surface plane du toit à partir de points du plan (cm) et de leur hauteur (cm).
const matToit = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 1, side: THREE.DoubleSide });
const matFenetreToit = new THREE.MeshStandardMaterial({ color: '#bcd6ea', emissive: '#6f8fa8', roughness: 0.2, side: THREE.DoubleSide });
function surfaceToit(points, materiau = matToit, decalage = 0) {
  const geo = new THREE.BufferGeometry().setFromPoints(points.map(([x, y, h]) => new THREE.Vector3(M(x), M(h) - decalage, -M(y))));
  geo.setIndex(points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, materiau);
  ajouter(ajouterEtage(mesh, { toit: true }), undefined, true);
  plafonds.push(mesh);
  return mesh;
}
if (etage) {
  // Planchers (la mezzanine est percée par la trémie).
  for (const p of piecesEtage) {
    const geo = formeTrouee(p.poly, etage.tremie) || (() => { const g = new THREE.ShapeGeometry(formeDe(p.poly)); g.rotateX(-Math.PI / 2); return g; })();
    const sol = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: p.sol, roughness: 0.85 }));
    sol.position.y = 0.001;
    ajouter(ajouterEtage(sol), undefined, false);
  }
  // Chants de la dalle autour de la trémie (entre le plafond du RDC et le plancher).
  const [t0, t1, t2, t3] = etage.tremie, ep = BASE_ETAGE - H;
  for (const [x, y, l, p] of [[t0, t1, t2 - t0, 1], [t0, t3 - 1, t2 - t0, 1], [t0, t1, 1, t3 - t1], [t2 - 1, t1, 1, t3 - t1]]) {
    const chant = new THREE.Mesh(new THREE.BoxGeometry(M(l), ep, M(p)), matMur);
    chant.position.set(M(x + l / 2), H + ep / 2, -M(y + p / 2));
    ajouter(chant, undefined, false);
  }
  etage.murs.forEach(murEtage);
  // Toit : rampants sud et nord, plafond plat, lucarne de la mezzanine.
  const { xOuest: xo, xEst: xe, ySud: ys, yNord: yn, hSud, hNord, pente, plafond: hp, lucarne: l } = toit;
  const ys2 = ys + (hp - hSud) / pente, yn2 = yn - (hp - hNord) / pente;
  surfaceToit([[xo, ys, hSud], [xe, ys, hSud], [xe, ys2, hp], [xo, ys2, hp]]);
  surfaceToit([[xo, ys2, hp], [xe, ys2, hp], [xe, yn2, hp], [xo, yn2, hp]]);
  const morceauxNord = l ? [[xo, l.x0], [l.x1, xe]] : [[xo, xe]];
  for (const [a, b] of morceauxNord) surfaceToit([[a, yn, hNord], [b, yn, hNord], [b, yn2, hp], [a, yn2, hp]]);
  if (l) {
    // Rampant de l'avancée, plafond plat jusqu'au plafond général, et jouée côté est
    // (triangle entre les deux rampants ; côté ouest, la cloison de la chambre 3 la ferme).
    const yHaut = l.yFond - (hp - l.hFond) / pente;
    surfaceToit([[l.x0, l.yFond, l.hFond], [l.x1, l.yFond, l.hFond], [l.x1, yHaut, hp], [l.x0, yHaut, hp]]);
    if (yHaut > yn2) surfaceToit([[l.x0, yHaut, hp], [l.x1, yHaut, hp], [l.x1, yn2, hp], [l.x0, yn2, hp]]);
    // Jouée : du mur bas jusqu'au plafond plat, entre le rampant principal et celui de l'avancée.
    surfaceToit([[l.x1, yn, hNord], [l.x1, yn, Math.min(hp, l.hFond + pente * (l.yFond - yn))], [l.x1, Math.min(yHaut, yn), hp], [l.x1, yn2, hp]]);
  }
  // Fenêtres de toit : posées 1 cm sous le rampant.
  for (const f of etage.fenetresToit || []) {
    const [x0, y0, x1, y1] = f.r;
    surfaceToit([[x0, y0, hauteurToit(x0, y0)], [x1, y0, hauteurToit(x1, y0)], [x1, y1, hauteurToit(x1, y1)], [x0, y1, hauteurToit(x0, y1)]], matFenetreToit, 0.01);
  }
  // Garde-corps autour de la trémie, sauf côté arrivée de l'escalier (ouest, en haut).
  const matGarde = new THREE.MeshStandardMaterial({ color: '#9a9a96', roughness: 0.8 });
  const garde = ([ax, ay], [bx, by]) => {
    const lg = Math.hypot(bx - ax, by - ay), nb = Math.max(1, Math.round(lg / 12));
    for (let k = 0; k <= nb; k++) {
      const barreau = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.9, 0.035), matGarde);
      barreau.position.set(M(ax + (bx - ax) * k / nb), 0.45, -M(ay + (by - ay) * k / nb));
      ajouter(ajouterEtage(barreau), undefined, true);
    }
    const main = new THREE.Mesh(new THREE.BoxGeometry(M(lg) + 0.03, 0.045, 0.055), matGarde);
    main.position.set(M((ax + bx) / 2), 0.92, -M((ay + by) / 2));
    main.rotation.y = Math.atan2(by - ay, bx - ax);
    ajouter(ajouterEtage(main), undefined, true);
  };
  const e = infoEscalier;
  if (e) {
    // Côté sud, sous le rampant : pas de garde-corps (remarque de Yoann). Une barrière
    // longe la trémie côté ouest, avant la sortie de l'escalier.
    const arrivee = e.y1 - (e.y1 - e.y0) * 0.45; // début de la volée du haut
    garde([t0, t3], [t2, t3]);
    garde([t0, etage.debutGardeOuest ?? t1], [t0, arrivee]);
  }
  // Spots, étiquettes et cotes des pièces de l'étage.
  for (const p of piecesEtage) {
    const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const lampe = new THREE.PointLight('#fff0dc', 0, 0, 2);
    lampe.position.set(M(cx), BASE_ETAGE + M(hauteurToit(cx, cy)) - 0.12, -M(cy));
    lampe.userData.niveau = 1;
    scene.add(lampe);
    elements.push(lampe);
    lampes.push(lampe);
    const el = document.createElement('span');
    el.textContent = p.nom;
    conteneurEtiquettes.append(el);
    etiquettes.push({ el, p, pos: new THREE.Vector3(M(cx), BASE_ETAGE + 0.1, -M(cy)) });
    p.poly.forEach((a, i) => {
      const b = p.poly[(i + 1) % p.poly.length];
      const lg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (lg < 3) return;
      let nx = -(b[1] - a[1]) / lg, ny = (b[0] - a[0]) / lg;
      if (nx * (cx - (a[0] + b[0]) / 2) + ny * (cy - (a[1] + b[1]) / 2) < 0) { nx = -nx; ny = -ny; }
      coter([a[0] + nx * 22, a[1] + ny * 22], [b[0] + nx * 22, b[1] + ny * 22], BASE_ETAGE + 0.03, enMetres(lg), undefined, 'cote', [p]);
      cotes[cotes.length - 1].niveau = 1;
    });
  }
}

// ---------- Toit extérieur (ardoise) ----------
// Toit à deux pans sur le corps de la maison, faîtage est-ouest au milieu (y = 469,
// comme le faîtage de l'étage), pignons à l'ouest et à l'est ; toit à quatre pans
// sur le garage. Pente et débords supposés (40°, 30 cm) : à confirmer.
// Visible en visite (on le voit de dehors) et, en vue d'ensemble, avec le bouton Toit.
const toitDehors = [];
function pan(points, materiau = matArdoise, phase) {
  const geo = new THREE.BufferGeometry().setFromPoints(points.map(([x, y, h]) => new THREE.Vector3(M(x), M(h), -M(y))));
  geo.setIndex(points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
  geo.computeVertexNormals();
  // Coordonnées de texture en mètres, rangs d'ardoise parallèles à l'égout : le long de
  // l'égout (x ou z selon le pan) et dans la pente (longueur vraie, en tenant compte de la hauteur).
  const n = geo.attributes.normal, pos = geo.attributes.position, uv = [];
  const versZ = Math.abs(n.getZ(0)) >= Math.abs(n.getX(0));
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    uv.push(versZ ? x : z, Math.hypot(versZ ? z : x, y) * Math.sign(y || 1));
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, materiau);
  mesh.material.side = THREE.DoubleSide;
  ajouter(mesh, phase, true);
  mesh.userData.toitDehors = true;
  toitDehors.push(mesh);
}
if (etage) {
  const p = 0.84, deb = 30, egout = 255;
  const [xo, xe, ys, yn] = [320 - deb, 1578 + deb, 0 - deb, 938 + deb], yf = 469;
  const hf = egout + p * (yf - ys);
  pan([[xo, ys, egout], [xe, ys, egout], [xe, yf, hf], [xo, yf, hf]]);
  pan([[xo, yn, egout], [xe, yn, egout], [xe, yf, hf], [xo, yf, hf]]);
  // (Claude, 28/12/2026) Gouttières blanches au bas des deux pans et leurs descentes aux angles est (photo de la façade sud).
  // Au nord, la gouttière s'arrêtera à l'extension : celle-ci reçoit le bas du pan entre x = 420 et 932 après les travaux.
  const gouttiere = (x0, x1, y, phase) => { const g = new THREE.Mesh(new THREE.BoxGeometry(M(x1 - x0), M(11), M(12)), matGouttiere); g.position.set(M((x0 + x1) / 2), M(egout - 6), -M(y)); ajouter(g, phase, true); g.userData.toitDehors = true; toitDehors.push(g); };
  gouttiere(xo, xe, ys - 5); gouttiere(xo, xe, yn + 5, 'avant'); gouttiere(xo, 400, yn + 5, 'apres'); gouttiere(935, xe, yn + 5, 'apres');
  for (const [x, y] of [[1570, 32], [1570, 844]]) { const tuyau = new THREE.Mesh(new THREE.CylinderGeometry(M(4), M(4), M(egout - 8), 12), matGouttiere); tuyau.position.set(M(x), M((egout - 8) / 2), -M(y)); ajouter(tuyau, undefined, true); } // tuyaux contre la façade
  // Pignons en crépi (triangles au-dessus des murs).
  for (const x of [320, 1578]) pan([[x, -deb, H * 100], [x, 938 + deb, H * 100], [x, yf, hf]], matCrepiPignon);
  // Garage : un seul pan, adossé à la maison (dit par Yoann le 18/11) : égout côté limite
  // ouest, il monte vers le pignon de la maison. Pente supposée 35°, à confirmer.
  const pg = 0.7, [gx0, gx1, gy0, gy1] = [0 - 20, 320, 145 - 20, 791 + 20], ge = 250, gh = ge + pg * (gx1 - gx0);
  pan([[gx0, gy0, ge], [gx0, gy1, ge], [gx1, gy1, gh], [gx1, gy0, gh]]);
  // Murs en triangle au nord et au sud, sous le pan.
  for (const y of [145, 791]) pan([[0, y, ge], [320, y, ge], [320, y, ge + pg * (320 - gx0)]], matCrepiPignon);

  // Velux (plan de masse DPC02 et photos) : trois sur le pan nord, dont un double, un sur le
  // pan sud. Cadre gris et vitre sombre, posés à plat sur l'ardoise. Tailles estimées sur le plan.
  const hToit = y => (y < yf ? egout + p * (y - ys) : egout + p * (yn - y)) + 3;
  const matCadreVelux = new THREE.MeshStandardMaterial({ color: '#5a5e63', roughness: 0.5 });
  const matVitreVelux = new THREE.MeshStandardMaterial({ color: '#27313b', roughness: 0.15, metalness: 0.3 });
  const velux = (xc, y0, y1, l) => {
    const [xa, xb] = [xc - l / 2, xc + l / 2];
    pan([[xa, y0, hToit(y0)], [xb, y0, hToit(y0)], [xb, y1, hToit(y1)], [xa, y1, hToit(y1)]], matCadreVelux);
    const [ia, ib, j0, j1] = [xa + 7, xb - 7, y0 + 6, y1 - 6];
    pan([[ia, j0, hToit(j0) + 1], [ib, j0, hToit(j0) + 1], [ib, j1, hToit(j1) + 1], [ia, j1, hToit(j1) + 1]], matVitreVelux);
  };
  velux(530, 650, 770, 78);
  velux(842, 560, 680, 78); velux(842, 700, 820, 78);
  velux(1394, 650, 770, 78);
  velux(1110, 190, 310, 78);

  // (Claude, 28/12/2026) Les deux maisons d'en face, vues depuis la porte (photo du matin). Places et tailles estimées sur la photo.
  const debutVoisins = toitDehors.length; // leurs toits ne suivent pas le bouton « Toit », qui sert à ouvrir notre maison
  for (const [vx0, vx1, vy0, vy1] of [[960, 1900, -2900, -2050], [-500, 480, -3900, -3000]]) {
    const murs = new THREE.Mesh(new THREE.BoxGeometry(M(vx1 - vx0), 2.5, M(vy1 - vy0)), matCrepi); murs.position.set(M((vx0 + vx1) / 2), 1.25, -M((vy0 + vy1) / 2)); ajouter(murs); // corps crème
    const milieu = (vy0 + vy1) / 2, faitage = 250 + 0.84 * ((vy1 - vy0) / 2 + 30); // même pente que chez nous
    pan([[vx0 - 20, vy1 + 30, 250], [vx1 + 20, vy1 + 30, 250], [vx1 + 20, milieu, faitage], [vx0 - 20, milieu, faitage]]); // pan côté rue
    pan([[vx0 - 20, vy0 - 30, 250], [vx1 + 20, vy0 - 30, 250], [vx1 + 20, milieu, faitage], [vx0 - 20, milieu, faitage]]); // pan de derrière
    for (const x of [vx0, vx1]) pan([[x, vy0 - 30, 250], [x, vy1 + 30, 250], [x, milieu, faitage]], matCrepiPignon); // pignons
    for (const [centre, largeur, bas, haut, matiere] of [[vx0 + 170, 240, 0, 205, matMenuiserie], [vx0 + 480, 120, 90, 215, matVitreVelux], [vx1 - 180, 120, 90, 215, matVitreVelux]]) { // garage blanc, deux fenêtres
      const panneau = new THREE.Mesh(new THREE.BoxGeometry(M(largeur), M(haut - bas), 0.04), matiere); panneau.position.set(M(centre), M((bas + haut) / 2), -M(vy1 + 2)); ajouter(panneau);
    }
    const cheminee = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.7), matCrepi); cheminee.position.set(M(vx1 - 60), M(faitage + 30), -M(milieu)); ajouter(cheminee); // souche claire au faîtage
  }
  for (const morceau of toitDehors.splice(debutVoisins)) morceau.userData.toitDehors = false; // sortis de la liste du bouton

  // (Claude, 17/12/2026) Extension : toit plat refait d'après les notes du couvreur à la réunion
  // de lancement (16/12, plan annoté « dessus OSB point bas +2,77, isolant 120 mm, 14 cm ») :
  // dessus de l'OSB à 2,77 m au point bas, 14 cm de pente, 12 cm d'isolant et la membrane
  // par-dessus, acrotère à +3,15 m (plan de masse) coiffé d'une couvertine, descente d'eau
  // pluviale à l'angle nord-ouest (flèche « EP » du plan). Sens de la pente (vers le nord,
  // côté de la flèche) supposé : à confirmer. Seulement après travaux.
  const [ex0, ex1, ey0, ey1] = [420, 932, 921, 1408]; // contour extérieur de l'extension (cm) : ouest, est, sud (maison), nord
  const epaisseurMur = 40; // épaisseur des murs de l'extension (cm), donc de l'acrotère
  const acro = 315; // dessus de l'acrotère (cm), cote +3,15 du plan de masse
  const osbBas = 277; // dessus de l'OSB au point bas (cm), note du couvreur
  const pente = 14; // différence de hauteur entre le point haut et le point bas (cm), note « 14 cm »
  const isolantEtMembrane = 13; // 12 cm d'isolant + environ 1 cm de membrane d'étanchéité (cm)
  const toitBas = osbBas + isolantEtMembrane; // dessus de la membrane au nord, côté descente (290 cm)
  const toitHaut = toitBas + pente; // dessus de la membrane au sud, contre la maison (304 cm)
  const [ix0, ix1, iy1] = [ex0 + epaisseurMur, ex1 - epaisseurMur, ey1 - epaisseurMur]; // bords intérieurs de l'acrotère (cm)
  const hauteurMembrane = y => toitHaut - pente * (y - ey0) / (iy1 - ey0); // hauteur de la membrane en un point (cm), du sud vers le nord
  const matMembrane = new THREE.MeshStandardMaterial({ color: '#4a4c50', roughness: 0.9 }); // membrane gris foncé, comme avant
  pan([[ix0, ey0, toitHaut], [ix1, ey0, toitHaut], [ix1, iy1, toitBas], [ix0, iy1, toitBas]], matMembrane, 'apres'); // toit en pente douce entre les acrotères
  // Acrotère : face extérieure en crépi (du haut du mur jusqu'à +3,15) sur les trois côtés libres.
  for (const [a, b] of [[[ex0, ey1], [ex1, ey1]], [[ex0, ey0], [ex0, ey1]], [[ex1, ey0], [ex1, ey1]]]) { // nord, ouest, est
    pan([[a[0], a[1], H * 100], [b[0], b[1], H * 100], [b[0], b[1], acro], [a[0], a[1], acro]], matCrepiPignon, 'apres'); // face extérieure
  }
  // Faces intérieures de l'acrotère : de la membrane (qui suit la pente) jusqu'au dessus.
  pan([[ix0, iy1, toitBas], [ix1, iy1, toitBas], [ix1, iy1, acro], [ix0, iy1, acro]], matCrepiPignon, 'apres'); // côté nord, hauteur constante
  pan([[ix0, ey0, hauteurMembrane(ey0)], [ix0, iy1, toitBas], [ix0, iy1, acro], [ix0, ey0, acro]], matCrepiPignon, 'apres'); // côté ouest, suit la pente
  pan([[ix1, ey0, hauteurMembrane(ey0)], [ix1, iy1, toitBas], [ix1, iy1, acro], [ix1, ey0, acro]], matCrepiPignon, 'apres'); // côté est, suit la pente
  // Couvertine (chapeau en aluminium gris sur l'acrotère, 2 cm au-dessus du crépi).
  const matCouvertine = new THREE.MeshStandardMaterial({ color: '#8a8d91', roughness: 0.45, metalness: 0.4 }); // aluminium gris clair
  const couvertine = acro + 2; // dessus de la couvertine (cm)
  pan([[ex0, iy1, couvertine], [ex1, iy1, couvertine], [ex1, ey1, couvertine], [ex0, ey1, couvertine]], matCouvertine, 'apres'); // sur l'acrotère nord
  pan([[ex0, ey0, couvertine], [ix0, ey0, couvertine], [ix0, iy1, couvertine], [ex0, iy1, couvertine]], matCouvertine, 'apres'); // sur l'acrotère ouest
  pan([[ix1, ey0, couvertine], [ex1, ey0, couvertine], [ex1, iy1, couvertine], [ix1, iy1, couvertine]], matCouvertine, 'apres'); // sur l'acrotère est
  // Descente d'eau pluviale (tuyau gris anthracite de 8 cm) contre la façade ouest, à l'angle
  // nord-ouest : l'eau sort par une gargouille percée dans l'acrotère au point bas.
  const matDescente = new THREE.MeshStandardMaterial({ color: '#4b4f54', roughness: 0.6 }); // anthracite, comme les menuiseries
  const [dx, dy] = [ex0 - 6, ey1 - 20]; // position du tuyau (cm) : 6 cm devant la façade ouest, 20 cm de l'angle
  const tuyau = new THREE.Mesh(new THREE.CylinderGeometry(M(4), M(4), M(toitBas - 10), 12), matDescente); // tuyau vertical Ø 8 cm, du sol jusque sous la gargouille
  tuyau.position.set(M(dx), M((toitBas - 10) / 2), -M(dy)); // centré sur sa hauteur (repère 3D : y vers le haut, z = -y du plan)
  const gargouille = new THREE.Mesh(new THREE.BoxGeometry(M(epaisseurMur + 10), M(8), M(10)), matDescente); // trop-plein à travers l'acrotère ouest
  gargouille.position.set(M(ex0 + epaisseurMur / 2 - 6), M(toitBas - 4), -M(dy)); // au ras de la membrane, au point bas
  const boite = new THREE.Mesh(new THREE.BoxGeometry(M(16), M(20), M(14)), matDescente); // boîte à eau qui reçoit l'eau en haut du tuyau
  boite.position.set(M(dx), M(toitBas - 18), -M(dy)); // juste sous la gargouille
  for (const piece of [tuyau, gargouille, boite]) { // les trois pièces de la descente
    ajouter(piece, 'apres', true); // ajoutées à la scène, seulement après travaux
    piece.userData.toitDehors = true; // traitées comme le toit : visibles en visite et avec le bouton Toit
    toitDehors.push(piece); // rangées avec les pans du toit
  }
}
let voirToit = false;
document.getElementById('toit')?.addEventListener('click', () => {
  voirToit = !voirToit;
  document.getElementById('toit').setAttribute('aria-pressed', String(voirToit));
  appliquerPhase();
});
document.getElementById('voir-meubles')?.addEventListener('click', () => {
  voirMeubles = !voirMeubles;
  document.getElementById('voir-meubles').setAttribute('aria-pressed', String(voirMeubles));
  // Plus de meubles à l'écran : on sort du mode Déplacer.
  if (!voirMeubles && modeMeubles) document.getElementById('meubles').click();
  appliquerPhase();
});
// (Claude, 16/12/2026) Bouton « Ixina » (demande de Yoann : masquer la cuisine quand on veut) :
// cache ou montre toute la cuisine Ixina (meubles, îlot, électroménager, tabourets), pour voir
// la pièce vide. Nommé « Ixina » car « 🍳 Cuisine » ouvre déjà le panneau « cuisiner pour de faux ».
let voirCuisine = true; // vrai = cuisine affichée (état de départ)
const boutonVoirCuisine = document.createElement('button'); // bouton créé ici, comme « Plafonds »
boutonVoirCuisine.id = 'voir-cuisine'; // identifiant, pour le retrouver
boutonVoirCuisine.setAttribute('aria-pressed', 'true'); // enfoncé = cuisine visible
boutonVoirCuisine.title = 'Montrer ou cacher la cuisine Ixina'; // bulle d'aide au survol
boutonVoirCuisine.textContent = '🗄 Ixina'; // libellé à l'écran
document.getElementById('voir-meubles')?.after(boutonVoirCuisine); // juste après « Meubles »
boutonVoirCuisine.addEventListener('click', () => {
  voirCuisine = !voirCuisine; // on inverse l'état
  boutonVoirCuisine.setAttribute('aria-pressed', String(voirCuisine)); // le bouton suit l'état
  appliquerPhase(); // on refait l'affichage avec la cuisine montrée ou cachée
});
document.getElementById('fenetres')?.addEventListener('click', () => {
  voirFenetres = !voirFenetres;
  document.getElementById('fenetres').setAttribute('aria-pressed', String(voirFenetres));
  appliquerPhase();
});
// Bouton Plafonds (vue d'ensemble) : plafonds du RDC en transparence, les zones peintes
// (plafond vert de la cuisine) bien visibles par-dessus.
let voirPlafonds = false;
function reglerPlafonds() {
  const transparent = mode !== 'visite';
  for (const m of plafondsRdc) {
    const mat = m.material;
    mat.transparent = transparent;
    mat.opacity = transparent ? (m.userData.peint ? 0.75 : 0.12) : 1;
    mat.depthWrite = !transparent;
  }
}
const boutonPlafonds = document.createElement('button');
boutonPlafonds.id = 'plafonds';
boutonPlafonds.setAttribute('aria-pressed', 'false');
boutonPlafonds.textContent = '⬜ Plafonds';
document.getElementById('toit')?.after(boutonPlafonds);
boutonPlafonds.addEventListener('click', () => {
  voirPlafonds = !voirPlafonds;
  boutonPlafonds.setAttribute('aria-pressed', String(voirPlafonds));
  appliquerPhase();
});

// Hauteur des marches sous les pieds (m), en continu le long de l'escalier ;
// null hors de la cage.
function hauteurEscalier(x, y) {
  const e = infoEscalier;
  if (!e || x < e.x0 || x > e.x1 || y < e.y0 || y > e.y1) return null;
  let i;
  if (x >= e.cx) i = e.bas + (Math.max(-Math.PI / 2, Math.min(Math.PI / 2, Math.atan2(y - e.cy, x - e.cx))) + Math.PI / 2) / Math.PI * e.tour;
  else if (y < e.cy) i = (x - e.x0) / e.gb;
  else i = e.bas + e.tour + (e.cx - x) / e.gh;
  return e.marche * Math.max(0, Math.min(e.n, i));
}

// ---------- Modes ----------

let phase = 'apres';
let mode = 'ensemble';
const tactile = matchMedia('(pointer: coarse)').matches;
if (tactile) document.body.classList.add('tactile');

function visible(ph) { return !ph || ph === phase; }
// Bouton Étage (vue d'ensemble) : montre l'étage par-dessus le RDC. En visite, tout
// est construit, toit compris, pour pouvoir monter.
let voirEtage = false;
const niveauMontre = niv => mode === 'visite' || (niv === 1) === voirEtage || (!niv && !voirEtage);
function appliquerPhase() {
  rendu.shadowMap.needsUpdate = true; // (04/12) ce qui est montré change : ombres à refaire
  // Chaque meuble reprend sa place de la phase affichée.
  for (const g of meubles) { Object.assign(g.userData, { reserve: false }, g.userData.places[phase]); placerMeuble(g); }
  for (const e of elements) {
    e.visible = !e.userData.reserve &&
      (mode === 'visite' || !plafonds.includes(e) || (voirPlafonds && !voirEtage && plafondsRdc.includes(e))) &&
      (e.userData.niveau !== 1 || mode === 'visite' || voirEtage) &&
      (!e.userData.toitDehors || mode === 'visite' || voirToit) &&
      (!e.userData.menuiserie || voirFenetres) && !e.userData.porteOuverte &&
      (!e.userData.meuble || voirMeubles) && dansFrise(e) && // (04/12) phase affichée, ou étape de la frise
      (voirCuisine || !(e.userData.cuisineIxina || e.userData.cuisine)); // (Claude, 16/12/2026) bouton « Cuisine »
    if (e.isLight) e.userData.allumable = e.visible; // (04/12) choisirLampes garde les plus proches
  }
  reglerLampes(mode === 'visite');
  reglerCotes();
  reglerPlafonds();
  majReserve();
  majElec();
  majPortes(); // arcs d'ouverture : rouges si un meuble visible est dans le passage
  majCouleurVaisselier();
}
var vaisselierPeint = null, blancVaisselier = null;
function majCouleurVaisselier() {
  if (!vaisselierPeint) return;
  blancVaisselier ||= vaisselierPeint.color.clone();
  let couleur = null;
  try { if (phase === 'apres') couleur = banquettesRepas().find(g => !g.userData.places.apres?.reserve)?.userData.meuble.couleur; } catch { /* pas encore prêt */ }
  if (couleur) vaisselierPeint.color.set(couleur); else vaisselierPeint.color.copy(blancVaisselier);
}

const camEnsemble = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
camEnsemble.position.set(CENTRE.x + 9, 17, CENTRE.z + 15);
const orbite = new OrbitControls(camEnsemble, rendu.domElement);
orbite.target.copy(CENTRE);
orbite.enableDamping = true;
orbite.maxPolarAngle = Math.PI * 0.48;
orbite.minDistance = 4;
orbite.maxDistance = 45;
// Vue de contrôle : #vue=cibleX,cibleY,cibleH,camX,camY,camH (cm, coordonnées du plan) cadre un
// meuble de près, pour vérifier un modèle sans manipuler la souris.
const vueDemandee = /^#vue=([-\d.,]+)/.exec(location.hash);
if (vueDemandee) {
  const [tx, ty, th, cx, cy, ch] = vueDemandee[1].split(',').map(Number);
  orbite.minDistance = 0.3;
  orbite.target.set(M(tx), M(th), -M(ty));
  camEnsemble.position.set(M(cx), M(ch), -M(cy));
}

const camVisite = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 120);
const joueur = { x: M(740), z: -M(220), lacet: 0.8, tangage: 0, yeux: 1.70, alt: 0, niveau: 0 };// ---------- Déplacer les meubles (bouton Meubles, vue d'ensemble) ----------
// Attraper un meuble et le faire glisser au sol ; une barre permet de le tourner.
// Positions enregistrées : window.MAISON_SAUVER_MOBILIER (appli) ou le navigateur.
let modeMeubles = false, meubleChoisi = null, glisse = null, minuterieSauvegarde = null, pileMeubles = [];
const solPlan = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const pointeur = new THREE.Vector2(), rayonMeuble = new THREE.Raycaster(), surSol = new THREE.Vector3();
const cadre = new THREE.BoxHelper(undefined, '#f5b800');
cadre.visible = false;
scene.add(cadre);
const barreMeuble = document.createElement('div');
barreMeuble.style.cssText = 'position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:5;display:none;flex-wrap:wrap;justify-content:center;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;gap:6px;align-items:center;background:#1e2429;color:#fff;padding:6px 8px;border-radius:22px;font:600 13px system-ui;box-shadow:0 4px 14px rgb(0 0 0 / .3)';
barreMeuble.innerHTML = '<span id="nom-meuble" style="padding:0 6px"></span>' +
  ['⇄ Autre|autre', '↔ Rallonge|rallonge', '↺ 15°|-15', '↻ 15°|15', '↻ 90°|90', 'Origine|origine', '📦 Ranger|ranger', 'OK|ok'].map(t => {
    const [lib, val] = t.split('|');
    return `<button data-tourner="${val}"${val === 'rallonge' ? ' hidden' : ''} style="font:inherit;border:0;border-radius:999px;padding:6px 10px;background:${val === 'ok' ? '#f5b800' : '#38424a'};color:${val === 'ok' ? '#1e2429' : '#fff'};cursor:pointer">${lib}</button>`;
  }).join('');
document.body.append(barreMeuble);
function choisirMeuble(g) {
  meubleChoisi = g;
  cadre.visible = !!g;
  if (g) cadre.setFromObject(g);
  barreMeuble.style.display = g ? 'flex' : 'none';
  barreMeuble.querySelector('[data-tourner="rallonge"]').hidden = !g?.rallonge; // table seulement
  if (g) barreMeuble.querySelector('#nom-meuble').innerHTML = nomEtReference(g.userData.meuble);
}
// Objet à l'essai (achat envisagé) : ref = { magasin, nom, prix (€), url } → « nom · magasin · prix · Voir ».
function nomEtReference(o) {
  const r = o.ref;
  if (!r) return esc(o.nom || o.id);
  // Prix en francs suisses : converti en euros au cours du 16/11/2026 (1 CHF ≈ 1,08 €, taux médian).
  const CHF_EUR = 1.08, nb = v => Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const prix = !r.prix ? '' : r.devise === 'CHF' ? `${nb(r.prix)} CHF (≈ ${nb(Math.round(r.prix * CHF_EUR * 100) / 100)} €)` : `${nb(r.prix)} ${r.devise || '€'}`;
  return `${esc(o.nom || o.id)}<small style="font-weight:400;opacity:.8"> · ${esc([r.magasin, r.nom].filter(Boolean).join(' '))}${prix ? ` · ${prix}` : ''}</small>` +
    (r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:#f5b800">Voir</a>` : '');
}
// Meubles qui suivent celui-ci (option suit=id : les chaises suivent la table).
const suiveurs = g => meubles.filter(f => f.userData.meuble.suit === g.userData.meuble.id && visible(f.userData.phase) && !f.userData.reserve);
// Déplace et tourne un meuble ; ceux qui le suivent gardent leur place autour de lui.
function bougerMeuble(g, x, y, angle) {
  const u = g.userData, da = (angle - u.angle) * Math.PI / 180, c = Math.cos(da), s = Math.sin(da);
  for (const f of suiveurs(g)) {
    const v = f.userData, rx = v.x - u.x, ry = v.y - u.y;
    Object.assign(v, { x: x + rx * c - ry * s, y: y + rx * s + ry * c, angle: ((v.angle + angle - u.angle) % 360 + 360) % 360 });
    // Un suiveur rangé en réserve y reste (il suit sans réapparaître).
    v.places[phase] = { x: v.x, y: v.y, angle: v.angle, ...(v.places[phase]?.reserve && { reserve: true }) };
    placerMeuble(f);
  }
  Object.assign(u, { x, y, angle });
  u.places[phase] = { x, y, angle };
  placerMeuble(g);
}
// Règle du coin repas (Yoann, 18/11) : toujours un vide d'au moins 7,5 cm entre l'avant de
// l'assise d'une banquette du coin repas et le bord du plateau de la table. Si la table est
// devant une banquette posée et trop près (ou par-dessus), elle recule, chaises comprises.
const VIDE_BANQUETTE_TABLE = 7.5;
function caleTableBanquette() {
  const table = meubles.find(g => g.userData.meuble.id === 'table');
  if (!table || table.userData.places[phase]?.reserve || !visible(table.userData.phase)) return false;
  const ut = table.userData, mt = ut.meuble, at = ut.angle * Math.PI / 180;
  const lt = mt.l || MODELES[mt.modele]?.l || 95;
  const pt = table.rallonge ? (table.rallonge.ouvert ? 340 : 200) : mt.p || MODELES[mt.modele]?.p || 200;
  const axe = a => [Math.cos(a), Math.sin(a)], prof = a => [Math.sin(a), -Math.cos(a)], pdt = (u, v) => u[0] * v[0] + u[1] * v[1];
  let bouge = false;
  for (const b of banquettesRepas()) {
    const ub = b.userData;
    if (ub.places[phase]?.reserve || !visible(ub.phase)) continue;
    const ab = ub.angle * Math.PI / 180, f = prof(ab), cote = axe(ab), mb = ub.meuble;
    const avant = [ub.x + f[0] * mb.p / 2, ub.y + f[1] * mb.p / 2];
    const centre = [ut.x - avant[0], ut.y - avant[1]];
    // Demi-largeur de la table vue dans l'axe de la banquette, et dans sa longueur.
    const demiF = lt / 2 * Math.abs(pdt(f, axe(at))) + pt / 2 * Math.abs(pdt(f, prof(at)));
    const demiC = lt / 2 * Math.abs(pdt(cote, axe(at))) + pt / 2 * Math.abs(pdt(cote, prof(at)));
    if (Math.abs(pdt(centre, cote)) > mb.l / 2 + demiC) continue; // pas en face de ce module
    const vide = pdt(centre, f) - demiF;
    if (vide < VIDE_BANQUETTE_TABLE && vide > -mb.p) {
      const d = VIDE_BANQUETTE_TABLE - vide;
      bougerMeuble(table, Math.round((ut.x + f[0] * d) * 10) / 10, Math.round((ut.y + f[1] * d) * 10) / 10, ut.angle);
      bouge = true;
    }
  }
  return bouge;
}
// Banquette du coin repas collée au mur par ses pieds arrière (2,5 cm derrière le dossier),
// contre la plinthe (1 cm) : si son dos est à moins de 40 cm d'un mur parallèle, elle s'y cale.
const PLINTHE = 1, PIEDS_DERRIERE = 2.5;
function caleBanquetteMur(b) {
  const ub = b.userData, mb = ub.meuble, a = ub.angle * Math.PI / 180, f = [Math.sin(a), -Math.cos(a)];
  const derriere = mb.piedsDerriere ?? PIEDS_DERRIERE; // pieds qui dépassent derrière le dossier
  const dos = [ub.x - f[0] * (mb.p / 2 + derriere), ub.y - f[1] * (mb.p / 2 + derriere)];
  let meilleur = null;
  for (const m of murs) {
    if (m.niveau || !visible(m.phase)) continue;
    const [ax, ay] = m.a, L = Math.hypot(m.b[0] - ax, m.b[1] - ay), u = [(m.b[0] - ax) / L, (m.b[1] - ay) / L], N = [-u[1], u[0]];
    const fn = f[0] * N[0] + f[1] * N[1];
    if (Math.abs(fn) < 0.95) continue; // pas parallèle
    const le = (dos[0] - ax) * u[0] + (dos[1] - ay) * u[1];
    if (le < -20 || le > L + 20) continue; // pas en face de ce mur
    const s = (dos[0] - ax) * N[0] + (dos[1] - ay) * N[1];
    if (Math.sign(s) !== Math.sign(fn)) continue; // le mur doit être derrière la banquette
    const ecart = Math.abs(s) - m.ep / 2 - PLINTHE;
    if (ecart > -15 && ecart < 40 && (!meilleur || Math.abs(ecart) < Math.abs(meilleur))) meilleur = ecart;
  }
  if (meilleur === null || Math.abs(meilleur) < 0.3) return false;
  bougerMeuble(b, Math.round((ub.x - f[0] * meilleur) * 10) / 10, Math.round((ub.y - f[1] * meilleur) * 10) / 10, ub.angle);
  return true;
}
function caleBanquettesMur() {
  let bouge = false;
  for (const b of banquettesRepas()) if (!b.userData.places[phase]?.reserve && visible(b.userData.phase) && !(b.userData.meuble.module === 1 && b.userData.meuble.suit)) bouge = caleBanquetteMur(b) || bouge;
  return bouge;
}
function sauverMeubles() {
  clearTimeout(minuterieSauvegarde);
  minuterieSauvegarde = setTimeout(async () => {
    const pos = { _version: VERSION_MOBILIER, _ajouts: ajouts, _portes: etatPortes, _rallonge: rallongeOuverte },
      arrondi = p => ({ x: Math.round(p.x), y: Math.round(p.y), angle: p.angle, ...(p.reserve && { reserve: true }) });
    for (const g of meubles) {
      pos[g.userData.meuble.id] = arrondi(g.userData.places.avant);
      pos[g.userData.meuble.id + '@apres'] = arrondi(g.userData.places.apres);
    }
    try {
      if (window.MAISON_FUSIONNER_MOBILIER) {
        // Appli partagée (18/11) : on n'envoie que ce qui a changé depuis le chargement ou le
        // dernier envoi, fusionné côté appli avec l'état du serveur. Un autre appareil ouvert
        // avec un état ancien n'efface plus les changements faits ailleurs.
        const base = mobilierEnvoye || positionsMeubles || {}, diff = {};
        for (const k of Object.keys(pos)) if (JSON.stringify(pos[k]) !== JSON.stringify(base[k])) diff[k] = pos[k];
        if (diff._portes) { // portes : seulement celles réglées ici
          const p = {};
          for (const [c, v] of Object.entries(pos._portes)) if (JSON.stringify(v) !== JSON.stringify(base._portes?.[c])) p[c] = v;
          diff._portes = p;
        }
        if (Object.keys(diff).length) await window.MAISON_FUSIONNER_MOBILIER(diff);
        mobilierEnvoye = JSON.parse(JSON.stringify(pos));
      } else if (window.MAISON_SAUVER_MOBILIER) await window.MAISON_SAUVER_MOBILIER(pos);
      else localStorage.setItem('maquette-mobilier', JSON.stringify(pos));
    } catch (err) { console.warn('Mobilier non enregistré', err); }
  }, 500);
}
var mobilierEnvoye = null;
barreMeuble.addEventListener('click', e => {
  const v = e.target.closest('button')?.dataset.tourner;
  if (!v || !meubleChoisi) return;
  if (v === 'ok') { choisirMeuble(null); return; }
  if (v === 'rallonge') { basculerRallonge(meubleChoisi); cadre.setFromObject(meubleChoisi); return; }
  if (v === 'autre') { // meuble suivant au même endroit (dessous ou dessus)
    if (pileMeubles.length > 1) choisirMeuble(pileMeubles[(pileMeubles.indexOf(meubleChoisi) + 1) % pileMeubles.length]);
    return;
  }
  const u = meubleChoisi.userData;
  if (v === 'ranger') {
    // Dans la réserve pour cette phase seulement ; il garde sa place dans l'autre.
    u.places[phase] = { ...u.places[phase], reserve: true };
    choisirMeuble(null);
    appliquerPhase();
    sauverMeubles();
    return;
  }
  if (v === 'origine') {
    // Remet le meuble et ceux qui le suivent à leur place d'origine pour cette phase.
    for (const g of [meubleChoisi, ...suiveurs(meubleChoisi)]) {
      Object.assign(g.userData, g.userData.defauts[phase]);
      g.userData.places[phase] = { ...g.userData.defauts[phase] };
      placerMeuble(g);
    }
  } else bougerMeuble(meubleChoisi, u.x, u.y, ((u.angle + Number(v)) % 360 + 360) % 360);
  caleTableBanquette();
  cadre.setFromObject(meubleChoisi);
  sauverMeubles();
});
document.getElementById('meubles')?.addEventListener('click', () => {
  modeMeubles = !modeMeubles;
  document.getElementById('meubles').setAttribute('aria-pressed', String(modeMeubles));
  if (!modeMeubles) choisirMeuble(null);
  majReserve();
});

// ---------- Réserve et objets ajoutés (mode Meubles) ----------
// Bouton « Réserve » : liste des meubles rangés dans la phase affichée (Reprendre les pose
// au centre de la vue) et formulaire pour ajouter un objet (achat prévu : canapé…).
const TYPES_AJOUT = {
  canape: { lib: 'Canapé', modele: 'canape', l: 220, p: 95, h: 85, couleur: '#8e9196' },
  fauteuil: { lib: 'Fauteuil', modele: 'canape', l: 85, p: 85, h: 85, couleur: '#8e9196' },
  table: { lib: 'Table', modele: 'bureau', l: 180, p: 90, h: 75, couleur: '#c99a63' },
  tableBasse: { lib: 'Table basse', modele: 'tableBasse', l: 110, p: 60, h: 42, couleur: '#c99a63' },
  chaise: { lib: 'Chaise', modele: 'chaise', l: 44, p: 46, h: 90, couleur: '#c99a63' },
  lit: { lib: 'Lit', modele: 'lit', l: 160, p: 200, h: 45, couleur: '#f3f1ea' },
  armoire: { lib: 'Armoire', modele: 'caisson', l: 100, p: 60, h: 200, couleur: '#f3f1ea', rangs: 'P2' },
  meubleBas: { lib: 'Meuble bas, buffet', modele: 'caisson', l: 120, p: 45, h: 80, couleur: '#f3f1ea', rangs: 'T2:20,P2' },
  etagere: { lib: 'Étagère', modele: 'caisson', l: 80, p: 35, h: 180, couleur: '#f3f1ea', rangs: 'O1:45,O1:45,O1:45,O1' },
  pouf: { lib: 'Pouf rond', modele: 'pouf', l: 50, p: 50, h: 42, couleur: '#8e9196' },
  tapis: { lib: 'Tapis', modele: 'tapis', l: 200, p: 140, h: 1, couleur: '#9a9a98', libre: true },
};
const styleBouton = 'font:600 13px system-ui;border:0;border-radius:999px;padding:6px 12px;cursor:pointer';
// Créés au premier appel : appliquerPhase (qui appelle majReserve) peut tourner avant cette ligne.
function uiReserve() {
  if (uiReserve.ui) return uiReserve.ui;
  const bouton = document.createElement('button');
  // En haut à droite, sous la barre d'outils : la barre du meuble choisi occupe le bas.
  bouton.style.cssText = `position:fixed;right:12px;top:var(--haut-reserve,110px);z-index:5;display:none;background:#1e2429;color:#fff;box-shadow:0 4px 14px rgb(0 0 0 / .3);${styleBouton}`;
  const panneau = document.createElement('div');
  panneau.style.cssText = 'position:fixed;right:12px;top:calc(var(--haut-reserve,110px) + 40px);z-index:6;display:none;width:min(320px,calc(100vw - 24px));max-height:60vh;overflow:auto;background:#1e2429;color:#fff;border-radius:14px;padding:10px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
  panneau.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
  document.body.append(bouton, panneau);
  bouton.onclick = () => {
    panneau.style.display = panneau.style.display === 'none' ? 'block' : 'none';
    dessinerReserve();
  };
  panneau.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const g = meubles.find(m => m.userData.meuble.id === b.dataset.id);
    if (b.dataset.action === 'reprendre' && g) reprendre(g);
    else if (b.dataset.action === 'supprimer' && g && confirm(`Supprimer « ${g.userData.meuble.nom} » pour de bon ?`)) supprimerAjout(g);
    else if (b.dataset.action === 'nouveau') { uiReserve.form = true; dessinerReserve(); }
    else if (b.dataset.action === 'annuler') { uiReserve.form = false; dessinerReserve(); }
    else if (b.dataset.action === 'creer') creerAjout(panneau);
  });
  panneau.addEventListener('change', e => {
    // Changer de type remet les cotes et la couleur habituelles de ce type.
    if (e.target.name !== 'type') return;
    const t = TYPES_AJOUT[e.target.value];
    for (const k of ['l', 'p', 'h', 'couleur']) panneau.querySelector(`[name=${k}]`).value = t[k];
  });
  return (uiReserve.ui = { bouton, panneau });
}
const rangés = () => meubles.filter(g => visible(g.userData.phase) && g.userData.places[phase]?.reserve);
// Sélecteur de banquettes du coin repas (après travaux) : les banquettes vont par paire
// (o.groupe = 'banquette-repas', o.variante = coloris, o.module = 0 ou 1). Choisir une paire
// la pose aux places de la paire affichée (ou à ses places par défaut) et range les autres.
// Toute nouvelle paire ainsi marquée apparaît dans la liste.
const banquettesRepas = () => meubles.filter(g => g.userData.meuble.groupe === 'banquette-repas');
// Les sélecteurs (banquette, éclairage, lampes) sont rangés derrière un seul bouton « 🎛 Choix »,
// replié par défaut, pour ne pas masquer la vue 3D (Yoann, 18/11). L'état ouvert/fermé est retenu.
function boiteChoix() {
  if (boiteChoix.ui) return boiteChoix.ui;
  const boite = document.createElement('div');
  boite.style.cssText = 'position:fixed;right:12px;top:calc(var(--haut-reserve,110px) + 40px);z-index:5;display:none;flex-direction:column;align-items:flex-end;gap:6px;max-width:calc(100vw - 24px)';
  const bouton = document.createElement('button');
  bouton.style.cssText = `background:#1e2429;color:#fff;box-shadow:0 4px 14px rgb(0 0 0 / .3);${styleBouton}`;
  const liste = document.createElement('div');
  liste.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;gap:6px';
  let ouvert = false;
  try { ouvert = localStorage.getItem('maquette-choix') === '1'; } catch {}
  const maj = () => {
    liste.style.display = ouvert ? 'flex' : 'none';
    bouton.textContent = ouvert ? '🎛 Choix ▴' : '🎛 Choix ▾';
    bouton.setAttribute('aria-expanded', String(ouvert));
  };
  bouton.onclick = () => { ouvert = !ouvert; try { localStorage.setItem('maquette-choix', ouvert ? '1' : '0'); } catch {} maj(); };
  maj();
  boite.append(bouton, liste);
  document.body.append(boite);
  return (boiteChoix.ui = { boite, liste });
}
function selecteurBanquettes() {
  if (selecteurBanquettes.el) return selecteurBanquettes.el;
  const el = document.createElement('select');
  el.setAttribute('aria-label', 'Banquette du coin repas');
  el.style.cssText = 'display:none;font:600 14px system-ui;color:#fff;background:#1e2429;border:1px solid rgb(255 255 255 / .2);border-radius:999px;padding:7px 12px;max-width:calc(100vw - 24px);box-shadow:0 4px 14px rgb(0 0 0 / .3)';
  boiteChoix().liste.append(el);
  el.addEventListener('change', () => choisirBanquette(el.value));
  return (selecteurBanquettes.el = el);
}
function choisirBanquette(variante) {
  const liste = banquettesRepas(), posees = liste.filter(g => !g.userData.places.apres?.reserve);
  // Places à reprendre : celles de la paire posée, module par module, sinon les places par défaut.
  let place = k => { const g = posees.find(x => (x.userData.meuble.module || 0) === k); return g && { ...g.userData.places.apres }; };
  // Deux modules posés l'un sur l'autre (ou un seul posé) : on repart des places par défaut.
  const p0 = place(0), p1 = place(1);
  if (!p0 || !p1 || Math.hypot(p0.x - p1.x, p0.y - p1.y) < 50) place = () => null;
  // Banquette d'un seul tenant (une seule pièce) : posée au centre de la place occupée.
  const centre = p0 && p1 && Math.hypot(p0.x - p1.x, p0.y - p1.y) >= 50 ? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, angle: p0.angle }
    : posees.length === 1 && liste.filter(g => g.userData.meuble.variante === posees[0].userData.meuble.variante).length === 1 ? { ...posees[0].userData.places.apres } : null;
  const seule = liste.filter(g => g.userData.meuble.variante === variante).length === 1;
  for (const g of liste) {
    const o = g.userData.meuble, k = o.module || 0;
    if (o.variante === variante) g.userData.places.apres = { ...((seule ? centre : place(k)) || g.userData.defauts.apres), reserve: false };
    else g.userData.places.apres = { ...g.userData.places.apres, reserve: true };
  }
  // D'une paire à une pièce unique et retour : on garde le même centre.
  if (!seule && !p1 && centre) {
    const m0 = liste.find(g => g.userData.meuble.variante === variante && !(g.userData.meuble.module || 0));
    const m1 = liste.find(g => g.userData.meuble.variante === variante && g.userData.meuble.module === 1);
    if (m0 && m1) {
      const d0 = m0.userData.defauts.apres, d1 = m1.userData.defauts.apres;
      m0.userData.places.apres = { x: centre.x + (d0.x - d1.x) / 2, y: centre.y + (d0.y - d1.y) / 2, angle: centre.angle, reserve: false };
    }
  }
  // Paire bien alignée : le module 2 se pose bout à bout dans l'axe du module 1, comme dans
  // leurs places par défaut (même écart, tourné avec le module 1).
  const m0 = liste.find(g => g.userData.meuble.variante === variante && !(g.userData.meuble.module || 0));
  const m1 = liste.find(g => g.userData.meuble.variante === variante && g.userData.meuble.module === 1);
  if (m0 && m1) {
    const d0 = m0.userData.defauts.apres, d1 = m1.userData.defauts.apres, p0 = m0.userData.places.apres;
    const da = ((p0.angle - d0.angle) * Math.PI) / 180, vx = d1.x - d0.x, vy = d1.y - d0.y;
    m1.userData.places.apres = { x: Math.round((p0.x + vx * Math.cos(da) - vy * Math.sin(da)) * 10) / 10,
      y: Math.round((p0.y + vx * Math.sin(da) + vy * Math.cos(da)) * 10) / 10, angle: p0.angle, reserve: false };
  }
  appliquerPhase();
  caleBanquettesMur();
  caleTableBanquette();
  sauverMeubles();
}
function majSelecteurBanquettes(actif) {
  const el = selecteurBanquettes(), liste = banquettesRepas();
  const variantes = [...new Set(liste.map(g => g.userData.meuble.variante))];
  el.style.display = actif && phase === 'apres' && variantes.length ? 'block' : 'none';
  if (el.style.display === 'none') { boiteChoix().boite.style.display = majAutresSelecteurs(actif) ? 'flex' : 'none'; return; }
  const posee = liste.find(g => !g.userData.places.apres?.reserve)?.userData.meuble.variante || '';
  const txt = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  el.innerHTML = `<option value="">🛋 Banquette : aucune</option>` + variantes.map(v => `<option value="${txt(v)}">🛋 Banquette : ${txt(v)}</option>`).join('');
  el.value = posee;
  const nb = majAutresSelecteurs(actif) + (el.style.display === 'none' ? 0 : 1);
  boiteChoix().boite.style.display = nb ? 'flex' : 'none';
}
// Autres sélecteurs du même genre (après travaux) : une variante à la fois, posée à sa place.
const SELECTEURS = [
  { groupe: 'eclairage-salon', titre: '💡 Éclairage salon' },
  { groupe: 'lampes-salon', titre: '🪔 Lampes d\'appoint' },
  { groupe: 'rangement-hall', titre: '🗄 Caissons du hall' },
];
function majAutresSelecteurs(actif) {
  let rang = 1;
  for (const s of SELECTEURS) {
    if (!s.el) {
      s.el = document.createElement('select');
      s.el.setAttribute('aria-label', s.titre);
      s.el.style.cssText = selecteurBanquettes().style.cssText;
      boiteChoix().liste.append(s.el);
      s.el.addEventListener('change', () => {
        for (const g of meubles.filter(x => x.userData.meuble.groupe === s.groupe)) {
          const pose = g.userData.meuble.variante === s.el.value;
          g.userData.places.apres = { ...(pose ? g.userData.defauts.apres : g.userData.places.apres), reserve: !pose };
        }
        appliquerPhase();
        sauverMeubles();
      });
    }
    const liste = meubles.filter(g => g.userData.meuble.groupe === s.groupe);
    const variantes = [...new Set(liste.map(g => g.userData.meuble.variante))];
    s.el.style.display = actif && phase === 'apres' && variantes.length ? 'block' : 'none';
    if (s.el.style.display === 'none') continue;
    rang++;
    const txt = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    s.el.innerHTML = `<option value="">${s.titre} : aucun</option>` + variantes.map(v => `<option value="${txt(v)}">${s.titre} : ${txt(v)}</option>`).join('');
    s.el.value = liste.find(g => !g.userData.places.apres?.reserve)?.userData.meuble.variante || '';
  }
  return rang - 1 + majSelecteurPlafond(actif);
}
// Sélecteur « 🎨 Plafond cuisine » (Yoann et Sophie, 19/11) : combinaisons de la pièce qui a
// plafondChoix (zones peintes + retombée de poutre en vert ou non). Choix partagé par le foyer
// (clé _plafond de la ligne mobilier), sinon gardé dans le navigateur.
function choixPlafond() {
  const p = pieces.find(q => q.plafondChoix && (!q.phase || q.phase === 'apres'));
  return p && { p, liste: p.plafondChoix };
}
function appliquerPlafond(nom) {
  const c = choixPlafond();
  if (!c) return;
  const v = c.liste.find(x => x.nom === nom) || c.liste[0];
  appliquerPlafond.nom = v.nom;
  for (const z of zonesPlafondChoix) z.mesh.material.visible = plafondEnCouleur && v.zones.includes(z.k); // (Claude, 29/12/2026) interrupteur coupé : le plafond blanc du dessous apparaît
  // (04/12) La poutre prend le vert choisi par Sophie, pas le vert d'origine.
  const vert = c.p.plafondPeint?.[0]?.couleur, actuel = vertCuisine();
  for (const k of couchesPeintes) {
    const couleur = k.couleur === vert ? actuel : k.couleur;
    if (k.mur === 'poutre-cuisine') k.mesh.material = materiauPeinture(v.poutre ? couleur : k.base);
    if (k.mur === 'poutre-cuisine-bord') k.mesh.material = materiauPeinture(v.poutre === true ? couleur : k.base);
    // (Claude, 16/12/2026) Pan de façade entre l'arche et la porte-fenêtre : vert sauf si le choix dit
    // « poteau: false » (courbe partie de la porte-fenêtre, l'arche et son mur restent sans vert).
    if (k.mur === 'poteau-est') k.mesh.material = materiauPeinture(v.poteau === false ? k.base : couleur);
  }
  majVertPlafond();
}
// (04/12, Sophie) Un seul vert pour la cuisine : les murs verts, la poutre et le plafond peint ont
// toujours la même teinte. Quand on repeint un de ces murs (écran ou casque), tous suivent, et le
// plafond aussi, quelle que soit la couleur choisie. Le vert d'origine (maison.js) sert à les reconnaître.
function faceVertes() {
  const p = pieces.find(q => q.plafondChoix && (!q.phase || q.phase === 'apres'));
  const vert = p?.plafondPeint?.[0]?.couleur;
  if (!vert) return [];
  return [...new Set(couchesVR.filter(c => c.userData.peinture.origine === vert && c.userData.peinture.cle.split('|')[1] === p.nom).map(c => c.userData.peinture.cle))];
}
function vertCuisine() {
  const p = pieces.find(q => q.plafondChoix && (!q.phase || q.phase === 'apres'));
  const cle = faceVertes().find(k => peinturesVR[k]);
  return (cle && peinturesVR[cle]) || p?.plafondPeint?.[0]?.couleur;
}
// Poutre et plafond remis au vert actuel, sans changer le choix « 🎨 Plafond cuisine ».
function rafraichirVertCuisine() {
  let nom = appliquerPlafond.nom || window.MAISON_MOBILIER?._plafond;
  try { nom ||= localStorage.getItem('maquette-plafond'); } catch {}
  appliquerPlafond(nom);
  invaliderSondes();
}
// (Claude, 29/12/2026) Part de clarté propre du plafond peint (0 = aucune), réglée à l'écran pour qu'il se confonde avec les murs :
// plus forte lampes allumées (les murs sont alors bien éclairés), faible lampes éteintes. Appelée aussi par le bouton Lumière.
function reglerClartePlafondPeint() {
  for (const zone of zonesPlafondChoix) zone.mesh.material.emissiveIntensity = lampesAllumees ? 0.35 : 0.1; // toutes les formes de plafond au choix
}
function majVertPlafond() {
  const hex = vertCuisine();
  if (!hex) return;
  for (const z of zonesPlafondChoix) {
    z.mesh.material.color.set(hex); // même teinte que les murs verts
    // (Claude, 29/12/2026) Remarque de Yoann : à teinte égale, le plafond peint paraissait kaki, car il reçoit moins de lumière que les murs.
    // On lui donne une part de clarté propre, dans sa couleur, comme aux plafonds blancs (matPlafond).
    z.mesh.material.emissive.set(hex); // sa couleur, sans blanchir
  }
  reglerClartePlafondPeint(); // force selon les lampes
}
function majSelecteurPlafond(actif) {
  const c = choixPlafond();
  if (!c) return 0;
  let el = majSelecteurPlafond.el;
  if (!el) {
    el = majSelecteurPlafond.el = document.createElement('select');
    el.setAttribute('aria-label', 'Plafond de la cuisine'); // (Claude, 16/12/2026) libellé affiché : « Plafond et mur cuisine » (Yoann), le choix règle aussi le pilier
    el.style.cssText = selecteurBanquettes().style.cssText;
    boiteChoix().liste.append(el);
    const txt = s => String(s).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);
    el.innerHTML = c.liste.map(v => `<option value="${txt(v.nom)}">🎨 Plafond et mur cuisine : ${txt(v.nom)}</option>`).join('');
    el.addEventListener('change', () => {
      appliquerPlafond(el.value);
      try { localStorage.setItem('maquette-plafond', el.value); } catch {}
      window.MAISON_FUSIONNER_MOBILIER?.({ _plafond: el.value }).catch(err => console.warn('Plafond non enregistré', err));
    });
  }
  el.style.display = actif && phase === 'apres' ? 'block' : 'none';
  if (!appliquerPlafond.nom) {
    let nom = window.MAISON_MOBILIER?._plafond;
    try { nom ||= localStorage.getItem('maquette-plafond'); } catch {}
    appliquerPlafond(nom);
  }
  el.value = appliquerPlafond.nom;
  return el.style.display === 'none' ? 0 : 1;
}
function majReserve() {
  // Bouton Réserve toujours visible en vue d'ensemble (plus besoin de passer par Déplacer, 18/11).
  const { bouton, panneau } = uiReserve(), actif = mode === 'ensemble';
  bouton.style.display = actif ? 'block' : 'none';
  // Juste sous la barre d'outils, quelle que soit sa hauteur (elle passe sur deux lignes au téléphone).
  const barre = document.querySelector('.barre');
  if (actif && barre) document.body.style.setProperty('--haut-reserve', `${Math.round(barre.getBoundingClientRect().bottom) + 8}px`);
  if (!actif) panneau.style.display = 'none';
  bouton.textContent = `📦 Réserve (${rangés().length})`;
  if (panneau.style.display !== 'none') dessinerReserve();
  majSelecteurBanquettes(actif);
}
const echapper = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function dessinerReserve() {
  const { panneau } = uiReserve();
  if (uiReserve.form) {
    const t = TYPES_AJOUT.canape, champ = 'width:100%;box-sizing:border-box;font:inherit;padding:6px;border-radius:8px;border:0;margin:2px 0 8px';
    panneau.innerHTML = `<b>Nouvel objet</b>
      <label style="display:block;margin-top:8px">Nom<input name="nom" placeholder="Canapé à acheter" style="${champ}"></label>
      <label style="display:block">Type<select name="type" style="${champ}">${Object.entries(TYPES_AJOUT).map(([k, v]) => `<option value="${k}">${v.lib}</option>`).join('')}</select></label>
      <div style="display:flex;gap:6px">${[['l', 'Largeur'], ['p', 'Profondeur'], ['h', 'Hauteur']].map(([k, lib]) =>
        `<label style="flex:1">${lib}<input name="${k}" type="number" min="1" value="${t[k]}" style="${champ}"></label>`).join('')}</div>
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px">
        <label>Couleur <input name="couleur" type="color" value="${t.couleur}"></label>
        <label><input name="etage" type="checkbox"> À l'étage</label></div>
      <label style="display:block">Magasin et référence<input name="magasin" placeholder="Pier Import Melbourne" style="${champ}"></label>
      <div style="display:flex;gap:6px"><label style="flex:1">Prix (€)<input name="prix" type="number" min="0" style="${champ}"></label>
        <label style="flex:2">Lien<input name="url" type="url" placeholder="https://…" style="${champ}"></label></div>
      <div style="display:flex;gap:6px;justify-content:flex-end">
        <button data-action="annuler" style="${styleBouton};background:#38424a;color:#fff">Annuler</button>
        <button data-action="creer" style="${styleBouton};background:#f5b800;color:#1e2429">Ajouter</button></div>
      <p style="margin:8px 0 0;color:#aab;font-size:12px">Cotes en cm. Il est posé au centre de la vue ; dans l'autre phase, il reste en réserve.</p>`;
    return;
  }
  const liste = rangés();
  panneau.innerHTML = `<b>Réserve (${phase === 'apres' ? 'après travaux' : 'avant travaux'})</b>` +
    (liste.length ? liste.map(g => {
      const o = g.userData.meuble;
      return `<div style="display:flex;align-items:center;gap:6px;margin-top:8px"><span style="flex:1">${nomEtReference(o)}</span>` +
        (o.ajout ? `<button data-action="supprimer" data-id="${o.id}" title="Supprimer" style="${styleBouton};background:#38424a;color:#fff">✕</button>` : '') +
        `<button data-action="reprendre" data-id="${o.id}" style="${styleBouton};background:#f5b800;color:#1e2429">Reprendre</button></div>`;
    }).join('') : '<p style="color:#aab;margin:8px 0">Rien en réserve. Choisir un meuble puis « 📦 Ranger ».</p>') +
    `<button data-action="nouveau" style="${styleBouton};margin-top:12px;width:100%;background:#38424a;color:#fff">＋ Nouvel objet</button>`;
}
// Pose le meuble au centre de la vue (au bon niveau) et le sélectionne pour le placer.
function poserAuCentre(g) {
  const etage = !!g.userData.meuble.niveau;
  if (etage !== voirEtage) {
    voirEtage = etage;
    document.getElementById('etage')?.setAttribute('aria-pressed', String(voirEtage));
  }
  g.userData.places[phase] = { x: Math.round(orbite.target.x * 100), y: Math.round(-orbite.target.z * 100), angle: g.userData.places[phase]?.angle || 0 };
  appliquerPhase();
  choisirMeuble(g);
  sauverMeubles();
}
function reprendre(g) {
  uiReserve().panneau.style.display = 'none';
  poserAuCentre(g);
}
function creerAjout(panneau) {
  const v = k => panneau.querySelector(`[name=${k}]`), type = TYPES_AJOUT[v('type').value];
  const cote = k => Math.max(1, Math.round(+v(k).value || type[k])), c = v('couleur').value;
  const o = {
    id: 'ajout-' + Date.now().toString(36), nom: v('nom').value.trim() || type.lib, modele: type.modele,
    l: cote('l'), p: cote('p'), h: cote('h'), couleur: c, mat: c, teinte: c, angle: 0,
    x: Math.round(orbite.target.x * 100), y: Math.round(-orbite.target.z * 100),
    ...(type.rangs && { rangs: type.rangs }), ...(type.libre && { libre: true }), ...(v('etage').checked && { niveau: 1 }),
  };
  // Référence de l'objet à l'essai (pour retrouver le lien et le prix).
  const ref = { magasin: v('magasin').value.trim(), prix: +v('prix').value || null, url: /^https?:\/\//.test(v('url').value.trim()) ? v('url').value.trim() : '' };
  if (ref.magasin || ref.prix || ref.url) o.ref = ref;
  ajouts.push(o);
  const g = construireMeuble({ ...o, type: 'meuble', ajout: true });
  uiReserve.form = false;
  panneau.style.display = 'none';
  poserAuCentre(g); // l'autre phase garde la réserve par défaut
}
function supprimerAjout(g) {
  const id = g.userData.meuble.id;
  ajouts.splice(ajouts.findIndex(o => o.id === id), 1);
  for (const liste of [meubles, elements]) liste.splice(liste.indexOf(g), 1);
  obstacles.splice(obstacles.indexOf(g.userData.obstacle), 1);
  scene.remove(g);
  if (meubleChoisi === g) choisirMeuble(null);
  sauverMeubles();
  majReserve();
}

// ---------- Électricité : prises et interrupteurs (bouton ⚡) ----------
// Toucher un mur (vue d'ensemble ou visite) pose le type choisi à sa hauteur habituelle.
// État : existant (blanc, avant et après), à créer (vert, après seulement), à retirer
// (rouge, avant seulement). Enregistré pour le foyer : window.MAISON_SAUVER_ELEC (ligne
// « electricite » dans l'appli), sinon le navigateur. Point : { id, type, etat, x, y, z, a, niv }
// (x, y en cm du plan ; z = hauteur du centre en cm ; a = direction du mur vers la pièce ;
// note facultative = consigne pour l'électricien, ex. « Plaque de cuisson 32 A »).
const TYPES_ELEC = {
  prise: { lib: 'Prise', z: 25, l: 8 }, prise2: { lib: 'Prise double', z: 25, l: 15 },
  inter: { lib: 'Interrupteur', z: 110, l: 8 }, vav: { lib: 'Va-et-vient', z: 110, l: 8 },
  commandee: { lib: 'Prise commandée (lampe)', z: 25, l: 8 }, // (Claude, 30/12/2026) prise qui s'allume avec un interrupteur ou un bouton poussoir
  poussoir: { lib: 'Bouton poussoir', z: 110, l: 8 }, // (Claude, 30/12/2026) commande de lumière du hall trouvée par Yoann
  rj45: { lib: 'Prise RJ45 / TV', z: 25, l: 8 },
  fibre: { lib: 'Arrivée fibre / ADSL', z: 25, l: 8 }, // (Claude, 30/12/2026) arrivée d'Internet, près du poêle
  telephone: { lib: 'Prise téléphone', z: 25, l: 8 }, // (Claude, 30/12/2026) ancienne prise trouvée sous le tableau aimanté du hall
  // Lumières : point lumineux au plafond (on touche le sol de la pièce), applique murale.
  lum: { lib: 'Point lumineux (plafond)', z: HAUTEUR - 2, l: 24, plafond: true }, applique: { lib: 'Applique', z: 180, l: 14 },
  // Audio (18/11) : prise haut-parleur murale près de chaque enceinte, et plastron 4 HP
  // (8 bornes) derrière le home cinéma, où arrivent tous les câbles.
  hp: { lib: 'Prise haut-parleur', z: 30, l: 8 }, hp4: { lib: 'Plastron 4 haut-parleurs (8 bornes)', z: 55, l: 26 },
};
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Code couleur du plan électrique (Yoann et Sophie, 18/11) : existant en noir sur le plan
// (blanc dans la maquette, comme les vraies plaques), à déplacer en vert, à ajouter en bleu,
// à supprimer en rouge.
const ETATS_ELEC = { existant: 'Existant', deplacer: 'À déplacer', nouveau: 'À ajouter', retirer: 'À supprimer' };
const COULEURS_ELEC = { existant: '#f6f4ef', deplacer: '#2ea043', nouveau: '#2f6fd0', retirer: '#d1242f' };
function elec() {
  if (elec.s) return elec.s;
  let d = window.MAISON_ELEC;
  if (!d) try { d = JSON.parse(localStorage.getItem('maquette-elec') || 'null'); } catch { d = null; }
  const s = elec.s = { points: Array.isArray(d?.points) ? d.points : [], actif: false, type: 'prise', etat: null, choisi: null, groupe: new THREE.Group(), meshes: new Map() };
  scene.add(s.groupe);
  for (const p of s.points) dessinerPoint(p);
  return s;
}
function dessinerPoint(p) {
  const s = elec.s, t = TYPES_ELEC[p.type] || TYPES_ELEC.prise, g = new THREE.Group();
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(M(t.l), M(8), M(1.2)), new THREE.MeshStandardMaterial({ color: COULEURS_ELEC[p.etat] || COULEURS_ELEC.existant, roughness: 0.5 }));
  g.add(plaque);
  const fonce = new THREE.MeshStandardMaterial({ color: '#3a3d42' });
  const trou = x => { const c = new THREE.Mesh(new THREE.CylinderGeometry(M(2.2), M(2.2), M(0.4), 16), fonce); c.rotation.x = Math.PI / 2; c.position.set(M(x), 0, M(0.6)); g.add(c); };
  if (p.type === 'prise' || p.type === 'commandee') trou(0); // même plaque qu'une prise simple
  else if (p.type === 'prise2') { trou(-3.6); trou(3.6); }
  else if (p.type === 'rj45') { const c = new THREE.Mesh(new THREE.BoxGeometry(M(3), M(2.5), M(0.4)), fonce); c.position.z = M(0.6); g.add(c); }
  else if (p.type === 'hp' || p.type === 'hp4') {
    // Bornes rouge et noire : 1 paire (prise HP) ou 4 paires (plastron 8 bornes).
    const paires = p.type === 'hp4' ? 4 : 1, pas = t.l / paires;
    for (let k = 0; k < paires; k++) for (const [dy, c] of [[1.6, '#c8372d'], [-1.6, '#1d1d1f']]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(M(0.9), M(0.9), M(1.2), 12), new THREE.MeshStandardMaterial({ color: c }));
      b.rotation.x = Math.PI / 2; b.position.set(M(-t.l / 2 + pas * (k + 0.5)), M(dy), M(0.8)); g.add(b);
    }
  }
  else if (p.type === 'lum' || p.type === 'applique') {
    // Lumière : disque lumineux (au plafond, à plat ; applique contre le mur).
    g.remove(plaque);
    const disque = new THREE.Mesh(new THREE.CylinderGeometry(M(t.l / 2), M(t.l / 2), M(3), 24),
      new THREE.MeshStandardMaterial({ color: COULEURS_ELEC[p.etat] || COULEURS_ELEC.existant, emissive: '#fff2c4', emissiveIntensity: 0.6 }));
    if (p.type === 'applique') disque.rotation.x = Math.PI / 2;
    g.add(disque);
  } else {
    const b = new THREE.Mesh(new THREE.BoxGeometry(M(5), M(5.5), M(0.6)), new THREE.MeshStandardMaterial({ color: '#d9d6cf' }));
    b.position.z = M(0.8); g.add(b);
    if (p.type === 'vav') { const f = new THREE.Mesh(new THREE.BoxGeometry(M(3), M(0.5), M(0.3)), fonce); f.position.z = M(1.2); g.add(f); }
  }
  g.position.set(M(p.x), (p.niv ? BASE_ETAGE : 0) + M(p.z), -M(p.y));
  g.rotation.y = p.a;
  g.userData.point = p;
  s.groupe.add(g);
  s.meshes.set(p.id, g);
}
// Point posé sur un mur qui n'existe qu'avant travaux (ancienne façade démolie) : on ne le
// montre pas « dans le vide » après travaux (Yoann, 19/11, vu au casque dans l'extension).
const avantSeul = new WeakMap();
function surMurAvantSeulement(p) {
  if (p.niv) return false;
  const proches = murs.filter(m => {
    const [ax, ay] = m.a, [bx, by] = m.b, L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const k = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / L2));
    return Math.hypot(p.x - ax - k * (bx - ax), p.y - ay - k * (by - ay)) <= (m.ep || 10) / 2 + 3;
  });
  return proches.length > 0 && proches.every(m => m.phase === 'avant');
}
function majElec() {
  const s = elec();
  for (const g of s.groupe.children) {
    const p = g.userData.point;
    // (cache à part : ne pas l'enregistrer dans les points du foyer)
    if (!avantSeul.has(p)) avantSeul.set(p, surMurAvantSeulement(p));
    const phaseOk = (p.etat === 'existant' || p.etat === 'deplacer') ? !(phase === 'apres' && avantSeul.get(p))
      : (p.etat === 'nouveau' ? phase === 'apres' : phase === 'avant');
    g.visible = phaseOk && niveauMontre(p.niv ? 1 : 0);
    const choisi = s.choisi === p;
    g.scale.setScalar(choisi ? 1.6 : 1);
    g.children[0].material.emissive?.set(choisi ? '#7a5c00' : '#000');
  }
  majElec.cablage?.(s.actif); // câblage automatique des haut-parleurs (lot 3, défini plus bas)
  majPanneauElec();
}
function sauverElec() {
  clearTimeout(sauverElec.t);
  sauverElec.t = setTimeout(async () => {
    const d = { points: elec().points };
    try {
      if (window.MAISON_SAUVER_ELEC) await window.MAISON_SAUVER_ELEC(d);
      else localStorage.setItem('maquette-elec', JSON.stringify(d));
    } catch (err) { console.warn('Électricité non enregistrée', err); }
  }, 400);
}
const pieceDuPoint = p => {
  const nx = Math.sin(p.a), ny = -Math.cos(p.a); // direction vers la pièce, en coordonnées du plan
  const x = p.x + nx * 15, y = p.y + ny * 15;
  return (p.niv ? piecesEtage : pieces).find(q => (!q.phase || q.phase === phase) && dans(q.poly, x, y))?.nom || 'Hors pièce';
};
function panneauElec() {
  if (panneauElec.el) return panneauElec.el;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;right:12px;top:var(--haut-reserve,110px);z-index:6;display:none;width:min(330px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#1e2429;color:#fff;border-radius:14px;padding:10px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
  el.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
  document.body.append(el);
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const s = elec();
    if (b.dataset.type) s.type = b.dataset.type;
    if (b.dataset.etat) {
      if (s.choisi) { s.choisi.etat = b.dataset.etat; recreerPoint(s.choisi); sauverElec(); }
      else s.etat = b.dataset.etat;
    }
    if (b.dataset.act === 'supprimer' && s.choisi) {
      s.points.splice(s.points.indexOf(s.choisi), 1);
      s.groupe.remove(s.meshes.get(s.choisi.id));
      s.meshes.delete(s.choisi.id);
      s.choisi = null;
      sauverElec();
    }
    if (b.dataset.act === 'lacher') s.choisi = null;
    if (b.dataset.act === 'recap') panneauElec.recap = !panneauElec.recap;
    if (b.dataset.act === 'proposer') proposerPrisesSalon();
    if (b.dataset.act === 'fils') panneauElec.fils = !panneauElec.fils;
    if (b.dataset.act === 'plan') planElectriqueImprimable();
    majElec();
  });
  return (panneauElec.el = el);
}
// (05/12, Yoann : plan électrique du week-end) Prises du salon de l'extension posées d'après les
// meubles « après » à leur place actuelle : derrière le meuble télé (Marantz, lecteur DVD, box TV,
// réseau), derrière l'écran (télé, antenne), au caisson de basses, et une prise dans chaque coin.
// Chaque point est « à ajouter » (bleu) avec sa consigne ; on efface ou déplace ensuite à la main.
// Un point déjà présent au même endroit (même type, à moins de 10 cm) n'est pas reposé.
// NF C 15-100 (édition 2024) : on compte les socles (une prise double = 2), au moins 1 par 4 m² ;
// un socle 16 A près de chaque prise RJ45 ; 2 RJ45 côte à côte près du séjour ; prise TV au séjour.
function proposerPrisesSalon() {
  const s = elec(), extension = pieces.find(p => /extension/i.test(p.nom));
  if (!extension) return;
  const poly = extension.poly;
  // Point sur le mur de l'extension le plus proche de (x, y), décalé de « le long » cm le long du mur.
  const surMur = (x, y, le_long, z, type, note) => {
    let meilleur = null;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const dx = bx - ax, dy = by - ay, longueur = Math.hypot(dx, dy) || 1;
      const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (longueur * longueur)));
      const px = ax + k * dx, py = ay + k * dy, d = Math.hypot(x - px, y - py);
      if (!meilleur || d < meilleur.d) meilleur = { d, px, py, tx: dx / longueur, ty: dy / longueur };
    }
    let { px, py, tx, ty } = meilleur;
    px += tx * le_long; py += ty * le_long;
    // Normale vers l'intérieur de la pièce (celle des deux qui tombe dans le polygone).
    let nx = -ty, ny = tx;
    if (!dans(poly, px + nx * 5, py + ny * 5)) { nx = -nx; ny = -ny; }
    return { id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, etat: 'nouveau',
      x: Math.round((px + nx * 0.6) * 10) / 10, y: Math.round((py + ny * 0.6) * 10) / 10, z, a: Math.round(Math.atan2(nx, -ny) * 1000) / 1000, niv: 0,
      note: `${note} (proposé le 05/12)` };
  };
  const place = id => { const g = meubles.find(m => m.userData.meuble.id === id); const p = g?.userData.places.apres; return p && !p.reserve ? p : null; };
  const proposes = [];
  let deplaces = 0;
  const tv = place('meuble-tv');
  if (tv) {
    // (05/12, Yoann) Tout ce qui se branche au meuble télé est regroupé au milieu, derrière lui.
    proposes.push(surMur(tv.x, tv.y, -12, 25, 'prise2', 'Marantz + lecteur DVD'));
    proposes.push(surMur(tv.x, tv.y, 12, 25, 'prise2', 'Box TV + réserve (console, enceinte…)'));
    proposes.push(surMur(tv.x, tv.y, 0, 25, 'rj45', '2 prises RJ45 côte à côte (NF C 15-100) : box TV et Marantz'));
    // Plastron des haut-parleurs (audio) déjà posé près du meuble : recentré derrière lui.
    const centre = surMur(tv.x, tv.y, 0, 0, 'hp4', '');
    for (const q of s.points) {
      if (q.type !== 'hp4' || q.niv || Math.hypot(q.x - centre.x, q.y - centre.y) > 120) continue;
      if (Math.hypot(q.x - centre.x, q.y - centre.y) < 2) continue;
      Object.assign(q, { x: centre.x, y: centre.y, a: centre.a });
      recreerPoint(q); deplaces++;
    }
    proposes.push(surMur(tv.x, tv.y, -12, 75, 'prise2', 'Télé, cachée derrière l\'écran'));
    proposes.push(surMur(tv.x, tv.y, 12, 75, 'rj45', 'Prise TV (antenne) + RJ45, derrière l\'écran'));
  }
  const caisson = place('caisson-basses');
  if (caisson) proposes.push(surMur(caisson.x, caisson.y, 0, 25, 'prise', 'Caisson de basses Focal'));
  // (05/12) Chargeur des téléphones (iPhone de Sophie, Android de Yoann) posés sur l'accoudoir :
  // prise avec USB-A + USB-C sur le mur est, derrière le canapé.
  const telephone = place('iphone');
  if (telephone) proposes.push(surMur(Math.max(...poly.map(q => q[0])), telephone.y, 0, 25, 'prise', 'Prise + chargeur USB (USB-A + USB-C), près du canapé'));
  // Une prise dans chaque coin : sur le mur le plus long du coin, à 30 cm de l'angle.
  const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]);
  // Coins de la pièce : sur les murs extrêmes ouest et est, en bas et en haut de chacun.
  for (const cx of [Math.min(...xs), Math.max(...xs)]) {
    const ysMur = poly.filter(q => q[0] === cx).map(q => q[1]);
    for (const cy of [Math.min(...ysMur) + 30, Math.max(...ysMur) - 30]) proposes.push(surMur(cx, cy, 0, 25, 'prise', 'Prise de coin (lampe, aspirateur…)'));
  }
  let ajoutes = 0;
  for (const p of proposes) {
    if (s.points.some(q => q.type === p.type && !q.niv && Math.hypot(q.x - p.x, q.y - p.y) < 10 && Math.abs(q.z - p.z) < 20)) continue;
    s.points.push(p); dessinerPoint(p); ajoutes++;
  }
  panneauElec.message = (ajoutes ? `${ajoutes} point(s) ajouté(s) en bleu. Touche un point pour l'effacer ou le changer.` : 'Tout est déjà posé.') +
    (deplaces ? ' Plastron des haut-parleurs recentré derrière le meuble télé.' : '');
  if (ajoutes || deplaces) sauverElec();
}
// (05/12, Yoann) Plan électrique à imprimer ou à enregistrer en PDF (⚡ → 🖨 Plan à imprimer).
// Vue de dessus après travaux : murs, ouvertures, pièces, meubles en gris clair, chaque point
// numéroté à la couleur de son état (existant noir, à déplacer vert, à ajouter bleu, à supprimer
// rouge) ; un zoom sur l'extension ; puis le tableau pour l'électricien. La page est fabriquée
// dans le navigateur à partir des données chiffrées : rien n'est publié en clair.
const CODES_ELEC = { prise: 'P', prise2: 'P2', inter: 'I', vav: 'VV', poussoir: 'BP', commandee: 'PC', rj45: 'RJ', telephone: 'T', fibre: 'FO', lum: 'L', applique: 'A', hp: 'HP', hp4: 'HP4' };
const COULEURS_PLAN = { ...COULEURS_ELEC, existant: '#222222' };
// (Claude, 30/12/2026) Prises un peu spéciales en orange (demande de Yoann) : commandée par un interrupteur,
// ou téléphone. Le cercle autour de la pastille garde la couleur de l'état (noir, vert, bleu, rouge).
const COULEUR_SPECIALE = '#e07b00'; // orange, absent des couleurs d'état
const estSpeciale = point => ['commandee', 'telephone', 'fibre'].includes(point.type); // vrai pour une prise spéciale
// (Claude, 30/12/2026) Idée de Yoann : une lumière porte une lettre (A, B…), un interrupteur dit
// quelle lettre il allume. Dans le point : lettre = 'A' (lumière), allume = 'A' (interrupteur).
const estLumiere = point => point.type === 'lum' || point.type === 'applique'; // vrai pour un point lumineux ou une applique
// (Claude, 30/12/2026) Un interrupteur double qui part à deux endroits a un repère par bouton (39.1, 39.2),
// et le point déplacé dit d'où il vient (vientDe = '39.1') : demande de Yoann, pour s'y retrouver.
const repereElec = point => point.repere || point.lettre || point.numero; // ce qu'on écrit dans la pastille : repère du bouton, lettre d'une lumière, sinon numéro
const texteProvenance = point => (point.vientDe ? ` (ex-${point.vientDe})` : ''); // « (ex-39.1) » après un point déplacé, rien pour les autres
const texteAllume = point => (point.allume ? ` → ${point.allume}` : ''); // « → A » après un interrupteur, rien pour les autres
// Première lettre libre parmi les points donnés (au-delà de Z, « ? » : il faudra alors deux lettres).
function lettreLibre(points) {
  const prises = new Set(points.map(point => point.lettre)); // lettres déjà données
  return [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(lettre => !prises.has(lettre)) || '?'; // la première qui n'y est pas
}
// Pièce d'un point après travaux (15 cm devant le mur, côté pièce).
function pieceApres(p) {
  const x = p.x + Math.sin(p.a) * 15, y = p.y - Math.cos(p.a) * 15;
  return (p.niv ? piecesEtage : pieces).find(q => q.phase !== 'avant' && dans(q.poly, x, y))?.nom || 'Hors pièce';
}
// Dessin SVG d'un niveau (0 ou 1) ; cadre = [x0, y0, x1, y1] en cm pour un zoom, sinon tout le niveau.
// fond (08/12) : dessin SVG ajouté sur les sols, sous les meubles et les murs (calepinage).
function dessinPlanElec(niv, points, cadre, fond = '') {
  const lesMurs = (niv ? etage?.murs || [] : murs.filter(m => !m.niveau)).filter(m => m.phase !== 'avant');
  const lesPieces = (niv ? piecesEtage : pieces).filter(q => q.phase !== 'avant');
  let [x0, y0, x1, y1] = cadre || [
    Math.min(...lesMurs.flatMap(m => [m.a[0], m.b[0]])), Math.min(...lesMurs.flatMap(m => [m.a[1], m.b[1]])),
    Math.max(...lesMurs.flatMap(m => [m.a[0], m.b[0]])), Math.max(...lesMurs.flatMap(m => [m.a[1], m.b[1]]))];
  // Tailles de texte proportionnelles au cadre (un peu plus grosses sur un zoom).
  const echelle = Math.max(x1 - x0, y1 - y0) / (cadre ? 600 : 1000);
  x0 -= 60 * echelle + 20; y0 -= 60 * echelle + 20; x1 += 60 * echelle + 20; y1 += 60 * echelle + 20;
  const t = v => (v * echelle).toFixed(1);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${-y1} ${x1 - x0} ${y1 - y0}">`;
  svg += `<defs><clipPath id="cadre-${niv}-${cadre ? 1 : 0}"><rect x="${x0}" y="${-y1}" width="${x1 - x0}" height="${y1 - y0}"/></clipPath></defs><g clip-path="url(#cadre-${niv}-${cadre ? 1 : 0})">`;
  // Sols des pièces et leur nom (le plan a le nord en haut : y du plan → -y en SVG).
  for (const q of lesPieces) svg += `<polygon points="${q.poly.map(([x, y]) => `${x},${-y}`).join(' ')}" fill="#fafafa" stroke="none"/>`;
  svg += fond;
  // Meubles à leur place après travaux : rectangles gris clair, nom pour les grands.
  for (const g of meubles) {
    const u = g.userData, o = u.meuble, pl = u.places?.apres;
    if (!pl || pl.reserve || u.phase === 'avant' || !!o.niveau !== !!niv || o.z || !o.l || !o.p) continue;
    svg += `<g transform="translate(${pl.x},${-pl.y}) rotate(${-(pl.angle || 0)})"><rect x="${-o.l / 2}" y="${-o.p / 2}" width="${o.l}" height="${o.p}" fill="#ececec" stroke="#b5b5b5" stroke-width="${t(1.2)}"/>` +
      (o.l >= 60 && o.nom ? `<text x="0" y="${t(4)}" font-size="${t(11)}" text-anchor="middle" fill="#8a8a8a">${esc(String(o.nom).replace(/_/g, ' '))}</text>` : '') + '</g>';
  }
  // Murs : bandes pleines, ouvertures découpées en blanc (trait fin pour les fenêtres et baies).
  for (const m of lesMurs) {
    const [ax, ay] = m.a, [bx, by] = m.b, L = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / L, dy = (by - ay) / L, e = (m.ep || 10) / 2;
    const coin = (k, s) => `${ax + dx * k - dy * e * s},${-(ay + dy * k + dx * e * s)}`;
    svg += `<polygon points="${coin(0, 1)} ${coin(L, 1)} ${coin(L, -1)} ${coin(0, -1)}" fill="#4a4a4a"/>`;
    for (const ov of m.ouvertures || []) {
      if (ov.phase === 'avant') continue;
      const debut = ov.pos, fin = ov.pos + ov.largeur, e2 = e + 1;
      const c = (k, s) => `${ax + dx * k - dy * e2 * s},${-(ay + dy * k + dx * e2 * s)}`;
      svg += `<polygon points="${c(debut, 1)} ${c(fin, 1)} ${c(fin, -1)} ${c(debut, -1)}" fill="#ffffff"/>`;
      if (ov.type === 'fenetre' || ov.type === 'baie') svg += `<line x1="${ax + dx * debut}" y1="${-(ay + dy * debut)}" x2="${ax + dx * fin}" y2="${-(ay + dy * fin)}" stroke="#4a4a4a" stroke-width="${t(1.5)}"/>`;
    }
  }
  for (const q of lesPieces) {
    const cx = q.poly.reduce((s, v) => s + v[0], 0) / q.poly.length, cy = q.poly.reduce((s, v) => s + v[1], 0) / q.poly.length;
    if (cx < x0 || cx > x1 || cy < y0 || cy > y1) continue;
    svg += `<text x="${cx}" y="${-cy}" font-size="${t(17)}" font-weight="600" text-anchor="middle" fill="#9a9a9a">${esc(q.nom)}</text>`;
  }
  // Points : petit point sur le mur, pastille numérotée décalée vers la pièce. Les pastilles de
  // points voisins s'écartent les unes des autres pour rester lisibles.
  // (Claude, 30/12/2026) Une pastille recule tant qu'elle, ou son texte, en touche une autre ; les traits
  // sont dessinés avant toutes les pastilles, pour ne plus barrer les numéros.
  const occupes = []; // rectangles déjà pris par une pastille et son texte
  let traits = '', pastilles = ''; // les deux couches du dessin
  for (const point of points) {
    const versX = Math.sin(point.a), versY = -Math.cos(point.a); // direction du mur vers la pièce
    const rayon = 9 * echelle + 2; // rayon de la pastille
    const repere = String(repereElec(point)); // numéro, repère ou lettre écrit dedans
    const libelle = `${CODES_ELEC[point.type] || ''}${texteAllume(point)}${texteProvenance(point)}`; // texte à droite de la pastille
    const polygone = lesPieces.find(piece => dans(piece.poly, point.x + versX * 15, point.y + versY * 15))?.poly; // la pièce où se trouve le point
    let zone = null, pastilleX = 0, pastilleY = 0, meilleurCout = Infinity; // place prise, centre de la pastille, éloignement le plus petit trouvé
    for (let pas = 0; pas < 40; pas++) { // on essaie de plus en plus loin du mur…
      for (let cote = -7; cote <= 7; cote++) { // … et de chaque côté du point
        const recul = rayon * (2.2 + pas * 0.5), decalage = rayon * cote; // distance au mur et glissement le long du mur
        const essaiX = point.x + versX * recul - versY * decalage, essaiY = point.y + versY * recul + versX * decalage; // centre essayé
        const horsPiece = polygone && !dans(polygone, essaiX, essaiY) ? rayon * 12 : 0; // forte pénalité si la pastille sort de sa pièce
        const cout = recul + Math.abs(decalage) * 1.2 + horsPiece; // plus c'est loin du point, plus c'est cher
        if (cout >= meilleurCout) continue; // déjà trouvé plus près
        const place = { gauche: essaiX - rayon * 1.1, droite: essaiX + rayon * (1.4 + libelle.length * 0.5), bas: essaiY - rayon * 1.1, haut: essaiY + rayon * 1.1 }; // place que prendrait la pastille
        if (occupes.some(autre => place.gauche < autre.droite && place.droite > autre.gauche && place.bas < autre.haut && place.haut > autre.bas)) continue; // elle en recouvre une autre
        meilleurCout = cout; zone = place; pastilleX = essaiX; pastilleY = essaiY; // meilleure place jusqu'ici
      }
    }
    if (!zone) { // aucune place libre (jamais vu) : on la met devant son mur, sans s'arrêter
      pastilleX = point.x + versX * rayon * 2.2; pastilleY = point.y + versY * rayon * 2.2; // place normale
      zone = { gauche: pastilleX, droite: pastilleX, bas: pastilleY, haut: pastilleY }; // zone vide
    }
    occupes.push(zone); // cette place est prise
    const couleur = COULEURS_PLAN[point.etat] || COULEURS_PLAN.existant; // couleur de l'état (noir, vert, bleu, rouge)
    traits += `<line x1="${point.x}" y1="${-point.y}" x2="${pastilleX}" y2="${-pastilleY}" stroke="${couleur}" stroke-width="${t(1.2)}"/>` + // trait du mur à la pastille
      `<circle cx="${point.x}" cy="${-point.y}" r="${t(2.5)}" fill="${couleur}"/>`; // petit point sur le mur
    pastilles += `<circle cx="${pastilleX}" cy="${-pastilleY}" r="${rayon}" fill="${estSpeciale(point) ? COULEUR_SPECIALE : couleur}" stroke="${estSpeciale(point) ? couleur : '#fff'}" stroke-width="${t(estSpeciale(point) ? 2.5 : 1.5)}"/>` + // pastille : orange cerclée de la couleur d'état si la prise est spéciale
      `<text x="${pastilleX}" y="${-pastilleY + rayon * 0.38}" font-size="${(rayon * (repere.length > 2 ? 0.78 : 1.05)).toFixed(1)}" font-weight="700" text-anchor="middle" fill="#fff">${esc(repere)}</text>` + // numéro dedans
      `<text x="${pastilleX + rayon * 1.2}" y="${-pastilleY + rayon * 0.35}" font-size="${(rayon * 0.85).toFixed(1)}" font-weight="600" fill="${couleur}" stroke="#fff" stroke-width="${t(3)}" paint-order="stroke">${esc(libelle)}</text>`; // type à côté, liseré blanc pour rester lisible
  }
  svg += traits + pastilles; // les traits dessous, les pastilles dessus
  return svg + '</g></svg>';
}
// (08/12) Circuits proposés pour le tableau électrique (idée « regrouper les prises par
// disjoncteur »). Règles NF C 15-100 retenues, à faire valider par l'électricien :
// - un circuit à lui seul pour chaque gros appareil reconnu à sa consigne (plaque 32 A en 6 mm²,
//   four, lave-vaisselle, lave-linge, sèche-linge, congélateur, chauffe-eau : 20 A en 2,5 mm²) ;
// - prises de la cuisine : circuit à part, 6 socles au plus (20 A, 2,5 mm²) ;
// - autres prises : 12 socles au plus par circuit (20 A, 2,5 mm²), une prise double compte 2 ;
// - éclairage : 8 points au plus par circuit (16 A, 1,5 mm²) ; les interrupteurs suivent leur lumière ;
// - RJ45, TV et haut-parleurs : courants faibles, sans disjoncteur.
// On remplit les circuits pièce par pièce pour qu'une pièce reste sur le même circuit si possible.
const CIRCUITS_SPECIALISES = [
  [/plaque|cuisson|induction/i, 'Plaque de cuisson', '32 A', '6 mm²'],
  [/\bfour\b/i, 'Four', '20 A', '2,5 mm²'],
  [/lave-vaisselle/i, 'Lave-vaisselle', '20 A', '2,5 mm²'],
  [/lave-linge/i, 'Lave-linge', '20 A', '2,5 mm²'],
  [/s[eè]che-linge/i, 'Sèche-linge', '20 A', '2,5 mm²'],
  [/cong[eé]lateur/i, 'Congélateur', '20 A', '2,5 mm²'],
  [/frigo|r[ée]frig[ée]rateur/i, 'Réfrigérateur', '16 A', '2,5 mm²'], // (Claude, 30/12/2026) ligne pour lui seul, demandée par Ixina
  [/chauffe-eau|ballon/i, 'Chauffe-eau', '20 A', '2,5 mm²'],
];
function proposerCircuits(points) {
  const actifs = points.filter(p => p.etat !== 'retirer');
  const circuits = [], faibles = [];
  // Remplit des circuits du même genre, pièce par pièce, sans dépasser « maximum » unités.
  const remplir = (liste, genre, maximum, poids, protection, cable) => {
    const parPiece = new Map();
    for (const p of liste) (parPiece.get(p.piece) || parPiece.set(p.piece, []).get(p.piece)).push(p);
    let courant = null;
    for (const [, lesPoints] of [...parPiece].sort((a, b) => a[0].localeCompare(b[0], 'fr'))) {
      const total = lesPoints.reduce((s, p) => s + poids(p), 0);
      // La pièce entière tient dans le circuit en cours : on l'y met, sinon on en ouvre un neuf.
      if (!courant || courant.charge + total > maximum) courant = null;
      for (const p of lesPoints) {
        if (!courant || courant.charge + poids(p) > maximum) circuits.push(courant = { genre, protection, cable, maximum, charge: 0, points: [] });
        courant.points.push(p); courant.charge += poids(p);
      }
    }
  };
  const prises = [], prisesCuisine = [], lumieres = [], commandes = [];
  for (const p of actifs) {
    // (Claude, 30/12/2026) L'appareil retenu est le premier cité dans la consigne : « Four 20 A : … même
    // endroit que la plaque » était classé en plaque 32 A, car la plaque est en tête de la liste.
    const special = CIRCUITS_SPECIALISES
      .map(appareil => ({ appareil, position: (p.note || '').search(appareil[0]) })) // place du mot dans la consigne (-1 = absent), comme Position() en WLangage
      .filter(trouve => trouve.position >= 0) // on garde seulement les appareils cités
      .sort((premier, second) => premier.position - second.position)[0]?.appareil; // le premier cité l'emporte
    if (special && (p.type === 'prise' || p.type === 'prise2')) {
      circuits.push({ genre: special[1], protection: special[2], cable: special[3], maximum: 1, charge: 1, points: [p] });
    } else if (p.type === 'prise' || p.type === 'prise2') {
      // La cuisine est ouverte sur une autre pièce : on la reconnaît aussi à la consigne du point.
      const cuisine = /cuisine/i.test(p.piece) || /cuisine|plan de travail|[îi]lot|frigo|r[ée]frig[ée]rateur|hotte|micro-ondes/i.test(p.note || '');
      (cuisine ? prisesCuisine : prises).push(p);
    }
    else if (p.type === 'lum' || p.type === 'applique' || p.type === 'commandee') lumieres.push(p); // une prise commandée se branche avec l'éclairage
    else if (p.type === 'inter' || p.type === 'vav' || p.type === 'poussoir') commandes.push(p); // tout ce qui allume une lumière
    else faibles.push(p);
  }
  const socles = p => (p.type === 'prise2' ? 2 : 1);
  remplir(prisesCuisine, 'Prises de la cuisine', 6, socles, '20 A', '2,5 mm²');
  remplir(prises, 'Prises', 12, socles, '20 A', '2,5 mm²');
  remplir(lumieres, 'Éclairage', 8, () => 1, '16 A', '1,5 mm²');
  // Interrupteurs : sur le circuit d'éclairage de leur pièce (le premier trouvé) ; sinon signalés,
  // car leur lumière n'est pas encore posée dans la maquette.
  const sansLumiere = [];
  for (const p of commandes) {
    // (Claude, 30/12/2026) D'abord la lumière dont il porte la lettre ; à défaut, une lumière de sa pièce.
    const circuit = circuits.find(c => c.genre === 'Éclairage' && p.allume && c.points.some(q => q.lettre && p.allume.split(' + ').includes(q.lettre))) // « B + 20 » : une lumière et une prise commandées ensemble
      || circuits.find(c => c.genre === 'Éclairage' && !p.allume && c.points.some(q => q.piece === p.piece));
    if (circuit) circuit.points.push(p); else sansLumiere.push(p);
  }
  circuits.forEach((c, k) => { c.numero = k + 1; for (const p of c.points) p.circuit = `C${c.numero}`; });
  return { circuits, faibles, sansLumiere };
}
// (08/12) Style des pages à imprimer (plan électrique, calepinage), posé une seule fois.
function stylePageImprimable() {
  if (!document.getElementById('style-plan-elec')) {
    const style = document.createElement('style');
    style.id = 'style-plan-elec';
    style.textContent = `#plan-elec{position:fixed;inset:0;z-index:50;overflow:auto;background:#fff;color:#111;font:13px system-ui}
#plan-elec .page{max-width:1100px;margin:0 auto;padding:14px}
#plan-elec h1{font-size:20px;margin:0 0 2px}#plan-elec h2{font-size:16px;margin:0 0 6px}
#plan-elec .sous-titre{color:#666;margin:0 0 8px}
#plan-elec svg{display:block;width:100%;height:auto;max-height:78vh;border:1px solid #ddd}
#plan-elec .legende{display:flex;flex-wrap:wrap;gap:6px 14px;margin:8px 0 0;font-size:12px}
#plan-elec .pastille{display:inline-block;width:12px;height:12px;border-radius:50%;vertical-align:-2px;margin-right:4px}
#plan-elec table{border-collapse:collapse;width:100%;font-size:12px}
#plan-elec th,#plan-elec td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}
#plan-elec th{background:#f0f0f0}
#plan-elec .barre-plan{position:sticky;top:0;display:flex;gap:8px;justify-content:flex-end;padding:8px;background:#fff;border-bottom:1px solid #ddd}
#plan-elec .barre-plan button{font:600 15px system-ui;border:0;border-radius:999px;padding:10px 16px;cursor:pointer;background:#e9ecef}
#plan-elec .barre-plan button.principal{background:#f5b800;color:#1e2429}
@media print{@page{size:A4 landscape;margin:9mm}
/* (Claude, 30/12/2026) La maquette fige la page à la hauteur de l'écran : à l'impression, on la libère, sinon seule la feuille 1 sort. */
html,body{height:auto!important;overflow:visible!important}
body>*:not(#plan-elec){display:none!important}
#plan-elec{position:static;overflow:visible}#plan-elec .barre-plan{display:none}
#plan-elec .page{max-width:none;padding:0;break-after:page}#plan-elec .page:last-child{break-after:auto}
/* (Claude, 30/12/2026) 148 mm au lieu de 165 : la légende tient sous le dessin, sans déborder sur une feuille de plus. */
#plan-elec svg{max-height:148mm;border:0}#plan-elec tr{break-inside:avoid}}`;
    document.head.append(style);
  }
}
// (08/12) Affiche une page à imprimer par-dessus la maquette (boutons Imprimer et Fermer).
function afficherPageImprimable(html) {
  stylePageImprimable();
  let el = document.getElementById('plan-elec');
  if (!el) {
    el = document.createElement('div');
    el.id = 'plan-elec';
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-plan]');
      if (b?.dataset.plan === 'imprimer') window.print();
      if (b?.dataset.plan === 'fermer') el.remove();
    });
    document.body.append(el);
  }
  el.innerHTML = html;
}
function planElectriqueImprimable() {
  // Points de chaque niveau, numérotés pièce par pièce (ordre du tableau = ordre des numéros).
  const niveaux = [0, 1].map(niv => {
    const liste = elec().points
      .filter(p => !!p.niv === !!niv && !((p.etat === 'existant' || p.etat === 'deplacer') && surMurAvantSeulement(p)))
      .map(p => ({ ...p, piece: pieceApres(p) }))
      .sort((a, b) => a.piece.localeCompare(b.piece, 'fr') || b.y - a.y || a.x - b.x);
    return { niv, liste };
  }).filter(n => n.liste.length);
  // (Claude, 30/12/2026) Un numéro donné ne change plus : Yoann et l'électricien travaillent sur une
  // feuille imprimée, un point ajouté ne doit pas décaler les autres. Le numéro est gardé dans le
  // point (comme un identifiant automatique WinDev) ; un nouveau point prend le suivant.
  const parIdentifiant = new Map(elec().points.map(point => [point.id, point])); // retrouve le point enregistré à partir de sa copie
  let numero = Math.max(0, ...elec().points.map(point => point.numero || 0)); // plus grand numéro déjà donné
  let numerosAjoutes = false; // vrai si un point vient de recevoir son numéro
  for (const niveau of niveaux) {
    for (const point of niveau.liste) { // chaque point du plan, dans l'ordre des pièces
      if (repereElec(point)) continue; // déjà un numéro ou une lettre : on n'y touche pas
      const enregistre = parIdentifiant.get(point.id); // le point d'origine, celui qui sera enregistré
      if (estLumiere(point)) point.lettre = enregistre.lettre = lettreLibre(elec().points); // lumière : lettre suivante
      else point.numero = enregistre.numero = ++numero; // tout le reste : numéro suivant
      numerosAjoutes = true; // il faudra enregistrer
    }
    // Tableau dans l'ordre : les lumières d'abord (A, B…), puis les numéros.
    niveau.liste.sort((premier, second) => (premier.lettre ? 0 : 1) - (second.lettre ? 0 : 1)
      || String(repereElec(premier)).localeCompare(String(repereElec(second)), 'fr', { numeric: true }));
  }
  if (numerosAjoutes) sauverElec(); // les nouveaux numéros sont enregistrés pour le foyer
  const date = new Date().toLocaleDateString('fr-FR');
  const legende = '<div class="legende">' +
    Object.entries(ETATS_ELEC).map(([k, v]) => `<span><span class="pastille" style="background:${COULEURS_PLAN[k]}"></span>${v}</span>`).join('') +
    `<span><span class="pastille" style="background:${COULEUR_SPECIALE}"></span>Prise spéciale (commandée, téléphone, fibre)</span>` +
    Object.entries(CODES_ELEC).map(([k, c]) => `<span><b>${c}</b> ${esc(TYPES_ELEC[k].lib)}</span>`).join('') + '</div>';
  let html = '<div class="barre-plan"><button class="principal" data-plan="imprimer">🖨 Imprimer / PDF</button><button data-plan="fermer">✕ Fermer</button></div>';
  if (!niveaux.length) html += '<section class="page"><h1>Plan électrique</h1><p>Aucun point posé pour l\'instant : pose les prises avec ⚡, puis reviens ici.</p></section>';
  for (const { niv, liste } of niveaux) {
    const nomNiveau = niv ? 'étage' : 'rez-de-chaussée';
    html += `<section class="page"><h1>Plan électrique · ${nomNiveau} après travaux</h1><p class="sous-titre">État au ${date} · ${liste.length} point(s) · numéros détaillés dans le tableau</p>${dessinPlanElec(niv, liste)}${legende}</section>`;
    // Zoom sur l'extension (où se trouvent la plupart des nouveaux points).
    const extension = !niv && pieces.find(q => /extension/i.test(q.nom));
    if (extension && liste.some(p => p.piece === extension.nom)) {
      const xs = extension.poly.map(v => v[0]), ys = extension.poly.map(v => v[1]);
      html += `<section class="page"><h1>Plan électrique · zoom ${esc(extension.nom.toLowerCase())}</h1><p class="sous-titre">État au ${date} · mêmes numéros que le plan complet</p>${dessinPlanElec(0, liste.filter(p => p.piece === extension.nom), [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)])}${legende}</section>`;
    }
  }
  const tous = niveaux.flatMap(n => n.liste);
  // (08/12) Circuits proposés : chaque point reçoit son numéro de circuit (C1, C2…) avant le tableau.
  const { circuits, faibles, sansLumiere } = proposerCircuits(tous);
  if (tous.length) {
    const comptes = Object.entries(ETATS_ELEC).map(([k, v]) => `${v} : ${tous.filter(p => p.etat === k).length}`).join(' · ');
    html += `<section class="page"><h1>Liste pour l'électricien</h1><p class="sous-titre">État au ${date} · ${comptes} · hauteurs mesurées du sol fini au centre de l'appareillage</p><table><tr><th>N°</th><th>Pièce</th><th>Élément</th><th>État</th><th>Hauteur</th><th>Circuit</th><th>Consigne</th></tr>` +
      tous.map(p => `<tr><td><span class="pastille" style="background:${estSpeciale(p) ? COULEUR_SPECIALE : COULEURS_PLAN[p.etat] || COULEURS_PLAN.existant}"></span><b>${repereElec(p)}</b></td><td>${esc(p.piece)}${p.niv ? ' (étage)' : ''}</td><td>${esc(TYPES_ELEC[p.type]?.lib || p.type)}${esc(texteAllume(p) + texteProvenance(p))}</td><td>${esc(ETATS_ELEC[p.etat] || '')}</td><td>${TYPES_ELEC[p.type]?.plafond ? 'Plafond' : `${Math.round(p.z)} cm`}</td><td>${p.circuit || '—'}</td><td>${esc((p.note || '').replace(/ \(proposé le [^)]*\)/, ''))}</td></tr>`).join('') +
      '</table></section>';
    // Page des circuits : un disjoncteur par ligne, avec les numéros de points qu'il alimente.
    const numeros = liste => liste.map(point => String(repereElec(point))).sort((premier, second) => premier.localeCompare(second, 'fr', { numeric: true })).join(', '); // lettres et numéros, dans l'ordre
    const piecesDuCircuit = c => [...new Set(c.points.map(p => p.piece + (p.niv ? ' (étage)' : '')))].join(', ');
    const unite = c => /Éclairage/.test(c.genre) ? 'points lumineux' : 'socles';
    html += `<section class="page"><h1>Circuits proposés pour le tableau</h1><p class="sous-titre">État au ${date} · ${circuits.length} disjoncteur(s) pour les points posés dans la maquette · <b>proposition à faire valider par l'électricien</b> (NF C 15-100)</p>` +
      `<table><tr><th>Circuit</th><th>Usage</th><th>Disjoncteur</th><th>Câble</th><th>Charge</th><th>Points n°</th><th>Pièces</th></tr>` +
      circuits.map(c => `<tr><td><b>C${c.numero}</b></td><td>${esc(c.genre)}</td><td>${c.protection}</td><td>${c.cable}</td><td>${c.maximum > 1 ? `${c.charge} / ${c.maximum} ${unite(c)}` : 'Seul sur son circuit'}</td><td>${numeros(c.points)}</td><td>${esc(piecesDuCircuit(c))}</td></tr>`).join('') +
      '</table>' +
      (faibles.length ? `<p><b>Courants faibles</b> (réseau, TV, haut-parleurs : pas de disjoncteur) : points n° ${numeros(faibles)}.</p>` : '') +
      (sansLumiere.length ? `<p><b>Interrupteurs sans point lumineux posé dans leur pièce</b> (circuit à choisir avec la lumière) : points n° ${numeros(sansLumiere)}.</p>` : '') +
      '<p class="sous-titre">Règles appliquées : prises 12 socles au plus par circuit (une prise double compte 2) ; cuisine : circuit de 6 socles à part ; éclairage : 8 points au plus ; gros appareils seuls sur leur circuit. Rappel : interrupteurs différentiels 30 mA, 8 circuits au plus chacun ; type A pour la plaque et le lave-linge. Les pièces sans aucun point posé ne sont pas comptées.</p></section>';
  }
  afficherPageImprimable(html);
}
// ---------- 🧱 Calepinage du futur carrelage (08/12, idée du fichier d'idées) ----------
// Plan des pièces en Roma Celio avec les carreaux à leur place, exactement la pose au hasard de
// la texture 3D, puis les quantités pièce par pièce : surface, carreaux entiers ou coupés par
// format, m² à commander (+ 10 % de chutes), cartons et prix. Estimation : le carreleur pose
// au hasard à sa façon ; l'opus se commande au m² (lots de formats mélangés).
const CHUTES_CARRELAGE = 0.10;      // 10 % de chutes, d'usage pour un opus posé droit
const CARTONS_ROMA_CELIO = [0.75, 1.46]; // m² par carton : la page du magasin donne les deux
const TEINTES_FORMATS = { '1x1': '#e3d7c3', '1x2': '#d6c7ad', '2x2': '#c9b799', '2x3': '#bba886', '2x4': '#ad9873' };
// Format d'un carreau, quel que soit son sens (2 × 1 = 1 × 2).
const formatCarreau = (l, h) => `${Math.min(l, h)}x${Math.max(l, h)}`;
// Aire d'un polygone du plan (cm²), formule du lacet.
const airePoly = poly => Math.abs(poly.reduce((s, [x, y], k) => { const [x2, y2] = poly[(k + 1) % poly.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
// Rectangle [x0, y0, x1, y1] d'un bloc du plan (x, y = coin, l le long de x, p le long de y).
const rectObjet = o => [o.x, o.y, o.x + o.l, o.y + o.p];
const dansRect = ([x0, y0, x1, y1], x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
function calepinage() {
  const lesPieces = pieces.filter(q => q.phase !== 'avant' && q.carrelageApres?.motif === 'romaCelio');
  if (!lesPieces.length) return null;
  const { motif, module } = carrelageDe(lesPieces[0]), m = MOTIFS[motif], periode = m.cases * module;
  // Même tirage que texteCarrelage : la graine 7 sert d'abord à poseAleatoire.
  let graine = 7;
  const pose = m.rects || poseAleatoire(m, () => (graine = (graine * 16807) % 2147483647) / 2147483647); // pose fixe (Tiber) ou tirée au hasard
  // L'escalier reste en place : pas de carrelage dessous.
  const escalier = objets.find(o => o.type === 'escalier' && !o.niveau);
  const zoneEscalier = escalier ? rectObjet(escalier) : null;
  const carrele = (q, x, y) => dans(q.poly, x, y) && !(zoneEscalier && dansRect(zoneEscalier, x, y));
  const xs = lesPieces.flatMap(q => q.poly.map(v => v[0])), ys = lesPieces.flatMap(q => q.poly.map(v => v[1]));
  const cadre = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  // Carreaux de la pose répétée (toutes les « periode » cm) qui touchent une pièce carrelée.
  // Chaque carreau est sondé en 6 × 6 points : entier si tous les points sont dans la même
  // pièce, sinon coupé ; il est compté dans la pièce qui en a la plus grande part.
  const carreaux = [], N = 6;
  // (Claude, 29/12/2026) Une période de plus à gauche et en haut : les carreaux du Tiber peuvent dépasser du bord de l'image.
  for (let kx = Math.floor(cadre[0] / periode) - 1; kx * periode < cadre[2]; kx++) {
    for (let ky = Math.floor(cadre[1] / periode); (ky - 1) * periode < cadre[3]; ky++) {
      for (const [i, j, l, h] of pose) {
        // Texture retournée (flipY) : la ligne j de l'image part du haut, le plan de y = 0.
        const x = kx * periode + i * module, y = ky * periode + (m.cases - j - h) * module, w = l * module, hh = h * module;
        if (x > cadre[2] || x + w < cadre[0] || y > cadre[3] || y + hh < cadre[1]) continue;
        const parts = new Map();
        for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
          const sx = x + 0.5 + (w - 1) * a / (N - 1), sy = y + 0.5 + (hh - 1) * b / (N - 1); // (Claude, 29/12/2026) d'un bord à l'autre : les coupes fines au ras d'un mur comptent aussi
          const q = lesPieces.find(p => carrele(p, sx, sy));
          if (q) parts.set(q, (parts.get(q) || 0) + 1);
        }
        if (!parts.size) continue;
        const [piece, part] = [...parts].sort((u, v) => v[1] - u[1])[0];
        // Entier : les quatre coins (0,5 cm en dedans) sont aussi dans la pièce.
        const coins = [[x + 0.5, y + 0.5], [x + w - 0.5, y + 0.5], [x + 0.5, y + hh - 0.5], [x + w - 0.5, y + hh - 0.5]];
        const entier = part === N * N && coins.every(([cx, cy]) => carrele(piece, cx, cy));
        carreaux.push({ x, y, w, hh, format: formatCarreau(l, h), piece, entier });
      }
    }
  }
  // Surfaces : aire du contour, moins l'escalier (sondé au centimètre) ; sous la cuisine Ixina :
  // colonnes, meubles bas et îlot (blocs posés au sol).
  const cuisine = objets.filter(o => /^(Colonnes frigo et rangement|Meubles bas|Plan de l'îlot)$/.test(o.nom)).map(rectObjet);
  const aireDans = (q, r) => { let n = 0; for (let x = r[0] + 0.5; x < r[2]; x++) for (let y = r[1] + 0.5; y < r[3]; y++) if (dans(q.poly, x, y)) n++; return n; };
  const lignes = lesPieces.map(q => {
    const surface = (airePoly(q.poly) - (zoneEscalier ? aireDans(q, zoneEscalier) : 0)) / 1e4;
    const sousCuisine = cuisine.reduce((s, r) => s + aireDans(q, r), 0) / 1e4;
    const siens = carreaux.filter(c => c.piece === q);
    const parFormat = {};
    for (const f of Object.keys(CARRELAGES[motif].formats)) {
      const liste = siens.filter(c => c.format === f);
      parFormat[f] = { entiers: liste.filter(c => c.entier).length, coupes: liste.filter(c => !c.entier).length };
    }
    return { piece: q, surface, sousCuisine, parFormat, total: siens.length, coupes: siens.filter(c => !c.entier).length };
  });
  return { lesPieces, carreaux, lignes, cadre, escalier: zoneEscalier, motif };
}
// (Claude, 29/12/2026) Ce qu'il faut acheter pour un calepinage : un seul calcul, lu par la page à imprimer et par le panneau du casque.
const deuxDecimales = valeur => valeur.toLocaleString('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 }); // 79,56
const enEuros = montant => Math.round(montant).toLocaleString('fr-FR'); // montant arrondi à l'euro
function commandeCarrelage(plan) {
  const carrelage = CARRELAGES[plan.motif], pose = POSES_TIBER[poseChoisie]; // carrelage montré, pose montrée
  const surfaceTotale = plan.lignes.reduce((somme, ligne) => somme + ligne.surface, 0), aCommander = surfaceTotale * (1 + CHUTES_CARRELAGE); // m² du sol, puis avec les chutes
  if (plan.motif !== 'tiberLight') { // Roma Celio : deux tailles de carton possibles
    return { surfaceTotale, aCommander, achats: CARTONS_ROMA_CELIO.map(surfaceCarton => {
      const cartons = Math.ceil(aCommander / surfaceCarton); // cartons entiers
      return { emballage: `Cartons de ${deuxDecimales(surfaceCarton)} m²`, combien: `${cartons} cartons`, surface: cartons * surfaceCarton, detail: '', prix: cartons * surfaceCarton * carrelage.prix, reserve: '' };
    }) };
  }
  if (pose.unique && !pose.lot) { // Oculus : ses carreaux, format par format, un entier pour chaque coupe
    const auDetail = Object.keys(carrelage.formats).map(format => [format, plan.carreaux.filter(carreau => carreau.format === format).length]); // nombre par format
    const surface = auDetail.reduce((somme, [format, combien]) => somme + combien * format.split('x').reduce((largeur, hauteur) => largeur * hauteur, 1) * 0.09, 0); // m² à acheter
    return { surfaceTotale, aCommander, achats: [{ emballage: 'Carreaux du plan, un entier par coupe', combien: auDetail.reverse().map(([format, combien]) => `${combien} de ${NOMS_FORMATS_TIBER[format]}`).join(', '), surface, detail: '', prix: surface * carrelage.prix, reserve: ', casse non comptée' }] };
  }
  const entiersPoses = format => plan.carreaux.filter(carreau => carreau.format === format && carreau.entier).length; // carreaux posés sans coupe
  // Groupes complets : assez pour la surface avec les chutes, et assez de carreaux entiers dans chaque format (Natura demande un lot de plus).
  const groupes = Math.max(Math.ceil(aCommander / pose.surface), ...Object.entries(pose.groupe).map(([format, combien]) => Math.ceil(entiersPoses(format) / combien - 1e-6)));
  return { surfaceTotale, aCommander, achats: [{ emballage: `Groupes complets de ${deuxDecimales(pose.surface)} m²`, combien: `${groupes} groupes`, surface: groupes * pose.surface,
    detail: Object.entries(pose.groupe).sort().reverse().map(([format, combien]) => `${Math.round(groupes * combien)} de ${NOMS_FORMATS_TIBER[format]}`).join(', '), prix: groupes * pose.surface * carrelage.prix, reserve: '' }] };
}
function calepinageImprimable() {
  const c = calepinage(), carrelage = CARRELAGES[carrelageChoisi], FORMATS_CARREAUX = carrelage.formats; // (Claude, 29/12/2026) carrelage montré dans la maquette
  const date = new Date().toLocaleDateString('fr-FR');
  let html = '<div class="barre-plan"><button class="principal" data-plan="imprimer">🖨 Imprimer / PDF</button><button data-plan="fermer">✕ Fermer</button></div>';
  if (!c) { afficherPageImprimable(html + '<section class="page"><h1>Calepinage</h1><p>Aucune pièce à carreler dans la maquette.</p></section>'); return; }
  const nombre = deuxDecimales; // (Claude, 29/12/2026) même écriture qu'au casque
  // Carreaux sur le plan : rognés au contour des pièces carrelées ; joint blanc ; escalier en blanc.
  const contours = c.lesPieces.map(q => `<polygon points="${q.poly.map(([x, y]) => `${x},${-y}`).join(' ')}"/>`).join('');
  let fond = `<defs><clipPath id="sols-carreles">${contours}</clipPath></defs><g clip-path="url(#sols-carreles)">` +
    c.carreaux.map(k => `<rect x="${k.x}" y="${-(k.y + k.hh)}" width="${k.w}" height="${k.hh}" fill="${TEINTES_FORMATS[k.format]}" stroke="#fff" stroke-width="1.2"/>`).join('') + '</g>';
  if (c.escalier) { const [x0, y0, x1, y1] = c.escalier; fond += `<rect x="${x0}" y="${-y1}" width="${x1 - x0}" height="${y1 - y0}" fill="#fafafa" stroke="#9a9a9a" stroke-dasharray="6 4"/>`; }
  const marge = 30, cadre = [c.cadre[0] - marge, c.cadre[1] - marge, c.cadre[2] + marge, c.cadre[3] + marge];
  const legende = '<div class="legende">' + Object.entries(FORMATS_CARREAUX).map(([f, t]) => `<span><span class="pastille" style="border-radius:2px;background:${TEINTES_FORMATS[f]}"></span>${t} cm</span>`).join('') + '</div>';
  html += `<section class="page"><h1>Calepinage du carrelage · ${carrelage.nom}</h1><p class="sous-titre">État au ${date} · ${c.motif === 'tiberLight' ? `${POSES_TIBER[poseChoisie].creation ? `création ${POSES_TIBER[poseChoisie].nom}, hors catalogue Novoceram` : `pose ${POSES_TIBER[poseChoisie].nom} de Novoceram`}, comme dans la maquette 3D` : 'même pose au hasard que la maquette 3D'} · plan vu de dessus, nord en haut</p>${dessinPlanElec(0, [], cadre, fond)}${legende}</section>`;
  // Tableau des quantités.
  const sousCuisine = c.lignes.reduce((s, l) => s + l.sousCuisine, 0), pose = POSES_TIBER[poseChoisie];
  const { surfaceTotale, aCommander, achats } = commandeCarrelage(c); // (Claude, 29/12/2026) calcul partagé avec le casque
  // Lignes « à commander » : cartons pour le Roma Celio, groupes complets de la pose pour le Tiber.
  const lignesCommande = achats.map(achat => `<tr><td>${achat.emballage}</td><td><b>${achat.combien}</b> (${nombre(achat.surface)} m²)${achat.detail ? ` : ${achat.detail}` : ''} · ≈ ${enEuros(achat.prix)} € TTC${achat.reserve}</td></tr>`).join('');
  const enTete = Object.values(FORMATS_CARREAUX).map(t => `<th>${t}</th>`).join('');
  const cellules = pf => Object.keys(FORMATS_CARREAUX).map(f => `<td>${pf[f].entiers + pf[f].coupes} <span style="color:#888">(${pf[f].coupes} coupés)</span></td>`).join('');
  const totalFormats = {};
  for (const f of Object.keys(FORMATS_CARREAUX)) totalFormats[f] = { entiers: c.lignes.reduce((s, l) => s + l.parFormat[f].entiers, 0), coupes: c.lignes.reduce((s, l) => s + l.parFormat[f].coupes, 0) };
  html += `<section class="page"><h1>Quantités de carrelage</h1><p class="sous-titre">État au ${date} · ${carrelage.marque} · <b>estimation à faire confirmer par le carreleur</b></p>` +
    `<table><tr><th>Pièce</th><th>Surface</th>${enTete}<th>Carreaux</th></tr>` +
    c.lignes.map(l => `<tr><td>${esc(l.piece.nom)}</td><td>${nombre(l.surface)} m²${l.sousCuisine ? `<br><span style="color:#888">dont ${nombre(l.sousCuisine)} m² sous la cuisine</span>` : ''}</td>${cellules(l.parFormat)}<td>${l.total} <span style="color:#888">(${l.coupes} coupés)</span></td></tr>`).join('') +
    `<tr><th>Total</th><th>${nombre(surfaceTotale)} m²</th>${cellules(totalFormats)}<th>${c.carreaux.length}</th></tr></table>` +
    `<h2 style="margin-top:14px">À commander</h2><table>` +
    `<tr><td>Surface à carreler</td><td>${nombre(surfaceTotale)} m²</td></tr>` +
    `<tr><td>Avec ${Math.round(CHUTES_CARRELAGE * 100)} % de chutes</td><td><b>${nombre(aCommander)} m²</b></td></tr>` +
    lignesCommande +
    `<tr><td>Prix relevé</td><td>${nombre(carrelage.prix)} € TTC le m² (${carrelage.datePrix})</td></tr></table>` +
    `<p class="sous-titre" style="margin-top:10px">À savoir : ${c.motif === 'tiberLight' ? `joint de 2 mm conseillé, teinte ${JOINTS_KIESEL[jointChoisi].nom} (Kiesel Servoperl royal, réf. ${JOINTS_KIESEL[jointChoisi].reference}). ${pose.reference === 'L765' ? 'Prix lu sur l’étiquette du magasin (L765).' : `<b>Prix à redemander</b> : 65,70 € est celui de la pose Avenio (L765) ; la pose ${pose.nom}${pose.reference ? ` (${pose.reference})` : ''} peut avoir un autre prix.`}${pose.unique && !pose.lot ? ' <b>Création hors catalogue</b> : un seul dessin centré, à commencer par l’œil. Il demande surtout des 60 × 120 : <b>demander au magasin si les formats se vendent séparément</b>. À faire valider par le carreleur.' : pose.creation ? ' <b>Création hors catalogue</b> : mêmes proportions de carreaux que Massilia, à poser en suivant ce plan ; à faire valider par le carreleur.' : ''}${pose.exterieur ? ' <b>Attention</b> : le catalogue ne propose cette pose qu’en 20 mm, pour l’extérieur.' : ''}` : 'la page du magasin donne deux tailles de carton (0,75 ou 1,46 m²) : à demander avant de commander.'} ` +
    `${sousCuisine ? `Sous la cuisine Ixina : ${nombre(sousCuisine)} m² comptés (carrelage posé avant la cuisine) ; à retirer si Ixina pose sur la chape, à demander. ` : ''}` +
    `Pas de carrelage sous l'escalier. Plinthes et seuils de portes non comptés. Ce carrelage se vend en lots de formats mélangés : les nombres de carreaux par format servent à vérifier le mélange, pas à commander.</p></section>`;
  afficherPageImprimable(html);
}
// Bouton 🧱 Carrelage à côté de 📏 Cotes. (Claude, 29/12/2026) Il ouvre un petit panneau : choix du carrelage, puis plan et quantités.
const boutonCalepinage = document.createElement('button');
boutonCalepinage.id = 'calepinage';
boutonCalepinage.textContent = '🧱 Carrelage';
document.getElementById('cotes')?.after(boutonCalepinage);
const panneauCarrelage = document.createElement('div'); // même place et même style que le panneau Peinture
panneauCarrelage.style.cssText = 'position:fixed;right:12px;top:var(--haut-reserve,110px);z-index:7;display:none;width:min(300px,calc(100vw - 24px));max-height:' + (TELEPHONE ? '52vh' : 'calc(100vh - var(--haut-reserve,110px) - 12px)') + ';overflow:auto;background:#1e2429;color:#fff;border-radius:14px;padding:10px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
panneauCarrelage.classList.add('repliable'); // se replie quand on bouge la vue
document.body.append(panneauCarrelage);
let panneauCarrelageOuvert = false; // état du panneau
// (Claude, 29/12/2026, demande de Yoann) Petit dessin d'une pose, avec un seul groupe en couleur, au centre : l'œil voit tout de suite ce qui se répète.
// (Claude, 29/12/2026) Les carreaux à dessiner, communs au menu de l'écran (SVG) et à celui du casque (image) : { x0, y0, cote, carreaux: [[colonne, ligne, largeur, hauteur, en couleur]] }.
function vignettePose(pose) {
  const groupe = pose.carreaux.slice(0, pose.enCouleur ?? pose.carreaux.length / (pose.groupes || 1)); // le groupe du catalogue (Domitia en a deux dans son dessin)
  const large = (largeur, hauteur) => Boolean(pose.vignette) && largeur * hauteur === 8; // Natura : ses grandes dalles en couleur, on voit le ruisseau
  const gauche = Math.min(...groupe.map(([colonne]) => colonne)), droite = Math.max(...groupe.map(([colonne, , largeur]) => colonne + largeur)); // largeur du groupe
  const haut = Math.min(...groupe.map(([, ligne]) => ligne)), bas = Math.max(...groupe.map(([, ligne, , hauteur]) => ligne + hauteur)); // hauteur du groupe
  const [x0, y0, cote] = pose.vignette || [Math.max(9, droite - gauche + 1, bas - haut + 1)].flatMap(taille => [(gauche + droite - taille) / 2, (haut + bas - taille) / 2, taille]); // fenêtre carrée centrée sur lui
  const carreaux = []; // tous les carreaux visibles
  for (const versDroite of [-pose.cases, 0, pose.cases]) for (const versBas of [-pose.cases, 0, pose.cases]) // la pose se répète de tous les côtés
    for (const [colonne, ligne, largeur, hauteur] of pose.rects) {
      const x = colonne + versDroite, y = ligne + versBas; // place dans cette répétition
      if (x < x0 + cote && x + largeur > x0 && y < y0 + cote && y + hauteur > y0) carreaux.push([x, y, largeur, hauteur, large(largeur, hauteur)]); // visible dans la fenêtre
    }
  return { x0, y0, cote, carreaux: [...carreaux, ...groupe.map(carreau => [...carreau, true])] }; // le groupe par-dessus
}
const TEINTES_VIGNETTE = { groupe: '#e0803c', autres: '#dac8b1', joint: '#5b4d3a' }; // groupe en couleur ; teinte du Tiber ; trait du joint
function apercuPose(pose) {
  const { x0, y0, cote, carreaux } = vignettePose(pose); // carreaux à dessiner
  return `<svg viewBox="${x0} ${y0} ${cote} ${cote}" width="100%" style="display:block;border-radius:6px">${carreaux.map(([colonne, ligne, largeur, hauteur, enCouleur]) => `<rect x="${colonne}" y="${ligne}" width="${largeur}" height="${hauteur}" fill="${enCouleur ? TEINTES_VIGNETTE.groupe : TEINTES_VIGNETTE.autres}" stroke="${TEINTES_VIGNETTE.joint}" stroke-width="${cote / 60}"/>`).join('')}</svg>`; // image du bouton
}
// Une famille de poses : un titre, puis trois boutons par ligne.
const boutonsPoses = (titre, garder) => `<div style="margin:10px 0 4px"><small>${titre}</small></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">` +
  NOMS_POSES.filter(nom => garder(POSES_TIBER[nom])).map(nom => `<button data-pose="${nom}" aria-pressed="${nom === poseChoisie}" style="border:0;border-radius:10px;padding:5px;cursor:pointer;background:#38424a;color:#fff;font:600 11px system-ui;outline:${nom === poseChoisie ? '3px solid #f5b800' : 'none'}">${apercuPose(POSES_TIBER[nom])}<span style="display:block;margin-top:4px">${POSES_TIBER[nom].nom}</span>${POSES_TIBER[nom].exterieur ? '<small style="font-weight:400">20 mm</small>' : ''}</button>`).join('') + '</div>';
function majPanneauCarrelage() {
  dessinerPanneauCarrelageVR(); // (Claude, 29/12/2026) le panneau du casque suit aussi, y compris un choix fait sur un autre écran
  panneauCarrelage.style.display = panneauCarrelageOuvert ? 'block' : 'none'; // montré ou caché
  boutonCalepinage.setAttribute('aria-pressed', String(panneauCarrelageOuvert)); // bouton jaune quand il est ouvert
  if (!panneauCarrelageOuvert) return; // rien à écrire
  const barre = document.querySelector('.barre'); // barre du haut, à ne pas recouvrir
  if (barre) document.body.style.setProperty('--haut-reserve', `${Math.round(barre.getBoundingClientRect().bottom) + 8}px`);
  panneauCarrelage.innerHTML = '<b>🧱 Carrelage</b>' + Object.entries(CARRELAGES).map(([nom, fiche]) => `<button data-carrelage="${nom}" aria-pressed="${nom === carrelageChoisi}" style="display:flex;align-items:center;gap:10px;width:100%;border:0;border-radius:12px;padding:8px;margin:8px 0 0;cursor:pointer;background:#38424a;color:#fff;font:14px system-ui;text-align:left;outline:${nom === carrelageChoisi ? '3px solid #f5b800' : 'none'}"><span style="flex:none;width:44px;height:44px;border-radius:8px;background:${fiche.pastille}"></span><span><b>${fiche.nom}</b><br><small>${fiche.note} · ${fiche.prix.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} € le m²</small></span></button>`).join('') + // un toucher = posé partout
    (carrelageChoisi === 'tiberLight' ? boutonsPoses('Opus romains', pose => !pose.bandes && !pose.creation) + boutonsPoses('Bandes romaines', pose => pose.bandes) + '<small style="display:block;margin-top:6px">20 mm : prévu pour l’extérieur</small>' + boutonsPoses('Créations de Claude', pose => pose.creation) + '<small style="display:block;margin-top:6px">Testudo, Caesar et Natura : lots Massilia. Oculus : carreaux au détail</small>' +
      `<button data-voir-joints aria-pressed="${jointsMarques}" style="width:100%;margin-top:8px;border:0;border-radius:12px;padding:9px;cursor:pointer;background:#38424a;color:#fff;font:600 13px system-ui;outline:${jointsMarques ? '3px solid #f5b800' : 'none'}">👁 Voir les joints</button>` : '') + // (Claude, 29/12/2026) les poses du catalogue
    (carrelageChoisi === 'tiberLight' ? '<div style="margin:10px 0 4px"><small>Joint Kiesel</small></div><div style="display:flex;gap:6px">' + Object.entries(JOINTS_KIESEL).map(([nom, joint]) => `<button data-joint="${nom}" aria-pressed="${nom === jointChoisi}" style="flex:1;display:flex;align-items:center;gap:8px;border:0;border-radius:12px;padding:8px;cursor:pointer;background:#38424a;color:#fff;font:600 13px system-ui;outline:${nom === jointChoisi ? '3px solid #f5b800' : 'none'}"><span style="flex:none;width:24px;height:24px;border-radius:6px;background:${joint.teinte}"></span>${joint.nom}</button>`).join('') + '</div>' : '') + // (Claude, 29/12/2026) joint, seulement pour le Tiber
    `<div style="display:flex;gap:6px;margin-top:10px"><button data-carrelage="plan" style="flex:1;border:0;border-radius:999px;padding:9px;font:600 13px system-ui;cursor:pointer;background:#38424a;color:#fff">📄 Plan et quantités</button><button data-carrelage="fermer" style="border:0;border-radius:999px;padding:9px 16px;font:600 13px system-ui;cursor:pointer;background:#f5b800;color:#1e2429">OK</button></div>`;
}
// Change le carrelage tout de suite ici, puis l'envoie au foyer (nouvel essai toutes les 5 s sans réseau).
function choisirCarrelage(nom) {
  if (nom === carrelageChoisi) return; // déjà posé
  carrelageChoisi = nom; carrelageEnAttente = true; poserCarrelageChoisi(); // affiché ici
  try { localStorage.setItem('maquette-carrelage', nom); } catch { /* navigateur sans stockage */ }
  enregistrerCarrelage();
}
async function enregistrerCarrelage() {
  const choix = carrelageChoisi; // valeur envoyée
  try {
    await window.MAISON_FUSIONNER_MOBILIER?.({ _carrelage: choix }); // foyer, puis autres écrans
    if (choix === carrelageChoisi) carrelageEnAttente = false; // reçu, et pas rechangé entre-temps
  } catch (probleme) {
    console.warn('Choix du carrelage non enregistré, nouvel essai dans 5 secondes', probleme); // réseau coupé
    setTimeout(enregistrerCarrelage, 5000); // rien n'est perdu
  }
}
// (Claude, 29/12/2026) Même méthode pour le joint : affiché ici, puis envoyé au foyer.
function choisirJoint(nom) {
  if (nom === jointChoisi) return; // déjà posé
  jointChoisi = nom; jointEnAttente = true; poserJointChoisi(); // affiché ici
  try { localStorage.setItem('maquette-joint-carrelage', nom); } catch { /* navigateur sans stockage */ }
  enregistrerChoixSol('_jointCarrelage', () => jointChoisi, () => { jointEnAttente = false; });
}
// (Claude, 29/12/2026) Et pour la pose.
function choisirPose(nom) {
  if (nom === poseChoisie) return; // déjà posée
  poseChoisie = nom; poseEnAttente = true; poserPoseChoisie(); // affichée ici
  try { localStorage.setItem('maquette-pose-carrelage', nom); } catch { /* navigateur sans stockage */ }
  enregistrerChoixSol('_poseCarrelage', () => poseChoisie, () => { poseEnAttente = false; });
}
// Envoie un choix au foyer. cle : son nom dans la ligne mobilier ; lire : sa valeur du moment ; recu : à faire une fois enregistré.
async function enregistrerChoixSol(cle, lire, recu) {
  const choix = lire(); // valeur envoyée
  try {
    await window.MAISON_FUSIONNER_MOBILIER?.({ [cle]: choix }); // foyer, puis autres écrans
    if (choix === lire()) recu(); // pas rechangé entre-temps
  } catch (probleme) {
    console.warn(`Choix ${cle} non enregistré, nouvel essai dans 5 secondes`, probleme); // réseau coupé
    setTimeout(enregistrerChoixSol, 5000, cle, lire, recu); // rien n'est perdu
  }
}
panneauCarrelage.addEventListener('click', evenement => {
  if (evenement.target.closest('[data-voir-joints]')) { jointsMarques = !jointsMarques; poserJointChoisi(); navigator.vibrate?.(20); majPanneauCarrelage(); return; } // (Claude, 29/12/2026) joints foncés ou vraie teinte
  const pose = evenement.target.closest('[data-pose]')?.dataset.pose; // (Claude, 29/12/2026) bouton de pose touché
  if (pose) { choisirPose(pose); navigator.vibrate?.(20); majPanneauCarrelage(); return; } // pose changée, panneau redessiné
  const joint = evenement.target.closest('[data-joint]')?.dataset.joint; // (Claude, 29/12/2026) bouton de joint touché
  if (joint) { choisirJoint(joint); navigator.vibrate?.(20); majPanneauCarrelage(); return; } // joint changé, panneau redessiné
  const action = evenement.target.closest('[data-carrelage]')?.dataset.carrelage; // bouton touché
  if (!action) return; // à côté d'un bouton
  if (action === 'plan') { calepinageImprimable(); return; } // page à imprimer, pour le carrelage montré
  if (action === 'fermer') panneauCarrelageOuvert = false; else { choisirCarrelage(action); navigator.vibrate?.(20); } // fermer, ou poser ce carrelage
  majPanneauCarrelage();
});
boutonCalepinage.setAttribute('aria-pressed', 'false'); // fermé au départ
boutonCalepinage.addEventListener('click', () => { panneauCarrelageOuvert = !panneauCarrelageOuvert; majPanneauCarrelage(); });
window.calepinage = calepinage; // contrôle à la console
// (Claude, 29/12/2026, « fais-toi un programme de contrôle ») Photographie le sol réellement calculé par la carte graphique, vu de dessus et sans
// éclairage, pour outils/controler-rendu-carrelage.py. Zone en cm du plan ; jointTemoin : couleur vive pour retrouver les joints.
window.photographierSol = (gauche, bas, largeur, hauteur, pointsParCm, jointTemoin) => {
  const colonnes = Math.round(largeur * pointsParCm), lignes = Math.round(hauteur * pointsParCm); // taille de l'image
  const oeil = new THREE.OrthographicCamera(-M(largeur) / 2, M(largeur) / 2, M(hauteur) / 2, -M(hauteur) / 2, 0.01, 5); // vue à plat, à l'échelle
  const groupe = new THREE.Scene(), matieres = []; // sols seuls, sans les meubles
  scene.updateMatrixWorld(true); // places à jour
  scene.traverse(objet => { // chaque sol du futur carrelage
    if (!objet.isMesh || !solsAuChoix.some(sol => sol.materiau === objet.material)) return;
    const matiere = new THREE.MeshBasicMaterial({ map: objet.material.map, toneMapped: false }); // couleur propre du sol, sans lumière
    if (objet.material.defines.TIBER !== undefined) { matiere.defines = { TIBER: '' }; matiere.onBeforeCompile = calculTiber; } // même calcul que dans la maquette
    const copie = new THREE.Mesh(objet.geometry, matiere); copie.matrixAutoUpdate = false; copie.matrix.copy(objet.matrixWorld); groupe.add(copie); matieres.push(matiere);
  });
  oeil.position.set(M(gauche + largeur / 2), 2, -M(bas + hauteur / 2)); oeil.up.set(0, 0, -1); oeil.lookAt(oeil.position.x, 0, oeil.position.z); // nord en haut
  const image = new THREE.WebGLRenderTarget(colonnes, lignes, { colorSpace: THREE.SRGBColorSpace }), pixels = new Uint8Array(colonnes * lignes * 4), avant = jointTiber.value.clone();
  if (jointTemoin) jointTiber.value.set(jointTemoin); // joint bien visible
  rendu.setRenderTarget(image); rendu.clear(); rendu.render(groupe, oeil); rendu.readRenderTargetPixels(image, 0, 0, colonnes, lignes, pixels); rendu.setRenderTarget(null); // la photo
  jointTiber.value.copy(avant); image.dispose(); for (const matiere of matieres) matiere.dispose(); // tout est remis en place
  const toile = document.createElement('canvas'); toile.width = colonnes; toile.height = lignes; // image à rendre
  const crayon = toile.getContext('2d'), points = crayon.createImageData(colonnes, lignes);
  for (let ligne = 0; ligne < lignes; ligne++) points.data.set(pixels.subarray((lignes - 1 - ligne) * colonnes * 4, (lignes - ligne) * colonnes * 4), ligne * colonnes * 4); // la carte graphique compte de bas en haut
  crayon.putImageData(points, 0, 0);
  return toile.toDataURL('image/png');
};
window.etatFeuilleTiber = () => aspectsTiberCharges === 3; // vrai quand les trois aspects sont chargés
function recreerPoint(p) {
  const s = elec();
  s.groupe.remove(s.meshes.get(p.id));
  dessinerPoint(p);
}
function majPanneauElec() {
  const s = elec(), el = panneauElec();
  el.style.display = s.actif ? 'block' : 'none';
  if (!s.actif) return;
  // Un point vient d'être touché : le menu replié se rouvre pour montrer ses boutons.
  if (s.choisi && s.choisi !== majPanneauElec.dernier) el.classList.remove('replie');
  majPanneauElec.dernier = s.choisi;
  const barre = document.querySelector('.barre');
  if (barre) document.body.style.setProperty('--haut-reserve', `${Math.round(barre.getBoundingClientRect().bottom) + 8}px`);
  const etat = s.etat || (phase === 'apres' ? 'nouveau' : 'existant');
  const bouton = (attr, val, lib, actif, couleur) => `<button data-${attr}="${val}" style="font:600 13px system-ui;border:0;border-radius:999px;padding:6px 10px;margin:3px 3px 0 0;cursor:pointer;background:${actif ? (couleur || '#f5b800') : '#38424a'};color:${actif && !couleur ? '#1e2429' : '#fff'}">${lib}</button>`;
  let html = '<b>⚡ Électricité</b>';
  if (s.choisi) {
    const p = s.choisi;
    html += `<p style="margin:8px 0 4px">${esc(TYPES_ELEC[p.type].lib)} · ${esc(pieceDuPoint(p))} · ${p.z} cm</p>` +
      (p.note ? `<p style="margin:0 0 4px;color:#f5d36b">${esc(p.note)}</p>` : '') +
      Object.entries(ETATS_ELEC).map(([k, v]) => bouton('etat', k, v, p.etat === k, COULEURS_ELEC[k] === '#f6f4ef' ? '#6e7781' : COULEURS_ELEC[k])).join('') +
      `<div>${bouton('act', 'supprimer', 'Effacer de la maquette')}${bouton('act', 'lacher', 'OK', true)}</div>`;
  } else {
    html += '<div style="margin-top:6px">' + Object.entries(TYPES_ELEC).map(([k, t]) => bouton('type', k, t.lib, s.type === k)).join('') + '</div>' +
      '<div>' + Object.entries(ETATS_ELEC).filter(([k]) => k === 'existant' || k === 'nouveau').map(([k, v]) => bouton('etat', k, v, etat === k, k === 'nouveau' ? COULEURS_ELEC.nouveau : '#6e7781')).join('') + '</div>' +
      '<p style="margin:8px 0 0;color:#aab;font-size:12px">Touche un mur pour poser (point lumineux : touche le sol de la pièce). Touche un point pour le marquer « à déplacer » ou « à supprimer ».</p>';
  }
  // Récapitulatif par pièce (phase affichée) : ce qu'il faudra dire à l'électricien.
  const vus = s.points.filter(p => p.etat === 'existant' || p.etat === 'deplacer' || (p.etat === 'nouveau' ? phase === 'apres' : phase === 'avant'));
  html += `<div>${bouton('act', 'recap', `Récapitulatif (${vus.length})`, panneauElec.recap)}${phase === 'apres' && !s.choisi ? bouton('act', 'proposer', '💡 Proposer les prises du salon') : ''}${phase === 'apres' && !s.choisi ? bouton('act', 'fils', '🔌 Voir les fils', panneauElec.fils) : ''}${!s.choisi ? bouton('act', 'plan', '🖨 Plan à imprimer') : ''}</div>`;
  if (panneauElec.message) html += `<p style="margin:6px 0 0;color:#9fd6a8">${esc(panneauElec.message)}</p>`;
  if (panneauElec.recap) {
    const parPiece = {};
    for (const p of vus) {
      const r = (parPiece[pieceDuPoint(p)] ||= {});
      // Point avec consigne (plan technique cuisine, etc.) : la consigne remplace le type.
      const cle = `${p.note || TYPES_ELEC[p.type].lib}${p.etat === 'existant' ? '' : ` (${ETATS_ELEC[p.etat].toLowerCase()})`}`;
      r[cle] = (r[cle] || 0) + 1;
    }
    html += Object.keys(parPiece).length ? Object.entries(parPiece).sort().map(([piece, r]) =>
      `<p style="margin:8px 0 0"><b>${esc(piece)}</b><br><span style="color:#cdd">${Object.entries(r).map(([k, n]) => `${n} × ${esc(k)}`).join(' · ')}</span></p>`).join('')
      : '<p style="color:#aab;margin:8px 0 0">Rien de posé pour l\'instant.</p>';
  }
  el.innerHTML = html;
}
// Bouton ⚡ à côté de Meubles ; les deux modes s'excluent.
const boutonElec = document.createElement('button');
boutonElec.id = 'elec';
boutonElec.setAttribute('aria-pressed', 'false');
boutonElec.textContent = '⚡ Électricité';
document.getElementById('meubles')?.after(boutonElec);
boutonElec.addEventListener('click', () => {
  const s = elec();
  s.actif = !s.actif;
  boutonElec.setAttribute('aria-pressed', String(s.actif));
  if (s.actif && modeMeubles) document.getElementById('meubles').click();
  if (!s.actif) s.choisi = null;
  majElec();
});
document.getElementById('meubles')?.addEventListener('click', () => {
  if (modeMeubles && elec().actif) boutonElec.click();
});
// Fiche d'une fenêtre ou d'une baie : un toucher sur la vitre (hors modes Déplacer et ⚡)
// montre ce qu'en dit le devis (o.devis : entreprise, numéro, désignation, prix, lien vers le
// devis dans l'appli), comme la référence des meubles.
const ficheFenetre = document.createElement('div');
ficheFenetre.style.cssText = 'position:fixed;left:12px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:7;display:none;width:min(340px,calc(100vw - 24px));background:#1e2429;color:#fff;border-radius:14px;padding:12px;font:14px/1.4 system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
ficheFenetre.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
document.body.append(ficheFenetre);
ficheFenetre.addEventListener('click', e => { if (e.target.closest('[data-fermer]')) ficheFenetre.style.display = 'none'; });
function montrerFiche(o) {
  const d = o.devis, lg = Math.round(o.largeur), h = Math.round(o.haut - o.allege);
  const ligne = (t, v) => v ? `<div><span style="color:#9fb0bf">${t}</span> ${esc(v)}</div>` : '';
  ficheFenetre.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(o.nom || 'Fenêtre')}</b><button data-fermer style="border:0;background:#38424a;color:#fff;border-radius:999px;padding:2px 9px;cursor:pointer">✕</button></div>
    ${ligne('Ouverture dans la maquette :', `${lg} × ${h} cm`)}
    ${d ? ligne('Devis :', `${d.entreprise} n° ${d.numero}`) + ligne('Commandé :', d.designation) + ligne('Prix :', d.prix)
      + (d.lien ? `<a href="${esc(d.lien)}" style="display:inline-block;margin-top:8px;color:#1e2429;background:#f2b705;border-radius:999px;padding:5px 12px;font-weight:600;text-decoration:none">Voir le devis</a>` : '')
      : '<div style="color:#9fb0bf;margin-top:4px">Pas de devis : menuiserie existante conservée.</div>'}`;
  ficheFenetre.style.display = 'block';
}
{
  let depart = null;
  rendu.domElement.addEventListener('pointerdown', e => { depart = { x: e.clientX, y: e.clientY }; });
  rendu.domElement.addEventListener('pointerup', e => {
    if (!depart || Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > SEUIL_TOUCHER || modeMeubles || elec().actif || modeReserves) return;
    const r = rendu.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
    const touche = rayonMeuble.intersectObjects(vitresCliquables.filter(v => v.visible), false)[0];
    if (touche) { const b = baieDe(touche.object.userData.ouverture); if (b) montrerFicheBaie(b); else montrerFiche(touche.object.userData.ouverture); }
  });
}
// ---------- Simulateur de portes (18/11) ----------
// Chaque porte intérieure et chaque porte-fenêtre ouvrante (o.debattement) a un vantail qui
// pivote sur ses gonds, et son arc d'ouverture au sol (rayon = largeur du vantail, jusqu'à
// o.ouvertureMax, 90° par défaut, 135° pour une porte-fenêtre qui se rabat contre le mur).
// L'arc passe au rouge si un meuble visible est dans le passage. Toucher le vantail : fiche
// avec un curseur pour ouvrir ou fermer, et les réglages (côté des gonds, sens d'ouverture),
// enregistrés avec les positions des meubles (_portes).
var portes = null; // (var : appliquerPhase peut être appelé avant que ce bloc ne soit lu)
var etatPortes = (positionsMeubles && positionsMeubles._portes) || {};
const matVantail = new THREE.MeshStandardMaterial({ color: '#f1efe9', roughness: 0.6 });
const matArcLibre = new THREE.MeshBasicMaterial({ color: '#f08a24', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
const matArcGene = new THREE.MeshBasicMaterial({ color: '#d1242f', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
function etatPorte(p) {
  const e = etatPortes[p.cle] || {};
  return { angle: e.angle ?? 0, charniere: e.charniere || p.o.charniere || 'a', sens: e.sens ?? p.o.sens ?? p.sensDefaut };
}
function geomPorte(p) {
  const { charniere, sens } = etatPorte(p);
  const s = charniere === 'a' ? p.o.pos : p.o.pos + p.o.largeur, n = [p.N[0] * sens, p.N[1] * sens], dec = p.m.ep / 2;
  return { H: [p.ax + p.ux * s + n[0] * dec, p.ay + p.uy * s + n[1] * dec], d0: charniere === 'a' ? [p.ux, p.uy] : [-p.ux, -p.uy], n };
}
const dirPorte = (g, t) => [g.d0[0] * Math.cos(t) + g.n[0] * Math.sin(t), g.d0[1] * Math.cos(t) + g.n[1] * Math.sin(t)];
function genesPorte(p, g) {
  const noms = new Set(), tm = p.max * Math.PI / 180;
  for (const f of meubles) {
    const u = f.userData, mm = u.meuble;
    if (!f.visible || mm.libre || mm.niveau || (mm.h ?? 50) < 5 || (mm.z || 0) > 195) continue;
    const l = mm.l || MODELES[mm.modele]?.l, pp = mm.p || MODELES[mm.modele]?.p;
    if (!l || !pp) continue;
    const a = u.angle * Math.PI / 180, ex = [Math.cos(a), Math.sin(a)], ez = [Math.sin(a), -Math.cos(a)];
    test: for (let r = 6; r <= p.largeur; r += 6) for (let k = 0; k <= 27; k++) {
      const d = dirPorte(g, tm * k / 27), dx = g.H[0] + d[0] * r - u.x, dy = g.H[1] + d[1] * r - u.y;
      if (Math.abs(dx * ex[0] + dy * ex[1]) <= l / 2 && Math.abs(dx * ez[0] + dy * ez[1]) <= pp / 2) { noms.add(mm.nom || mm.id); break test; }
    }
  }
  return [...noms];
}
function majPorte(p) {
  const e = etatPorte(p), g = geomPorte(p), d = dirPorte(g, e.angle * Math.PI / 180), tm = p.max * Math.PI / 180;
  p.pivot.position.set(M(g.H[0]), 0, -M(g.H[1]));
  p.pivot.rotation.y = Math.atan2(d[1], d[0]);
  const pts = [new THREE.Vector2(M(g.H[0]), M(g.H[1]))];
  for (let k = 0; k <= 24; k++) { const dd = dirPorte(g, tm * k / 24); pts.push(new THREE.Vector2(M(g.H[0] + dd[0] * p.largeur), M(g.H[1] + dd[1] * p.largeur))); }
  const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
  geo.rotateX(-Math.PI / 2);
  p.arc.geometry.dispose();
  p.arc.geometry = geo;
  p.genes = genesPorte(p, g);
  p.arc.material = p.genes.length ? matArcGene : matArcLibre;
  if (p.vitre) { p.vitre.userData.porteOuverte = e.angle > 0; p.vitre.visible = e.angle === 0 && voirFenetres && visible(p.vitre.userData.phase); }
}
function majPortes() { for (const p of portes || []) majPorte(p); }
portes = [];
for (const m of murs) for (const o of m.ouvertures || []) {
  // (Claude, 29/12/2026) La porte dépolie de la buanderie s'ouvre aussi, avec son arc au sol (demande de Yoann).
  if (!(o.debattement || (o.type === 'porte' && (!o.vitree || o.depoli) && !o.panneau))) continue;
  const [ax, ay] = m.a, [bx, by] = m.b, lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg, N = [-uy, ux];
  const mil = o.pos + o.largeur / 2, d = m.ep / 2 + 15, px = ax + ux * mil, py = ay + uy * mil;
  const piece = s => pieces.some(q => dans(q.poly, px + N[0] * d * s, py + N[1] * d * s));
  const largeur = o.debattement || o.largeur, pivot = new THREE.Group();
  const vitree = o.type === 'baie';
  const vantail = o.depoli ? vantailGrandJour(o) : new THREE.Mesh(new THREE.BoxGeometry(M(largeur - 2), M(o.haut - 2), 0.045), vitree ? matVitre : matVantail); // JELD-WEN ou porte simple
  if (!o.depoli) vantail.position.set(M(largeur / 2), M(o.haut / 2), 0); // le vantail JELD-WEN part déjà des gonds
  if (o.depoli) relierLumiereDepoli(m, o, vantail); // (Claude, 29/12/2026) le verre s'éclaire selon ce qu'il y a derrière
  pivot.add(vantail);
  if (vitree) for (const [w, h, x, y] of [[largeur - 2, 6, largeur / 2, 3], [largeur - 2, 6, largeur / 2, o.haut - 4], [6, o.haut - 2, 4, o.haut / 2], [6, o.haut - 2, largeur - 4, o.haut / 2]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(M(w), M(h), 0.06), matMenuiserie);
    b.position.set(M(x), M(y), 0);
    pivot.add(b);
  }
  pivot.traverse(c => { c.castShadow = true; });
  pivot.userData.menuiserie = true;
  ajouter(pivot, m.phase, true);
  const arc = new THREE.Mesh(new THREE.BufferGeometry(), matArcLibre);
  arc.position.y = 0.007;
  arc.userData.menuiserie = true;
  ajouter(arc, m.phase, false);
  const p = { cle: `${m.id}@${Math.round(o.pos)}`, m, o, ax, ay, ux, uy, N, sensDefaut: piece(1) || !piece(-1) ? 1 : -1, largeur,
    max: o.ouvertureMax || (o.debattement ? 135 : 90), pivot, vantail, arc, vitre: vitresCliquables.find(v => v.userData.ouverture === o) };
  pivot.traverse(c => { c.userData.porte = p; });
  portes.push(p);
}
majPortes();
function montrerFichePorte(p) {
  const e = etatPorte(p), d = p.o.devis, ligne = (t, v) => v ? `<div><span style="color:#9fb0bf">${t}</span> ${esc(v)}</div>` : '';
  const btn = (act, lib) => `<button data-porte="${act}" style="border:0;background:#38424a;color:#fff;border-radius:999px;padding:5px 10px;margin:6px 6px 0 0;cursor:pointer;font:600 13px system-ui">${lib}</button>`;
  ficheFenetre.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(p.o.nom || 'Porte')}</b><button data-fermer style="border:0;background:#38424a;color:#fff;border-radius:999px;padding:2px 9px;cursor:pointer">✕</button></div>
    ${ligne('Vantail :', `${Math.round(p.largeur)} cm, ouverture jusqu'à ${p.max}°`)}
    <label style="display:block;margin-top:8px">Ouverture : <b data-angle>${e.angle}°</b><input data-curseur type="range" min="0" max="${p.max}" value="${e.angle}" style="width:100%;accent-color:#f2b705"></label>
    <div>${btn('fermer', 'Fermer')}${btn('ouvrir', 'Ouvrir à fond')}${btn('gonds', '⇄ Côté des gonds')}${btn('sens', '⇄ Sens d\'ouverture')}</div>
    <div data-genes style="margin-top:8px;color:${p.genes?.length ? '#ff8a80' : '#9fd3a8'}">${p.genes?.length ? `⚠ Gêne l'ouverture : ${esc(p.genes.join(', '))}` : '✓ Rien dans l\'arc d\'ouverture'}</div>
    ${d ? ligne('Devis :', `${d.entreprise} n° ${d.numero}`) + ligne('Commandé :', d.designation) + ligne('Prix :', d.prix)
      + (d.lien ? `<a href="${esc(d.lien)}" style="display:inline-block;margin-top:8px;color:#1e2429;background:#f2b705;border-radius:999px;padding:5px 12px;font-weight:600;text-decoration:none">Voir le devis</a>` : '') : ''}`;
  ficheFenetre.style.display = 'block';
  const regler = (champs, garder = true) => {
    etatPortes[p.cle] = { ...etatPorte(p), ...champs };
    majPorte(p);
    if (garder) { sauverMeubles(); montrerFichePorte(p); if (p.o.depoli) invaliderSondes(); } // porte dépolie bougée : lumière de la pièce à reprendre
    else {
      ficheFenetre.querySelector('[data-angle]').textContent = `${etatPorte(p).angle}°`;
      const g = ficheFenetre.querySelector('[data-genes]');
      g.style.color = p.genes.length ? '#ff8a80' : '#9fd3a8';
      g.textContent = p.genes.length ? `⚠ Gêne l'ouverture : ${p.genes.join(', ')}` : '✓ Rien dans l\'arc d\'ouverture';
    }
  };
  const c = ficheFenetre.querySelector('[data-curseur]');
  c.addEventListener('input', () => regler({ angle: +c.value }, false));
  c.addEventListener('change', () => { sauverMeubles(); if (p.o.depoli) invaliderSondes(); }); // idem quand on lâche le curseur
  ficheFenetre.querySelectorAll('[data-porte]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.porte, e2 = etatPorte(p);
    if (a === 'fermer') regler({ angle: 0 });
    if (a === 'ouvrir') regler({ angle: p.max });
    if (a === 'gonds') regler({ charniere: e2.charniere === 'a' ? 'b' : 'a' });
    if (a === 'sens') regler({ sens: -e2.sens });
  }));
  // (04/12) Porte-fenêtre avec volet roulant (devis Probemat) : monter / descendre le volet.
  const b = baieDe(p.o);
  if (b?.tablier) {
    const zone = document.createElement('div');
    zone.innerHTML = `<div style="margin-top:8px">Volet roulant : <b>${Math.round(etatBaie(b).volet * 100)} %</b> fermé</div>
      ${['▲ Monter|0', '▼ Descendre|1'].map(t => { const [l, v] = t.split('|'); return `<button data-volet="${v}" style="border:0;background:#38424a;color:#fff;border-radius:999px;padding:5px 10px;margin:6px 6px 0 0;cursor:pointer;font:600 13px system-ui">${l}</button>`; }).join('')}`;
    ficheFenetre.querySelector('[data-genes]').after(zone);
    zone.querySelectorAll('[data-volet]').forEach(x => x.addEventListener('click', () => { reglerBaie(b, { volet: +x.dataset.volet }); montrerFichePorte(p); }));
  }
}
{
  let depart = null;
  rendu.domElement.addEventListener('pointerdown', e => { depart = { x: e.clientX, y: e.clientY }; });
  rendu.domElement.addEventListener('pointerup', e => {
    if (!depart || Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > SEUIL_TOUCHER || modeMeubles || elec().actif || modeReserves) return;
    const r = rendu.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
    const touche = rayonMeuble.intersectObjects(portes.filter(p => p.pivot.visible).map(p => p.pivot), true)[0];
    if (touche) { e.stopImmediatePropagation(); montrerFichePorte(touche.object.userData.porte); }
  }, true);
}
// ---------- (04/12) Baies coulissantes et volets roulants (sac à dos, Probemat) ----------
// D'après les devis : une baie « Coulissant » a des vantaux qui glissent l'un derrière l'autre
// (chacun sur son rail), une menuiserie « volet roulant » a un tablier qui descend dehors.
// Toucher la vitre : fiche avec deux curseurs (ouverture, volet). Baie ouverte à plus de
// moitié : on passe à travers en visite. Mouvement animé, calculé seulement quand ça bouge.
function estCoulissant(o) { return o.type === 'baie' && !o.debattement && /coulissant/i.test(o.devis?.designation || ''); }
const aVoletRoulant = o => (o.type === 'baie' || o.type === 'fenetre') && /volet roulant/i.test(o.devis?.designation || '');
const matInvisible = new THREE.MeshBasicMaterial({ visible: false });
const matTablier = new THREE.MeshStandardMaterial({ color: '#e9e7e1', roughness: 0.55 });
const baies = [];
const baieDe = o => baies.find(b => b.o === o);
for (const m of murs) for (const o of m.ouvertures || []) {
  const coulisse = estCoulissant(o), volet = aVoletRoulant(o);
  if (!coulisse && !volet) continue;
  const [ax, ay] = m.a, [bx, by] = m.b, lg = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / lg, uy = (by - ay) / lg, N = [-uy, ux];
  const mil = o.pos + o.largeur / 2, d = m.ep / 2 + 15;
  const dedans = s => pieces.some(q => (!q.phase || !m.phase || q.phase === m.phase) && dans(q.poly, ax + ux * mil + N[0] * d * s, ay + uy * mil + N[1] * d * s));
  const dehors = dedans(1) && !dedans(-1) ? -1 : 1; // le dehors est du côté N × dehors
  const vitre = vitresCliquables.find(v => v.userData.ouverture === o);
  // Repère de la baie : x le long du mur depuis le début de l'ouverture, z = -N (comme les murs).
  const groupe = new THREE.Group();
  groupe.position.set(M(ax + ux * o.pos), 0, -M(ay + uy * o.pos));
  groupe.rotation.y = Math.atan2(by - ay, bx - ax);
  const h = o.haut - o.allege;
  const b = { cle: `baie:${m.id}@${Math.round(o.pos)}`, m, o, vitre, groupe, vantaux: [], tablier: null, t: 0, v: 0, n: 0, w: 0, obstacle: null };
  if (coulisse) {
    vitre.material = matInvisible; // la vitre d'un seul tenant reste pour le clic, les vantaux la remplacent
    vitre.castShadow = false;
    b.obstacle = obstacles.find(x => Math.abs(x.cx - vitre.position.x) < 1e-6 && Math.abs(x.cz - vitre.position.z) < 1e-6) || null;
    b.n = o.vantaux || (o.largeur >= 250 ? 3 : 2);
    b.w = o.largeur / b.n;
    for (let k = 0; k < b.n; k++) {
      const v = new THREE.Group();
      const verre = new THREE.Mesh(new THREE.BoxGeometry(M(b.w), M(h - 4), 0.012), matVitre);
      verre.position.y = M(h / 2);
      v.add(verre);
      // Cadre du vantail : 5 cm, un peu plus large que le vantail pour se recouvrir au milieu.
      for (const [l, hh, x, y] of [[b.w + 3, 5, 0, 2.5], [b.w + 3, 5, 0, h - 2.5], [5, h, -b.w / 2, h / 2], [5, h, b.w / 2, h / 2]]) {
        const barre = new THREE.Mesh(new THREE.BoxGeometry(M(l), M(hh), 0.05), matMenuiserie);
        barre.position.set(M(x), M(y), 0);
        barre.castShadow = true;
        v.add(barre);
      }
      // Un rail par vantail : 3,5 cm d'écart dans l'épaisseur.
      v.position.set(M(b.w * k + b.w / 2), M(o.allege), (k - (b.n - 1) / 2) * 0.035);
      groupe.add(v);
      b.vantaux.push(v);
    }
  }
  if (volet) {
    // Tablier : sa hauteur suit le volet (0 = ouvert, 1 = fermé), le haut reste sous le coffre.
    const geo = new THREE.BoxGeometry(M(o.largeur), M(h), 0.015);
    geo.translate(0, -M(h) / 2, 0);
    b.tablier = new THREE.Mesh(geo, matTablier);
    b.tablier.position.set(M(o.largeur / 2), M(o.haut), -dehors * (M(m.ep) / 2 + 0.03));
    b.tablier.castShadow = true;
    groupe.add(b.tablier);
  }
  groupe.userData.menuiserie = true;
  groupe.traverse(c => { c.userData.baie = b; c.receiveShadow = true; });
  ajouter(groupe, m.phase, false);
  baies.push(b);
}
const etatBaie = b => ({ ouvert: 0, volet: 0, cote: 'a', ...(etatPortes[b.cle] || {}) });
function placerBaie(b) {
  const { cote } = etatBaie(b), fixe = cote === 'a' ? 0 : b.n - 1;
  // Vantail k : glisse de (fixe - k) largeurs de vantail, ils s'empilent derrière le vantail fixe.
  b.vantaux.forEach((v, k) => { v.position.x = M(b.w * k + b.w / 2 + (fixe - k) * b.w * b.t); });
  if (b.tablier) { b.tablier.scale.y = Math.max(b.v, 0.001); b.tablier.visible = b.v > 0.005; }
  if (b.obstacle) b.obstacle.ouvert = b.t > 0.5;
}
baies.forEach(b => { const e = etatBaie(b); b.t = e.ouvert; b.v = e.volet; placerBaie(b); });
let horlogeBaies = 0;
function animerBaies() {
  // Horloge propre (et non le pas de l'image, plafonné) : même durée réelle quand l'affichage rame.
  const maintenant = performance.now(), dt = Math.min(0.5, (maintenant - (horlogeBaies || maintenant)) / 1000);
  horlogeBaies = maintenant;
  for (const b of baies) {
    const e = etatBaie(b);
    if (b.t === e.ouvert && b.v === e.volet) continue;
    const avancer = (x, cible, vitesse) => (Math.abs(cible - x) <= vitesse * dt ? cible : x + Math.sign(cible - x) * vitesse * dt);
    const voletBougeait = b.v !== e.volet;
    b.t = avancer(b.t, e.ouvert, 0.5);  // 2 s pour ouvrir à fond
    b.v = avancer(b.v, e.volet, 0.25);  // 4 s pour un volet, comme un vrai moteur
    placerBaie(b);
    if (voletBougeait && b.v === e.volet) invaliderSondes(); // la lumière de la pièce a changé
  }
  animerCuisine(dt); // (04/12) façades de la cuisine
}
function reglerBaie(b, champs) {
  etatPortes[b.cle] = { ...etatBaie(b), ...champs };
  sauverMeubles(); // enregistré avec les portes (_portes)
}
function montrerFicheBaie(b) {
  const o = b.o, d = o.devis, e = etatBaie(b), ligne = (t, v) => v ? `<div><span style="color:#9fb0bf">${t}</span> ${esc(v)}</div>` : '';
  const btn = (act, lib) => `<button data-baie="${act}" style="border:0;background:#38424a;color:#fff;border-radius:999px;padding:5px 10px;margin:6px 6px 0 0;cursor:pointer;font:600 13px system-ui">${lib}</button>`;
  const passage = Math.round(o.largeur - b.w - (b.n - 1) * b.w * (1 - e.ouvert)); // largeur libre une fois ouverte
  ficheFenetre.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(o.nom || 'Baie')}</b><button data-fermer style="border:0;background:#38424a;color:#fff;border-radius:999px;padding:2px 9px;cursor:pointer">✕</button></div>
    ${ligne('Ouverture dans la maquette :', `${Math.round(o.largeur)} × ${Math.round(o.haut - o.allege)} cm`)}
    ${b.n ? `<label style="display:block;margin-top:8px">Baie ouverte : <b>${Math.round(e.ouvert * 100)} %</b> · passage ${Math.max(0, passage)} cm<input data-curseur="ouvert" type="range" min="0" max="100" value="${Math.round(e.ouvert * 100)}" style="width:100%;accent-color:#f2b705"></label>
      <div>${btn('fermer', 'Fermer')}${btn('ouvrir', 'Ouvrir à fond')}${btn('cote', '⇄ Côté')}</div>` : ''}
    ${b.tablier ? `<label style="display:block;margin-top:8px">Volet roulant fermé à : <b>${Math.round(e.volet * 100)} %</b><input data-curseur="volet" type="range" min="0" max="100" value="${Math.round(e.volet * 100)}" style="width:100%;accent-color:#f2b705"></label>
      <div>${btn('monter', '▲ Monter')}${btn('descendre', '▼ Descendre')}</div>` : ''}
    ${d ? ligne('Devis :', `${d.entreprise} n° ${d.numero}`) + ligne('Commandé :', d.designation) + ligne('Prix :', d.prix)
      + (d.lien ? `<a href="${esc(d.lien)}" style="display:inline-block;margin-top:8px;color:#1e2429;background:#f2b705;border-radius:999px;padding:5px 12px;font-weight:600;text-decoration:none">Voir le devis</a>` : '') : ''}`;
  ficheFenetre.style.display = 'block';
  ficheFenetre.querySelectorAll('[data-curseur]').forEach(c => c.addEventListener('change', () => { reglerBaie(b, { [c.dataset.curseur]: c.value / 100 }); montrerFicheBaie(b); }));
  ficheFenetre.querySelectorAll('[data-baie]').forEach(x => x.addEventListener('click', () => {
    const a = x.dataset.baie;
    if (a === 'fermer') reglerBaie(b, { ouvert: 0 });
    if (a === 'ouvrir') reglerBaie(b, { ouvert: 1 });
    if (a === 'cote') reglerBaie(b, { cote: etatBaie(b).cote === 'a' ? 'b' : 'a' });
    if (a === 'monter') reglerBaie(b, { volet: 0 });
    if (a === 'descendre') reglerBaie(b, { volet: 1 });
    montrerFicheBaie(b);
  }));
}
// Les vantaux eux-mêmes ouvrent aussi la fiche (la vitre d'un seul tenant est derrière eux).
{
  let depart = null;
  rendu.domElement.addEventListener('pointerdown', e => { depart = { x: e.clientX, y: e.clientY }; });
  rendu.domElement.addEventListener('pointerup', e => {
    if (!depart || Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > SEUIL_TOUCHER || modeMeubles || elec().actif || modeReserves) return;
    const r = rendu.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
    const touche = rayonMeuble.intersectObjects(baies.filter(b => b.groupe.visible).map(b => b.groupe), true)[0];
    if (touche) { e.stopImmediatePropagation(); montrerFicheBaie(touche.object.userData.baie); }
  }, true);
}
window.baiesCoulissantes = { baies, regler: reglerBaie };

// ---------- (04/12) 🍳 Cuisiner pour de faux (sac à dos, Ixina) ----------
// Les ouvrants de maison.js (tiroirs, lave-vaisselle, four, portes) sont des façades posées
// devant les blocs de la cuisine. Toucher une façade (ou gâchette au casque) l'ouvre ou la
// ferme. Le panneau 🍳 dit ce qui se cogne, le passage qui reste entre le mur et l'îlot, et
// le triangle frigo / évier / plaque. Construit au chargement (une dizaine de pièces), animé
// seulement quand ça bouge.
const ouvrants = [];
// (05/12) Deux faces : le creux se touche aussi de derrière (vue d'ensemble), pour refermer.
const matCreux = new THREE.MeshBasicMaterial({ color: '#15171a', side: THREE.DoubleSide });
const matCaisson = new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.8 });
for (const o of objets.filter(x => x.type === 'ouvrant')) {
  const sens = o.face === 'ouest' ? -1 : 1;                 // vers où la façade sort (x du plan)
  const l = o.y1 - o.y0, h = o.z1 - o.z0, ep = 1.9;
  const mat = new THREE.MeshStandardMaterial({ color: o.couleur, roughness: o.genre === 'abattant' && /four/i.test(o.nom) ? 0.15 : 0.6 });
  // Creux sombre derrière la façade (visible quand elle est ouverte).
  const creux = new THREE.Mesh(new THREE.PlaneGeometry(M(l), M(h)), matCreux);
  creux.position.set(M(o.x + sens * 0.1), M(o.z0 + h / 2), -M(o.y0 + l / 2));
  creux.rotation.y = sens * Math.PI / 2;
  // Pivot : point fixe du mouvement. Façade construite dans le repère du pivot.
  const pivot = new THREE.Group(), facade = new THREE.Mesh(new THREE.BoxGeometry(M(ep), M(h), M(l)), mat);
  facade.castShadow = true;
  if (o.genre === 'tiroir') {
    pivot.position.set(M(o.x), M(o.z0), -M(o.y0 + l / 2));
    facade.position.set(M(sens * ep / 2), M(h / 2), 0);
    // Caisson du tiroir derrière la façade : fond et deux côtés, de la profondeur de la course.
    for (const [lx, ly, lz, px, py, pz] of [[o.course, 1.2, l - 4, -sens * o.course / 2, 2, 0], [o.course, h - 8, 1.2, -sens * o.course / 2, h / 2 - 2, l / 2 - 2.6], [o.course, h - 8, 1.2, -sens * o.course / 2, h / 2 - 2, -(l / 2 - 2.6)]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(M(lx), M(ly), M(lz)), matCaisson);
      p.position.set(M(px), M(py), M(pz));
      pivot.add(p);
    }
  } else if (o.genre === 'abattant') {
    pivot.position.set(M(o.x + sens * ep), M(o.z0), -M(o.y0 + l / 2)); // charnière en bas, côté extérieur
    facade.position.set(M(-sens * ep / 2), M(h / 2), 0);
  } else { // porte : charnière verticale sur un côté
    const yc = o.charniere === 'nord' ? o.y1 : o.y0;
    pivot.position.set(M(o.x + sens * ep), M(o.z0), -M(yc));
    facade.position.set(M(-sens * ep / 2), M(h / 2), M(o.charniere === 'nord' ? l / 2 : -l / 2));
  }
  pivot.add(facade);
  const groupe = new THREE.Group();
  groupe.add(creux, pivot);
  const u = { o, sens, pivot, groupe, t: 0, cible: 0 };
  groupe.userData.cuisine = true;
  groupe.traverse(c => { c.userData.ouvrant = u; c.receiveShadow = true; });
  ajouter(groupe, o.phase, false);
  ouvrants.push(u);
}
function placerOuvrant(u) {
  const { o, sens, pivot, t } = u;
  if (o.genre === 'tiroir') pivot.position.x = M(o.x + sens * o.course * t);
  else if (o.genre === 'abattant') pivot.rotation.z = -sens * (Math.PI / 2) * t; // le haut bascule vers dehors
  else pivot.rotation.y = (o.charniere === 'nord' ? 1 : -1) * sens * (Math.PI / 2) * 1.05 * t; // 95°
}
// Emprise d'un ouvrant ouvert, en cm du plan : x, y et hauteur (pour les chocs et le passage).
function emprise(u) {
  const { o, sens } = u, h = o.z1 - o.z0, l = o.y1 - o.y0;
  const sortie = o.genre === 'tiroir' ? o.course + 2 : o.genre === 'abattant' ? h + 2 : l + 2;
  const xs = [o.x, o.x + sens * sortie].sort((a, b) => a - b);
  const zs = o.genre === 'abattant' ? [o.z0 - 1, o.z0 + 3] : [o.z0, o.z1];
  return { x0: xs[0], x1: xs[1], y0: o.y0, y1: o.y1, z0: zs[0], z1: zs[1], sortie };
}
const recouvre = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.z0 < b.z1 && b.z0 < a.z1;
function bilanCuisine() {
  const ouverts = ouvrants.filter(u => u.cible > 0.5), chocs = [];
  for (let i = 0; i < ouverts.length; i++) for (let j = i + 1; j < ouverts.length; j++)
    if (recouvre(emprise(ouverts[i]), emprise(ouverts[j]))) chocs.push([ouverts[i].o.nom, ouverts[j].o.nom]);
  // Passage entre le mur et l'îlot : écart entre les deux rangées de façades, moins ce qui dépasse.
  const xOuest = Math.min(...ouvrants.filter(u => u.o.face === 'ouest').map(u => u.o.x)), xEst = Math.max(...ouvrants.filter(u => u.o.face === 'est').map(u => u.o.x));
  let passage = xOuest - xEst;
  for (const u of ouverts) {
    const e = emprise(u), en_face = ouverts.filter(v => v.o.face !== u.o.face && v.o.y0 < u.o.y1 && u.o.y0 < v.o.y1);
    passage = Math.min(passage, xOuest - xEst - e.sortie - Math.max(0, ...en_face.map(v => emprise(v).sortie)));
  }
  return { chocs, passage: Math.round(passage), ecart: Math.round(xOuest - xEst) };
}
// Triangle d'activité : frigo, évier, plaque (centres, en cm du plan).
function triangleCuisine() {
  const centre = r => r && [r.x + (r.l || 0) / 2, r.y + (r.p || 0) / 2];
  const frigo = ouvrants.find(u => /frigo/i.test(u.o.nom))?.o;
  const points = { frigo: frigo && [frigo.x, (frigo.y0 + frigo.y1) / 2], evier: centre(objets.find(x => /bac de l'évier/i.test(x.nom || ''))), plaque: centre(objets.find(x => /^plaque/i.test(x.nom || ''))) };
  if (!points.frigo || !points.evier || !points.plaque) return null;
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / 100;
  const cotes = [['Frigo → évier', d(points.frigo, points.evier)], ['Évier → plaque', d(points.evier, points.plaque)], ['Plaque → frigo', d(points.plaque, points.frigo)]];
  return { points, cotes, total: cotes.reduce((s, [, v]) => s + v, 0) };
}
let traitTriangle = null;
function montrerTriangle(voir) {
  const tri = triangleCuisine();
  if (!tri) return;
  if (!traitTriangle) {
    const p = [tri.points.frigo, tri.points.evier, tri.points.plaque, tri.points.frigo].map(([x, y]) => new THREE.Vector3(M(x), 0.02, -M(y)));
    traitTriangle = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: '#f2b705', depthTest: false }));
    traitTriangle.renderOrder = 3;
    scene.add(traitTriangle);
  }
  traitTriangle.visible = voir;
}
function animerCuisine(dt) {
  for (const u of ouvrants) {
    if (u.t === u.cible) continue;
    u.t = Math.abs(u.cible - u.t) <= dt * 1.6 ? u.cible : u.t + Math.sign(u.cible - u.t) * dt * 1.6; // 0,6 s
    placerOuvrant(u);
  }
}
const panneauCuisine = document.createElement('div');
panneauCuisine.style.cssText = 'position:fixed;right:12px;top:calc(110px + env(safe-area-inset-top));z-index:6;display:none;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 220px);overflow:auto;box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:10px 12px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
panneauCuisine.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
document.body.append(panneauCuisine);
function majPanneauCuisine() {
  if (panneauCuisine.style.display === 'none') return;
  const b = bilanCuisine(), tri = triangleCuisine(), f = v => v.toFixed(2).replace('.', ',');
  const puce = (u, i) => `<button data-ouvrant="${i}" style="border:0;border-radius:999px;padding:6px 10px;margin:4px 4px 0 0;cursor:pointer;font:600 13px system-ui;background:${u.cible ? '#f2b705' : '#38424a'};color:${u.cible ? '#1e2429' : '#fff'}">${esc(u.o.nom)}</button>`;
  panneauCuisine.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b>🍳 Cuisine</b>
      <span><button data-tout="1" style="border:0;border-radius:999px;padding:4px 9px;cursor:pointer;background:#38424a;color:#fff">Tout ouvrir</button>
      <button data-tout="0" style="border:0;border-radius:999px;padding:4px 9px;cursor:pointer;background:#38424a;color:#fff">Tout fermer</button></span></div>
    <div style="margin-top:6px">${ouvrants.map(puce).join('')}</div>
    <div style="margin-top:8px;color:${b.chocs.length ? '#ff8a80' : '#9fd3a8'}">${b.chocs.length ? b.chocs.map(([a, c]) => `⚠ ${esc(a)} et ${esc(c)} se cognent`).join('<br>') : '✓ Rien ne se cogne'}</div>
    <div style="margin-top:4px;color:${b.passage < 60 ? '#ff8a80' : '#9fd3a8'}">Passage mur / îlot : ${b.passage < 0 ? `0 cm (les façades se chevauchent de ${-b.passage} cm)` : `${b.passage} cm`}${b.passage < b.ecart ? ` (${b.ecart} cm tout fermé)` : ''}${b.passage < 60 ? ' : on ne passe plus' : ''}</div>
    ${tri ? `<div style="margin-top:8px;border-top:1px solid #2d363d;padding-top:6px"><b>Triangle d'activité</b> <span style="font-size:12px;color:#aab4bc">(conseillé : 1,2 à 2,7 m par côté, 4 à 7,9 m en tout)</span>
      ${tri.cotes.map(([n, v]) => `<div style="color:${v < 1.2 || v > 2.7 ? '#ffb86b' : '#fff'}">${n} : ${f(v)} m</div>`).join('')}<div>Total : <b>${f(tri.total)} m</b></div></div>` : ''}`;
}
function basculerOuvrant(u, cible = u.cible ? 0 : 1) { u.cible = cible; majPanneauCuisine(); }
panneauCuisine.addEventListener('click', e => {
  const i = e.target.closest('[data-ouvrant]')?.dataset.ouvrant, tout = e.target.closest('[data-tout]')?.dataset.tout;
  if (i !== undefined) basculerOuvrant(ouvrants[+i]);
  if (tout !== undefined) { ouvrants.forEach(u => { u.cible = +tout; }); majPanneauCuisine(); }
});
const boutonCuisine = document.createElement('button');
boutonCuisine.id = 'cuisine-ouvrants';
boutonCuisine.setAttribute('aria-pressed', 'false');
boutonCuisine.textContent = '🍳 Cuisine';
// Le bouton 📅 Frise est créé plus bas dans le fichier : on se range après lui une fois tout lu.
setTimeout(() => (document.getElementById('frise') || document.getElementById('reserves'))?.after(boutonCuisine), 0);
boutonCuisine.addEventListener('click', () => {
  const ouvert = boutonCuisine.getAttribute('aria-pressed') !== 'true';
  boutonCuisine.setAttribute('aria-pressed', String(ouvert));
  panneauCuisine.style.display = ouvert ? 'block' : 'none';
  montrerTriangle(ouvert);
  majPanneauCuisine();
});
// Toucher une façade de la cuisine : elle s'ouvre ou se ferme.
{
  let depart = null;
  rendu.domElement.addEventListener('pointerdown', e => { depart = { x: e.clientX, y: e.clientY }; });
  rendu.domElement.addEventListener('pointerup', e => {
    if (!depart || Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > SEUIL_TOUCHER || modeMeubles || elec().actif || modeReserves) return;
    const r = rendu.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
    // (05/12) Façade ou creux du meuble : toucher au même endroit referme ce qu'on vient d'ouvrir.
    const touche = rayonMeuble.intersectObjects(ouvrants.filter(u => u.groupe.visible).map(u => u.groupe), true)[0];
    if (touche) { e.stopImmediatePropagation(); basculerOuvrant(touche.object.userData.ouvrant); }
  }, true);
}
window.cuisineOuvrants = { ouvrants, basculer: basculerOuvrant, bilan: bilanCuisine, triangle: triangleCuisine };
// Barre de boutons qui défile : fondu à droite tant qu'il reste des boutons cachés ; la molette
// fait aussi défiler la barre sur ordinateur.
{
  const barre = document.querySelector('.barre');
  const majSuite = () => barre && barre.classList.toggle('suite', barre.scrollLeft + barre.clientWidth < barre.scrollWidth - 4);
  barre?.addEventListener('scroll', majSuite, { passive: true });
  barre?.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { barre.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  addEventListener('resize', majSuite);
  setTimeout(majSuite, 0);
  setTimeout(majReserve, 0); // bouton Réserve visible dès le chargement
  setTimeout(majCouleurVaisselier, 0); // couleur de la banquette, une fois tout chargé
}
// Un toucher sans glisser (pour ne pas gêner la rotation de la vue ni le regard en visite).
let departElec = null;
rendu.domElement.addEventListener('pointerdown', e => { departElec = { x: e.clientX, y: e.clientY }; });
rendu.domElement.addEventListener('pointerup', e => {
  const s = elec();
  if (!s.actif || !departElec || Math.hypot(e.clientX - departElec.x, e.clientY - departElec.y) > SEUIL_TOUCHER) return;
  const r = rendu.domElement.getBoundingClientRect();
  pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
  const prise = rayonMeuble.intersectObjects(s.groupe.children.filter(g => g.visible), true)[0];
  if (prise) {
    let g = prise.object;
    while (!g.userData.point) g = g.parent;
    s.choisi = s.choisi === g.userData.point ? null : g.userData.point;
    majElec();
    return;
  }
  // Point lumineux au plafond : on touche le sol de la pièce, il se pose au plafond au-dessus.
  if (TYPES_ELEC[s.type].plafond) {
    // (05/12) En visite, l'étage où l'on marche ; en vue d'ensemble, l'étage affiché.
    const niv = (mode === 'visite' ? joueur.niveau : voirEtage) ? 1 : 0, sol = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(niv ? BASE_ETAGE : 0)), v = new THREE.Vector3();
    if (!rayonMeuble.ray.intersectPlane(sol, v)) return;
    const p = { id: 'e' + Date.now().toString(36), type: s.type, etat: s.etat || (phase === 'apres' ? 'nouveau' : 'existant'),
      x: Math.round(v.x * 1000) / 10, y: Math.round(-v.z * 1000) / 10, z: TYPES_ELEC[s.type].z, a: 0, niv };
    s.points.push(p); dessinerPoint(p); s.choisi = null; sauverElec(); majElec();
    return;
  }
  const mur = rayonMeuble.intersectObjects(piecesDeMur.filter(m => m.visible), false)[0];
  if (!mur?.face) { if (s.choisi) { s.choisi = null; majElec(); } return; }
  const n = mur.face.normal.clone().transformDirection(mur.object.matrixWorld);
  if (Math.abs(n.y) > 0.3) return; // dessus d'un mur coupé : pas une face verticale
  n.y = 0; n.normalize();
  const t = TYPES_ELEC[s.type], niv = mur.object.userData.niveau === 1 ? 1 : 0;
  const p = {
    id: 'e' + Date.now().toString(36), type: s.type, etat: s.etat || (phase === 'apres' ? 'nouveau' : 'existant'),
    x: Math.round((mur.point.x + n.x * 0.006) * 1000) / 10, y: Math.round(-(mur.point.z + n.z * 0.006) * 1000) / 10,
    z: t.z, a: Math.round(Math.atan2(n.x, n.z) * 1000) / 1000, niv,
  };
  s.points.push(p);
  dessinerPoint(p);
  s.choisi = null;
  sauverElec();
  majElec();
});

// ---------- (04/12) 📍 Réserves de chantier (sac à dos du chef de chantier) ----------
// Une punaise posée sur un mur, un sol ou un meuble = un point « à vérifier » pour un artisan.
// Écran : bouton 📍 Réserves, toucher pour poser, toucher une punaise pour l'écrire, la lever
// (verte) ou l'effacer ; liste par artisan. Casque : outil 📍 du sac à dos, gâchette = poser
// (ou lever / rouvrir une punaise visée), A/B = artisan suivant.
// Enregistré pour le foyer (ligne « reserves », fusion par punaise dans l'appli), sinon le navigateur.
// Réserve : { id, x, y, z (m, monde), nx, ny, nz (direction de la punaise), artisan, texte,
// etat: 'ouverte' | 'levee', date, maj (horodatage), supprime? }
const ARTISANS = ['Josse', 'CBP Perrais', 'Moinard', 'Probemat', 'Chedotal', 'Levraud', 'Murs Sols Création', 'Ixina', 'Nous'];
let modeReserves = false;
const reserves = { liste: [], groupe: new THREE.Group(), artisan: 'Josse', choisie: null, meshes: new Map() };
scene.add(reserves.groupe);
{
  let d = window.MAISON_RESERVES;
  if (!d) try { d = JSON.parse(localStorage.getItem('maquette-reserves') || 'null'); } catch { d = null; }
  reserves.liste = Array.isArray(d?.liste) ? d.liste : [];
}
// Formes partagées par toutes les punaises (une seule géométrie, deux matières).
const formeTete = new THREE.SphereGeometry(0.025, 14, 10), formeTige = new THREE.CylinderGeometry(0.004, 0.004, 0.07, 6);
const matPunaise = { ouverte: new THREE.MeshStandardMaterial({ color: '#e0322a', emissive: '#5a0a06' }), levee: new THREE.MeshStandardMaterial({ color: '#2ea043', emissive: '#0b3a14' }) };
const matTige = new THREE.MeshStandardMaterial({ color: '#c9c9c9', metalness: 0.6, roughness: 0.4 });
const visibles = () => reserves.liste.filter(r => !r.supprime);
function dessinerPunaise(r) {
  const ancien = reserves.meshes.get(r.id);
  if (ancien) reserves.groupe.remove(ancien);
  if (r.supprime) { reserves.meshes.delete(r.id); return; }
  const g = new THREE.Group();
  const tige = new THREE.Mesh(formeTige, matTige); tige.position.y = 0.035;
  const tete = new THREE.Mesh(formeTete, matPunaise[r.etat] || matPunaise.ouverte); tete.position.y = 0.07;
  g.add(tige, tete);
  // Numéro au-dessus de la tête (petite étiquette toujours face au regard).
  const n = visibles().indexOf(r) + 1, c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = r.etat === 'levee' ? '#2ea043' : '#e0322a'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 34px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  // Taille fixe à l'écran (sizeAttenuation coupé) : le numéro se voit aussi en vue d'ensemble.
  const numero = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false })); numero.scale.setScalar(0.035); numero.position.y = 0.13; numero.renderOrder = 22;
  g.add(numero);
  g.position.set(r.x, r.y, r.z);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(r.nx, r.ny, r.nz).normalize());
  g.scale.setScalar(reserves.choisie === r ? 1.5 : 1);
  g.userData.reserve = r;
  reserves.groupe.add(g);
  reserves.meshes.set(r.id, g);
}
const redessinerReserves = () => { for (const r of reserves.liste) dessinerPunaise(r); majPanneauReserves(); };
function sauverReserves() {
  clearTimeout(sauverReserves.t);
  sauverReserves.t = setTimeout(async () => {
    try {
      if (window.MAISON_SAUVER_RESERVES) {
        const fusion = await window.MAISON_SAUVER_RESERVES({ liste: reserves.liste });
        // L'appli renvoie la liste fusionnée (punaises posées ailleurs comprises).
        if (fusion?.liste) {
          const idChoisie = reserves.choisie?.id;
          reserves.liste = fusion.liste;
          reserves.choisie = reserves.liste.find(r => r.id === idChoisie) || null;
          // Ne pas effacer le texte en cours de frappe : on ne redessine que les punaises.
          for (const r of reserves.liste) dessinerPunaise(r);
        }
      } else localStorage.setItem('maquette-reserves', JSON.stringify({ liste: reserves.liste }));
    } catch (err) { console.warn('Réserves non enregistrées', err); }
  }, 400);
}
// Pose une punaise au point touché (h : résultat d'un lancer de rayon).
function poserReserve(h) {
  const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  const r = { id: 'r' + Date.now().toString(36), x: +h.point.x.toFixed(3), y: +h.point.y.toFixed(3), z: +h.point.z.toFixed(3),
    nx: +n.x.toFixed(3), ny: +n.y.toFixed(3), nz: +n.z.toFixed(3), artisan: reserves.artisan, texte: '', etat: 'ouverte',
    date: new Date().toISOString().slice(0, 10), maj: Date.now() };
  reserves.liste.push(r);
  reserves.choisie = r;
  redessinerReserves();
  sauverReserves();
  return r;
}
function modifierReserve(r, changement) {
  Object.assign(r, changement, { maj: Date.now() });
  redessinerReserves();
  sauverReserves();
}
const reserveDe = o => { while (o && !o.userData.reserve) o = o.parent; return o?.userData.reserve || null; };
// Pièce de la punaise (pour la liste).
const pieceDeReserve = r => {
  const x = r.x * 100, y = -r.z * 100, etg = r.y > BASE_ETAGE - 0.1 && etage;
  return (etg ? piecesEtage : pieces).find(q => (!q.phase || q.phase === phase) && dans(q.poly, x, y))?.nom || 'Dehors';
};
function panneauReserves() {
  if (panneauReserves.el) return panneauReserves.el;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;right:12px;top:var(--haut-reserve,110px);z-index:6;display:none;width:min(340px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#1e2429;color:#fff;border-radius:14px;padding:10px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
  el.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
  document.body.append(el);
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const r = reserves.choisie;
    if (b.dataset.artisan) { if (r) modifierReserve(r, { artisan: b.dataset.artisan }); else reserves.artisan = b.dataset.artisan; }
    if (b.dataset.act === 'lever' && r) modifierReserve(r, { etat: r.etat === 'levee' ? 'ouverte' : 'levee' });
    if (b.dataset.act === 'effacer' && r) { reserves.choisie = null; modifierReserve(r, { supprime: true }); }
    if (b.dataset.act === 'ok') reserves.choisie = null;
    if (b.dataset.choisir) reserves.choisie = reserves.liste.find(x => x.id === b.dataset.choisir) || null;
    redessinerReserves();
  });
  // Texte de la réserve : enregistré pendant la frappe (sans fenêtre qui bloque la page).
  el.addEventListener('input', e => { if (e.target.dataset.texte !== undefined && reserves.choisie) { reserves.choisie.texte = e.target.value; reserves.choisie.maj = Date.now(); sauverReserves(); } });
  return (panneauReserves.el = el);
}
function majPanneauReserves() {
  const el = panneauReserves();
  el.style.display = modeReserves ? 'block' : 'none';
  if (!modeReserves) return;
  const barre = document.querySelector('.barre');
  if (barre) document.body.style.setProperty('--haut-reserve', `${Math.round(barre.getBoundingClientRect().bottom) + 8}px`);
  const bouton = (attr, val, lib, actif, couleur) => `<button data-${attr}="${esc(val)}" style="font:600 13px system-ui;border:0;border-radius:999px;padding:6px 10px;margin:3px 3px 0 0;cursor:pointer;background:${actif ? (couleur || '#f5b800') : '#38424a'};color:${actif && !couleur ? '#1e2429' : '#fff'}">${lib}</button>`;
  const r = reserves.choisie, liste = visibles();
  let html = '<b>📍 Réserves de chantier</b>';
  if (r) {
    html += `<p style="margin:8px 0 4px">N° ${liste.indexOf(r) + 1} · ${esc(pieceDeReserve(r))} · ${esc(r.date)}</p>` +
      `<textarea data-texte rows="3" placeholder="Ce qu'il faut vérifier…" style="width:100%;box-sizing:border-box;border-radius:10px;border:0;padding:8px;font:14px system-ui">${esc(r.texte)}</textarea>` +
      '<div>' + ARTISANS.map(a => bouton('artisan', a, a, r.artisan === a)).join('') + '</div>' +
      `<div>${bouton('act', 'lever', r.etat === 'levee' ? '↺ Rouvrir' : '✅ Levée', false)}${bouton('act', 'effacer', 'Effacer')}${bouton('act', 'ok', 'OK', true)}</div>`;
  } else {
    html += '<div style="margin-top:6px;color:#aab;font-size:12px">Artisan des prochaines punaises :</div><div>' + ARTISANS.map(a => bouton('artisan', a, a, reserves.artisan === a)).join('') + '</div>' +
      '<p style="margin:8px 0 0;color:#aab;font-size:12px">Touche un mur, un sol ou un meuble pour poser une punaise. Touche une punaise pour l\'écrire ou la lever.</p>';
  }
  // Liste par artisan : ouvertes d'abord ; un toucher choisit la punaise.
  const parArtisan = {};
  for (const x of liste) (parArtisan[x.artisan] ||= []).push(x);
  const ouvertes = liste.filter(x => x.etat !== 'levee').length;
  html += `<p style="margin:10px 0 4px"><b>${ouvertes}</b> à vérifier · ${liste.length - ouvertes} levée(s)</p>`;
  for (const [a, xs] of Object.entries(parArtisan)) {
    html += `<div style="margin-top:6px;color:#f5d36b">${esc(a)}</div>` + xs.sort((p, q) => (p.etat === 'levee') - (q.etat === 'levee')).map(x =>
      `<button data-choisir="${x.id}" style="display:block;width:100%;text-align:left;border:0;border-radius:8px;margin-top:3px;padding:5px 8px;cursor:pointer;background:${x === r ? '#4a5560' : '#2a3238'};color:#fff;font:13px system-ui">${x.etat === 'levee' ? '✅' : '📍'} ${liste.indexOf(x) + 1}. ${esc(pieceDeReserve(x))}${x.texte ? ' — ' + esc(x.texte) : ''}</button>`).join('');
  }
  el.innerHTML = html;
}
const boutonReserves = document.createElement('button');
boutonReserves.id = 'reserves';
boutonReserves.setAttribute('aria-pressed', 'false');
boutonReserves.textContent = '📍 Réserves';
boutonElec.after(boutonReserves);
boutonReserves.addEventListener('click', () => {
  modeReserves = !modeReserves;
  boutonReserves.setAttribute('aria-pressed', String(modeReserves));
  if (modeReserves && modeMeubles) document.getElementById('meubles').click();
  if (modeReserves && elec().actif) boutonElec.click();
  if (!modeReserves) reserves.choisie = null;
  redessinerReserves();
});
// Les modes Meubles et ⚡ ferment le mode Réserves.
for (const b of [document.getElementById('meubles'), boutonElec]) b?.addEventListener('click', () => {
  if (modeReserves && (modeMeubles || elec().actif)) boutonReserves.click();
});
{
  let departReserve = null;
  rendu.domElement.addEventListener('pointerdown', e => { departReserve = { x: e.clientX, y: e.clientY }; });
  rendu.domElement.addEventListener('pointerup', e => {
    if (!modeReserves || !departReserve || Math.hypot(e.clientX - departReserve.x, e.clientY - departReserve.y) > SEUIL_TOUCHER) return;
    const r = rendu.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
    const surPunaise = rayonMeuble.intersectObjects(reserves.groupe.children, true).find(h => !h.object.isSprite);
    if (surPunaise) { const x = reserveDe(surPunaise.object); reserves.choisie = reserves.choisie === x ? null : x; redessinerReserves(); return; }
    const h = rayonMeuble.intersectObjects(scene.children, true).find(h => estVuEcran(h.object) && !h.object.isSprite && !h.object.isLine && !reserveDe(h.object) && !h.object.userData.outilVR);
    if (h) poserReserve(h);
  });
}
const estVuEcran = o => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
setTimeout(redessinerReserves, 0);

const versSol = e => {
  const r = rendu.domElement.getBoundingClientRect();
  pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  rayonMeuble.setFromCamera(pointeur, camEnsemble);
};
// Phase capture : on passe avant les commandes de la caméra quand on attrape un meuble.
rendu.domElement.addEventListener('pointerdown', e => {
  if (!modeMeubles || mode !== 'ensemble') return;
  versSol(e);
  // Les meubles fixes (poêle) ne s'attrapent pas. Sous le doigt, on prend le plus petit meuble
  // touché (la chaise glissée sous la table plutôt que la table, un objet plutôt que le tapis) ;
  // « ⇄ Autre » dans la barre passe aux autres meubles du même endroit (18/11).
  const pile = [];
  for (const h of rayonMeuble.intersectObjects(meubles.filter(g => g.visible && !g.userData.meuble.fixe), true)) {
    let m = h.object;
    while (!meubles.includes(m)) m = m.parent;
    if (!pile.includes(m)) pile.push(m);
  }
  if (!pile.length) { choisirMeuble(null); return; }
  const aire = m => { const o = m.userData.meuble; return (o.l || MODELES[o.modele]?.l || 100) * (o.p || MODELES[o.modele]?.p || 100) * (o.libre ? 1000 : 1); };
  pileMeubles = [...pile].sort((a, b) => aire(a) - aire(b));
  const g = pileMeubles[0];
  choisirMeuble(g);
  solPlan.constant = -g.position.y; // glisse au niveau du meuble (RDC ou étage)
  rayonMeuble.ray.intersectPlane(solPlan, surSol);
  glisse = { id: e.pointerId, dx: g.position.x - surSol.x, dz: g.position.z - surSol.z };
  orbite.enabled = false;
  rendu.domElement.setPointerCapture(e.pointerId);
  e.stopImmediatePropagation();
}, true);
rendu.domElement.addEventListener('pointermove', e => {
  if (!glisse || e.pointerId !== glisse.id) return;
  versSol(e);
  if (!rayonMeuble.ray.intersectPlane(solPlan, surSol)) return;
  bougerMeuble(meubleChoisi, (surSol.x + glisse.dx) * 100, -(surSol.z + glisse.dz) * 100, meubleChoisi.userData.angle);
  cadre.setFromObject(meubleChoisi);
  e.stopImmediatePropagation();
}, true);
const finGlisse = e => {
  if (!glisse || e.pointerId !== glisse.id) return;
  glisse = null;
  orbite.enabled = mode === 'ensemble';
  const cale = caleBanquettesMur();
  if ((caleTableBanquette() || cale) && meubleChoisi) cadre.setFromObject(meubleChoisi);
  sauverMeubles();
};
rendu.domElement.addEventListener('pointerup', finGlisse, true);
rendu.domElement.addEventListener('pointercancel', finGlisse, true);document.getElementById('etage')?.addEventListener('click', () => {
  voirEtage = !voirEtage;
  document.getElementById('etage').setAttribute('aria-pressed', String(voirEtage));
  appliquerPhase();
});
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => changerMode(b.dataset.mode));
document.querySelectorAll('[data-phase]').forEach(b => b.onclick = () => {
  phase = b.dataset.phase;
  choisirMeuble(null); // le meuble choisi n'est plus au même endroit dans l'autre phase
  document.querySelectorAll('[data-phase]').forEach(x => x.setAttribute('aria-pressed', x === b));
  appliquerPhase();
});

// (Claude, 16/12/2026) Vue de visite fixée par l'adresse : #visite=x,y,regardX,regardY (cm du plan).
// Sert à refaire à l'identique les vues intérieures demandées par Yoann (extension → arche, salon →
// extension) : on se place en (x, y) à hauteur d'yeux et on regarde vers (regardX, regardY).
const visiteDemandee = /^#visite=([-\d.,]+)/.exec(location.hash); // lit l'adresse une seule fois
if (visiteDemandee) setTimeout(() => {
  const [x, y, regardX, regardY, inclinaison = 0] = visiteDemandee[1].split(',').map(Number); // les nombres de l'adresse
  joueur.x = M(x); joueur.z = -M(y); // position (le plan a y vers le nord, la 3D z vers le sud)
  joueur.lacet = Math.atan2(-(regardX - x), regardY - y); // lacet 0 = regard vers le nord
  joueur.tangage = inclinaison * Math.PI / 180; // (Claude, 16/12/2026) 5e nombre facultatif : regard levé, en degrés (voir le plafond)
  changerMode('visite'); // passe en visite, plafonds compris
  // (Claude, 16/12/2026) « &plafond=2 » : choix n° 2 du sélecteur « 🎨 Plafond cuisine » (les 3 courbes),
  // pour faire une image de chaque proposition sans toucher au choix enregistré du foyer.
  const plafondDemande = /plafond=(\d+)/.exec(location.hash); // numéro demandé dans l'adresse
  if (plafondDemande) appliquerPlafond(choixPlafond()?.liste[Number(plafondDemande[1]) - 1]?.nom); // 1 = premier choix
  // (Claude, 16/12/2026) « &avant » : la maison avant travaux, pour comparer aux vues « après » (Yoann).
  if (location.hash.includes('&avant')) document.querySelector('[data-phase="avant"]')?.click(); // comme un clic sur « Avant »
  // « #visite=…&photo » : on cache boutons et étiquettes, pour une image propre à transmettre
  if (location.hash.includes('photo')) {
    for (const element of document.body.children) if (!element.contains(rendu.domElement)) element.style.visibility = 'hidden'; // tout sauf la vue 3D
    matArcLibre.visible = matArcGene.visible = false; // pas d'arcs orange d'ouverture des portes au sol
  }
  // (Claude, 16/12/2026) « &sansmeubles » : pièces vides (meubles et cuisine Ixina cachés), plus parlant
  // pour le maître d'œuvre (demande de Yoann) ; on passe par les boutons, comme un clic à la main.
  if (location.hash.includes('sansmeubles')) {
    if (voirMeubles) document.getElementById('voir-meubles')?.click(); // cache les meubles
    if (voirCuisine) boutonVoirCuisine.click(); // cache la cuisine Ixina
  }
  // (Claude, 16/12/2026) « &sanspeinture » : teintes actuelles seulement. La peinture verte est du projet
  // (Yoann : « reste sur les teintes existantes », pour le maître d'œuvre) : murs repeints remis à la
  // couleur de base de la pièce, zone verte du plafond cachée.
  if (location.hash.includes('sanspeinture')) {
    for (const couchePeinte of couchesPeintes) { // chaque mur peint d'une autre couleur que la pièce
      if (couchePeinte.base) couchePeinte.mesh.material = materiauPeinture(couchePeinte.base); // couleur de base de la pièce
      else couchePeinte.mesh.visible = false; // pas de couleur de base : on montre le mur nu
    }
    for (const plafondPeint of plafonds) if (plafondPeint.userData.peint) plafondPeint.material.visible = false; // plafond vert caché
  }
}, 1500); // une fois la maquette construite

function changerMode(m) {
  mode = m;
  choisirMeuble(null);
  document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', x.dataset.mode === m));
  document.body.classList.toggle('visite', m === 'visite');
  orbite.enabled = m === 'ensemble';
  document.getElementById('piece').hidden = m !== 'visite';
  document.getElementById('aide').textContent = m === 'visite'
    ? (tactile ? 'Joystick pour marcher, glisser ailleurs pour regarder.' : 'ZQSD ou flèches pour marcher, glisser pour regarder.')
    : 'Glisser pour tourner, molette ou pincer pour zoomer.';
  appliquerPhase();
}

const yeux = document.getElementById('yeux');
yeux.oninput = () => {
  joueur.yeux = yeux.value / 100;
  document.getElementById('yeux-val').textContent = joueur.yeux.toFixed(2).replace('.', ',') + ' m';
};

// ---------- Commandes de la visite ----------

const touches = new Set();
addEventListener('keydown', e => touches.add(e.key.toLowerCase()));
addEventListener('keyup', e => touches.delete(e.key.toLowerCase()));

// Regard : glisser sur la scène (hors joystick).
let regard = null;
rendu.domElement.addEventListener('pointerdown', e => {
  if (mode !== 'visite') return;
  regard = { id: e.pointerId, x: e.clientX, y: e.clientY };
  rendu.domElement.setPointerCapture(e.pointerId);
});
rendu.domElement.addEventListener('pointermove', e => {
  if (!regard || e.pointerId !== regard.id) return;
  joueur.lacet -= (e.clientX - regard.x) * 0.005;
  joueur.tangage = Math.max(-1.2, Math.min(1.2, joueur.tangage - (e.clientY - regard.y) * 0.005));
  regard.x = e.clientX;
  regard.y = e.clientY;
});
const finRegard = e => { if (regard && e.pointerId === regard.id) regard = null; };
rendu.domElement.addEventListener('pointerup', finRegard);
rendu.domElement.addEventListener('pointercancel', finRegard);

// Joystick : vecteur de marche entre -1 et 1.
const joy = document.getElementById('joystick');
const bouton = joy.querySelector('i');
const marche = { x: 0, y: 0 };
let joyId = null;
const majJoy = e => {
  const r = joy.getBoundingClientRect();
  let dx = (e.clientX - r.left - r.width / 2) / (r.width / 2);
  let dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const n = Math.hypot(dx, dy);
  if (n > 1) { dx /= n; dy /= n; }
  marche.x = dx;
  marche.y = dy;
  bouton.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
};
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); majJoy(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) majJoy(e); });
const finJoy = e => {
  if (e.pointerId !== joyId) return;
  joyId = null;
  marche.x = marche.y = 0;
  bouton.style.transform = '';
};
joy.addEventListener('pointerup', finJoy);
joy.addEventListener('pointercancel', finJoy);

// Collisions : le joueur est un cercle qu'on repousse hors des murs.
const RAYON = 0.22;
function collisions() {
  for (let passe = 0; passe < 3; passe++) {
    for (const o of obstacles) {
      if (o.range || o.ouvert || !visible(o.phase) || (o.niveau || 0) !== joueur.niveau) continue; // (04/12) ouvert : baie coulissante ouverte
      if (o.cuisineIxina && !voirCuisine) continue; // (Claude, 16/12/2026) cuisine cachée : on passe au travers
      // Repère local de l'obstacle (axe du mur : angle autour de Y, Z inversé).
      const dx = joueur.x - o.cx, dz = joueur.z - o.cz;
      const c = Math.cos(o.angle), s = Math.sin(o.angle);
      const lu = dx * c - dz * s, ln = -dx * s - dz * c;
      const pu = Math.max(-o.hl, Math.min(o.hl, lu)), pn = Math.max(-o.he, Math.min(o.he, ln));
      const du = lu - pu, dn = ln - pn;
      const d = Math.hypot(du, dn);
      if (d >= RAYON) continue;
      let nu, nn, pousse;
      if (d > 1e-6) { nu = du / d; nn = dn / d; pousse = RAYON - d; } else {
        // Centre à l'intérieur : sortir par le côté le plus proche.
        const fu = o.hl - Math.abs(lu), fn = o.he - Math.abs(ln);
        if (fu < fn) { nu = Math.sign(lu) || 1; nn = 0; pousse = fu + RAYON; } else { nu = 0; nn = Math.sign(ln) || 1; pousse = fn + RAYON; }
      }
      joueur.x += (nu * c - nn * s) * pousse;
      joueur.z += (-nu * s - nn * c) * pousse;
    }
  }
}

function dans(poly, x, y) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

// Pièce où se trouve le joueur, au niveau où il est.
function pieceDuJoueur() {
  const liste = joueur.niveau === 1 ? piecesEtage : pieces;
  return liste.find(p => visible(p.phase) && dans(p.poly, joueur.x * 100, -joueur.z * 100));
}

// (02/12) Contrôle depuis la console : placer le joueur (x, y en cm sur le plan, lacet en radians).
// yeux (facultatif) : hauteur des yeux en mètres, pour regarder un objet de près (1,70 par défaut).
window.placerJoueur = (x, y, lacet = joueur.lacet, tangage = 0, yeux = joueur.yeux) => Object.assign(joueur, { x: M(x), z: -M(y), lacet, tangage, yeux });
const affichePiece = document.getElementById('piece');
let pieceCourante = '';
function majVisite(dt) {
  let av = 0, cote = 0;
  if (touches.has('z') || touches.has('w') || touches.has('arrowup')) av += 1;
  if (touches.has('s') || touches.has('arrowdown')) av -= 1;
  if (touches.has('q') || touches.has('a')) cote -= 1;
  if (touches.has('d')) cote += 1;
  if (touches.has('arrowleft')) joueur.lacet += 1.8 * dt;
  if (touches.has('arrowright')) joueur.lacet -= 1.8 * dt;
  av -= marche.y;
  cote += marche.x;
  const vitesse = 1.4 * dt;
  const fx = -Math.sin(joueur.lacet), fz = -Math.cos(joueur.lacet);
  const ancien = { x: joueur.x, z: joueur.z };
  joueur.x += (fx * av - fz * cote) * vitesse;
  joueur.z += (fz * av + fx * cote) * vitesse;
  collisions();
  // Hauteur du sol sous les pieds : marches dans la cage d'escalier, plancher de
  // l'étage une fois en haut, sol du RDC sinon. Une marche de plus de 45 cm (bord de
  // la trémie, côté de l'escalier) arrête le pas.
  const px = joueur.x * 100, py = -joueur.z * 100, marcheSous = hauteurEscalier(px, py);
  let sol = marcheSous ?? (joueur.alt > 1.35 ? (piecesEtage.some(p => dans(p.poly, px, py)) ? BASE_ETAGE : null) : 0);
  if (sol === null || Math.abs(sol - joueur.alt) > 0.45) { joueur.x = ancien.x; joueur.z = ancien.z; sol = joueur.alt; }
  joueur.alt += (sol - joueur.alt) * Math.min(1, dt * 12); // montée douce
  joueur.niveau = joueur.alt > 1.35 ? 1 : 0;
  camVisite.position.set(joueur.x, joueur.alt + joueur.yeux, joueur.z);
  camVisite.rotation.set(joueur.tangage, joueur.lacet, 0, 'YXZ');
  lumiereInterieure.position.set(joueur.x, joueur.alt + H - 0.1, joueur.z);
  const ici = pieceDuJoueur();
  const nom = ici ? ici.nom : hauteurEscalier(joueur.x * 100, -joueur.z * 100) !== null ? 'Escalier' : 'Dehors';
  if (nom !== pieceCourante) { pieceCourante = nom; affichePiece.textContent = nom; }
}

// ---------- Boucle ----------

const v = new THREE.Vector3();
const rayon = new THREE.Raycaster();
let imageVisite = 0, imageLampes = 0, imageOmbres = 0;
// (04/12) Téléphone : finesse de l'image réglée toute seule. Toutes les 60 images, si l'affichage
// passe sous 40 images par seconde on calcule moins de points (jusqu'à 1 par pixel) ; s'il est
// très fluide (plus de 60), on remonte vers 1,5.
const fluidite = { cumul: 0, images: 0, finesse: rendu.getPixelRatio() };
function reglerFluidite(dt) {
  fluidite.cumul += dt; fluidite.images++;
  if (fluidite.images < 60) return;
  const moyenne = fluidite.cumul / fluidite.images * 1000; // en millisecondes par image
  fluidite.cumul = 0; fluidite.images = 0;
  const maxi = Math.min(devicePixelRatio, 1.5);
  const voulue = moyenne > 25 ? Math.max(1, fluidite.finesse - 0.25) : moyenne < 16 ? Math.min(maxi, fluidite.finesse + 0.25) : fluidite.finesse;
  if (voulue !== fluidite.finesse) { fluidite.finesse = voulue; rendu.setPixelRatio(voulue); }
}
window.fluidite = fluidite; // contrôle depuis la console
let avant = performance.now();
function boucle(t) {
  const dt = Math.min(0.05, (t - avant) / 1000);
  if (TELEPHONE && !rendu.xr.isPresenting) reglerFluidite(dt);
  avant = t;
  animerBaies(); // (04/12) baies qui coulissent, volets qui descendent (rien si tout est immobile)
  // (04/12) Lampes actives : les plus proches de soi, revues toutes les 15 images.
  if ((imageLampes = (imageLampes + 1) % 15) === 0) { pointDeVue = (mode === 'visite' ? camVisite : camEnsemble).position; choisirLampes(); }
  // (04/12) Téléphone : ombres du soleil recalculées 2 fois par seconde au lieu de 60 fois.
  if (TELEPHONE && !rendu.xr.isPresenting && (imageOmbres = (imageOmbres + 1) % 30) === 0) rendu.shadowMap.needsUpdate = true;
  let cam;
  if (mode === 'visite') {
    majVisite(dt);
    // (02/12) Plus de lampe qui suit le joueur quand les lampes sont allumées : la lumière vient
    // des spots, des fenêtres et des murs (rebonds). Lampes éteintes : petite lampe de poche.
    lumiereInterieure.intensity = lumiere ? 0 : 0.8;
    // Soleil plus franc et exposition un peu plus haute à l'intérieur (contraste « Alyx »).
    soleil.intensity = 3.2 * soleilReel.force; // (04/12) soleil réel : plus faible au lever, éteint la nuit
    rendu.toneMappingExposure = 1.15;
    cadrerOmbres(true);
    cam = camVisite;
  } else {
    orbite.update();
    lumiereInterieure.intensity = 0;
    soleil.intensity = 2.2 * soleilReel.force;
    rendu.toneMappingExposure = 0.95;
    cadrerOmbres(false);
    cam = camEnsemble;
    // Cotes : une étiquette qui en chevaucherait une autre (ou le nom d'une pièce) est
    // masquée ; en zoomant, la place se libère et elle réapparaît.
    const placees = [];
    for (const e of etiquettes) {
      const montre = visible(e.p.phase) && niveauMontre(e.p.niveau);
      v.copy(e.pos).project(cam);
      e.el.style.display = montre && v.z < 1 ? '' : 'none';
      const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
      e.el.style.left = `${x}px`;
      e.el.style.top = `${y}px`;
      if (montre) placees.push([x, y, e.p.nom.length * 3.8 + 8]);
    }
    for (const c of cotes) {
      if (!cotesVisibles || !visible(c.phase) || !niveauMontre(c.niveau)) { c.el.style.display = 'none'; continue; }
      v.copy(c.pos).project(cam);
      const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
      const dl = c.el.textContent.length * 3.3 + 5, dh = 8;
      const libre = v.z < 1 && !placees.some(([px, py, pl]) => Math.abs(px - x) < dl + pl && Math.abs(py - y) < dh * 2);
      c.el.style.display = libre ? '' : 'none';
      if (!libre) continue;
      placees.push([x, y, dl]);
      c.el.style.left = `${x}px`;
      c.el.style.top = `${y}px`;
    }
  }
  if (mode === 'visite') {
    // En visite : les cotes de la pièce où l'on est et des pièces ouvertes dessus,
    // à moins de 7 m et devant soi.
    const ici = pieceDuJoueur();
    const zone = new Set([ici]);
    for (const l of liens) if (visible(l.phase) && (l.a === ici || l.b === ici)) zone.add(l.a).add(l.b);
    const placees = [];
    // Test « caché par un mur » refait toutes les 8 images seulement (téléphones).
    const tester = (imageVisite = (imageVisite + 1) % 8) === 0;
    for (const c of cotes) {
      const p = c.posVisite || c.pos;
      const proche = ici && c.lieux.some(q => zone.has(q)) && p.distanceTo(cam.position) < 7;
      if (!cotesVisibles || !visible(c.phase) || !proche) { c.el.style.display = 'none'; continue; }
      if (tester || c.cachee === undefined) {
        const dir = p.clone().sub(cam.position), dist = dir.length();
        rayon.set(cam.position, dir.normalize());
        rayon.far = dist - 0.12;
        c.cachee = rayon.intersectObjects(piecesDeMur, false).some(h => h.object.visible);
      }
      if (c.cachee) { c.el.style.display = 'none'; continue; }
      v.copy(p).project(cam);
      const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
      const dl = c.el.textContent.length * 3.3 + 5, dh = 8;
      const libre = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 &&
        !placees.some(([px, py, pl]) => Math.abs(px - x) < dl + pl && Math.abs(py - y) < dh * 2);
      c.el.style.display = libre ? '' : 'none';
      if (!libre) continue;
      placees.push([x, y, dl]);
      c.el.style.left = `${x}px`;
      c.el.style.top = `${y}px`;
    }
  }
  if (rendu.xr.isPresenting) {
    // Une erreur en casque ne doit pas figer l'affichage : on la montre sur l'écran du PC.
    const t0 = performance.now();
    try { cam = majVR(dt); } catch (err) { erreurVR(err); cam = camVisite; }
    etatVR.msOutils = Math.round(performance.now() - t0);
    etatVR.images++;
  }
  try {
    majSonde(mode === 'visite' || rendu.xr.isPresenting); // (02/12) lumière de la pièce où l'on est
    majRayons(t, mode === 'visite' || rendu.xr.isPresenting); // (02/12) rayons de soleil aux fenêtres
    if (!rendu.xr.isPresenting && ombrageContact.actif) rendreAvecOmbrage(cam, dt);
    else rendu.render(scene, cam);
  } catch (err) { erreurVR(err); }
}

// (02/12) Ombrage de contact : assombrit doucement les coins, le pied des murs et le dessous
// des meubles, comme la lumière réelle qui y entre moins. Écran du PC seulement : le casque et
// les téléphones gardent le rendu direct (deux fois moins de calcul). Coupé tout seul si
// l'affichage devient saccadé (moins de 30 images par seconde en moyenne).
const ombrageContact = { actif: !matchMedia('(pointer: coarse)').matches, composition: null, images: 0, cumul: 0 };
window.ombrageContact = ombrageContact; // contrôle depuis la console (actif = false pour comparer)
window.rendu3D = { rendu, scene, lampes, camVisite, camEnsemble, THREE }; // réglages de lumière depuis la console (essais)
function rendreAvecOmbrage(cam, dt) {
  const o = ombrageContact;
  if (!o.composition) {
    // (02/12) Image intermédiaire lissée (4 échantillons par pixel) : sans cela, le passage par
    // les effets perdait l'anticrénelage et les bords des meubles devenaient en escalier.
    o.composition = new EffectComposer(rendu, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
    o.composition.setPixelRatio(rendu.getPixelRatio());
    o.passeScene = new RenderPass(scene, cam);
    o.passeOmbrage = new GTAOPass(scene, cam, innerWidth, innerHeight);
    // Rayon de 40 cm : assez pour les coins de pièce, sans voile sombre sur les grands murs.
    o.passeOmbrage.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1.6, thickness: 0.5, scale: 1, samples: 12 });
    o.passeOmbrage.blendIntensity = 0.8;
    // Plafonds et couches de peinture sont vus des deux côtés : sans cela, vus « de dos », ils
    // manquaient au calcul et laissaient des traînées sombres au plafond.
    o.passeOmbrage.normalMaterial.side = THREE.DoubleSide;
    // (02/12) Les rayons de soleil (volumes transparents) ne comptent pas comme des surfaces :
    // sinon l'ombrage les dessinait comme des plaques grises.
    o.passeOmbrage.overrideVisibility = function () {
      const memoire = this._visibilityCache;
      this.scene.traverse(objet => {
        memoire.set(objet, objet.visible);
        if (objet.isPoints || objet.isLine || objet.userData.horsOmbrage) objet.visible = false;
      });
    };
    o.composition.addPass(o.passeScene);
    o.composition.addPass(o.passeOmbrage);
    // (02/12) Halo léger autour de ce qui est très lumineux (fenêtre au soleil, spot), comme
    // l'œil ou un objectif : seules les zones plus claires que le blanc « débordent ».
    o.passeHalo = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.55, 1.4);
    o.composition.addPass(o.passeHalo);
    o.composition.addPass(new OutputPass()); // courbe de tons et couleurs écran, comme le rendu direct
    // (02/12) Étalonnage « cinéma » : ombres très légèrement froides, lumières chaudes, un peu plus
    // de relief, et bords de l'image à peine assombris (vignettage).
    o.composition.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(c * vec3(0.98, 0.99, 1.02), c * vec3(1.015, 1.0, 0.98), smoothstep(0.2, 0.8, l));
          c = mix(vec3(l), c, 1.06);                       // saturation + 6 %
          c = (c - 0.5) * 1.05 + 0.5;                      // contraste + 5 %
          float d = distance(vUv, vec2(0.5));
          c *= mix(1.0, 0.86, smoothstep(0.45, 0.85, d));  // vignettage discret
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
    }));
  }
  o.passeScene.camera = o.passeOmbrage.camera = cam;
  o.composition.render(dt);
  // Surveillance de la fluidité par séries de 90 images, après les 5 premières secondes
  // (chargement des meubles) : coupé seulement après deux séries lentes de suite.
  if (performance.now() < 5000 || document.hidden) return;
  o.images++; o.cumul += dt;
  if (o.images === 90) {
    o.lentes = o.cumul / o.images > 1 / 30 ? (o.lentes || 0) + 1 : 0;
    if (o.lentes >= 2) { o.actif = false; console.info('Ombrage de contact coupé : affichage trop lent'); }
    o.images = 0; o.cumul = 0;
  }
}
// (02/12) Ombres nettes : en visite, la carte d'ombre du soleil ne couvre plus toute la maison
// (28 m) mais un carré de 12 m autour du joueur, en 4096 points sur PC : un pixel d'ombre passe
// de 1,4 cm à 3 mm, les pieds de chaise et les montants de fenêtre ont des ombres franches.
// Le carré avance par pas de 50 cm (et non en continu) pour que les ombres ne scintillent pas.
const DECALAGE_SOLEIL = soleil.position.clone().sub(CENTRE);
const ombresFines = { visite: null, x: NaN, z: NaN };
function cadrerOmbres(visite) {
  const camOmbre = soleil.shadow.camera;
  if (visite !== ombresFines.visite) {
    ombresFines.visite = visite;
    const demi = visite ? 6 : 14;
    Object.assign(camOmbre, { left: -demi, right: demi, top: demi, bottom: -demi });
    camOmbre.updateProjectionMatrix();
    const taille = visite && !matchMedia('(pointer: coarse)').matches ? 4096 : 2048;
    if (soleil.shadow.mapSize.x !== taille) {
      soleil.shadow.mapSize.set(taille, taille);
      soleil.shadow.map?.dispose();
      soleil.shadow.map = null; // recréée à la bonne taille au prochain rendu
    }
    ombresFines.x = NaN;
  }
  const centre = visite
    ? new THREE.Vector3(Math.round(joueur.x * 2) / 2, joueur.alt, Math.round(joueur.z * 2) / 2)
    : CENTRE;
  if (centre.x === ombresFines.x && centre.z === ombresFines.z) return;
  ombresFines.x = centre.x; ombresFines.z = centre.z;
  soleil.position.copy(centre).add(DECALAGE_SOLEIL);
  soleil.target.position.copy(centre);
  soleil.target.updateMatrixWorld();
  rendu.shadowMap.needsUpdate = true; // (04/12) on a bougé : ombres à refaire (téléphone)
}

// ---------- (04/12) ☀️ Soleil réel : date et heure (sac à dos, lot 2) ----------
// Position du soleil calculée pour la maison (Loire-Atlantique, 47,3° N, 2,2° O), heure de
// France (été / hiver). Le plan est orienté nord en haut (y vers le nord, x vers l'est).
// Par défaut : le soleil fixe d'avant (sud-ouest, après-midi). Bouton ☀️ ou outil du casque :
// on choisit le jour et l'heure ; ombres et rayons suivent. Rien n'est recalculé à chaque image.
const LATITUDE = 47.3, LONGITUDE = -2.2;
const soleilReel = { actif: false, date: new Date(), force: 1, decalageDefaut: DECALAGE_SOLEIL.clone() };
// Hauteur (élévation) et direction (azimut depuis le nord, vers l'est), en radians.
function positionDuSoleil(date) {
  const rad = Math.PI / 180, j = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const L = (280.46 + 0.9856474 * j) % 360, g = ((357.528 + 0.9856003 * j) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = (23.439 - 0.0000004 * j) * rad;
  const declinaison = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ascension = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const tempsSideral = ((280.46061837 + 360.98564736629 * j) % 360 + LONGITUDE) * rad;
  const angleHoraire = tempsSideral - ascension, lat = LATITUDE * rad;
  const elevation = Math.asin(Math.sin(lat) * Math.sin(declinaison) + Math.cos(lat) * Math.cos(declinaison) * Math.cos(angleHoraire));
  const azimut = Math.atan2(-Math.sin(angleHoraire), Math.tan(declinaison) * Math.cos(lat) - Math.sin(lat) * Math.cos(angleHoraire));
  return { elevation, azimut };
}
function appliquerSoleil() {
  if (soleilReel.actif) {
    const { elevation, azimut } = positionDuSoleil(soleilReel.date);
    // Est = +X, nord = -Z ; 20 m de distance comme avant. Sous l'horizon : soleil éteint.
    const h = Math.max(elevation, 0.02);
    DECALAGE_SOLEIL.set(Math.sin(azimut) * Math.cos(h), Math.sin(h), -Math.cos(azimut) * Math.cos(h)).multiplyScalar(20);
    // Lumière douce au lever et au coucher, nuit sans soleil.
    soleilReel.force = Math.max(0, Math.min(1, elevation / 0.17));
    soleil.color.set(elevation < 0.2 ? '#ffc98f' : '#fff3df');
  } else {
    DECALAGE_SOLEIL.copy(soleilReel.decalageDefaut);
    soleilReel.force = 1;
    soleil.color.set('#fff3df');
  }
  lumiereCiel.intensity = 0.45 * (0.25 + 0.75 * soleilReel.force);
  ombresFines.x = NaN;          // ombres recadrées à la prochaine image
  rayonsSoleil.faits = false;   // rayons refaits pour la nouvelle direction
  if (typeof invaliderSondes === 'function') invaliderSondes(); // lumière des pièces à reprendre
  majPanneauSoleil();
}
const heureDe = d => `${String(d.getHours()).padStart(2, '0')} h ${String(d.getMinutes()).padStart(2, '0')}`;
function panneauSoleil() {
  if (panneauSoleil.el) return panneauSoleil.el;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom));z-index:6;display:none;width:min(360px,calc(100vw - 24px));box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:10px 12px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
  el.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>☀️ Soleil réel</b><span data-heure style="color:#f5d36b;font-weight:700"></span></div>
    <input data-date type="date" style="width:100%;box-sizing:border-box;margin-top:8px;border-radius:10px;border:0;padding:6px;font:14px system-ui">
    <input data-curseur type="range" min="300" max="1380" step="10" style="width:100%;margin-top:8px">
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${[['21/06', '06-21'], ['21/12', '12-21'], ['Maintenant', 'maintenant'], ['Comme avant', 'defaut']].map(([l, v]) =>
      `<button data-jour="${v}" style="font:600 13px system-ui;border:0;border-radius:999px;padding:6px 10px;cursor:pointer;background:#38424a;color:#fff">${l}</button>`).join('')}</div>`;
  document.body.append(el);
  el.addEventListener('input', e => {
    const d = new Date(soleilReel.date);
    if (e.target.dataset.date !== undefined && e.target.value) { const [a, m, j] = e.target.value.split('-').map(Number); d.setFullYear(a, m - 1, j); }
    if (e.target.dataset.curseur !== undefined) { const minutes = Number(e.target.value); d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0); }
    soleilReel.date = d; soleilReel.actif = true; appliquerSoleil();
  });
  el.addEventListener('click', e => {
    const v = e.target.closest('[data-jour]')?.dataset.jour;
    if (!v) return;
    if (v === 'defaut') soleilReel.actif = false;
    else {
      const d = v === 'maintenant' ? new Date() : new Date(soleilReel.date);
      if (v !== 'maintenant') { const [m, j] = v.split('-').map(Number); d.setMonth(m - 1, j); }
      soleilReel.date = d; soleilReel.actif = true;
    }
    appliquerSoleil();
  });
  return (panneauSoleil.el = el);
}
function majPanneauSoleil() {
  const el = panneauSoleil(), d = soleilReel.date;
  el.style.display = boutonSoleil.getAttribute('aria-pressed') === 'true' ? 'block' : 'none';
  el.querySelector('[data-heure]').textContent = soleilReel.actif ? `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} · ${heureDe(d)}${soleilReel.force === 0 ? ' · nuit' : ''}` : 'soleil fixe (comme avant)';
  el.querySelector('[data-date]').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  el.querySelector('[data-curseur]').value = d.getHours() * 60 + d.getMinutes();
}
const boutonSoleil = document.createElement('button');
boutonSoleil.id = 'soleil';
boutonSoleil.setAttribute('aria-pressed', 'false');
boutonSoleil.textContent = '☀️ Soleil';
document.getElementById('reserves')?.after(boutonSoleil);
boutonSoleil.addEventListener('click', () => {
  boutonSoleil.setAttribute('aria-pressed', String(boutonSoleil.getAttribute('aria-pressed') !== 'true'));
  majPanneauSoleil();
});
window.soleilReel = { ...soleilReel, regler: (date) => { soleilReel.date = new Date(date); soleilReel.actif = true; appliquerSoleil(); }, position: positionDuSoleil };

// ---------- (04/12) ✂️ Coupe de la maquette (sac à dos, lot 3) ----------
// Un plan coupe la maison : à une hauteur (vue « plan », toit et solives), ou du nord au sud,
// ou de l'ouest à l'est (façade ouverte). Seule la maison est coupée : mains, outils, ciel et
// jardin restent entiers. Une seule passe sur les matières à chaque réglage, rien à chaque image.
const SENS_COUPE = [
  { id: 'hauteur', nom: '↕ Hauteur', axe: 'y', normale: new THREE.Vector3(0, -1, 0) },  // garde ce qui est dessous
  { id: 'nordsud', nom: '↓ Nord → sud', axe: 'z', normale: new THREE.Vector3(0, 0, 1) }, // enlève le nord
  { id: 'ouestest', nom: '→ Ouest → est', axe: 'x', normale: new THREE.Vector3(1, 0, 0) }, // enlève l'ouest
];
const coupe = { actif: false, sens: SENS_COUPE[0], valeur: 1.2, boite: null, plan: new THREE.Plane() };
const plansCoupe = [coupe.plan]; // un seul tableau partagé par toutes les matières coupées
function boiteMaison() {
  if (coupe.boite) return coupe.boite;
  // Contour des pièces (plan en cm : x vers l'est, y vers le nord), avec 1 m de marge pour les murs.
  const boite = new THREE.Box3();
  for (const p of pieces) for (const [x, y] of p.poly) boite.expandByPoint(new THREE.Vector3(M(x), 0, -M(y)));
  boite.expandByVector(new THREE.Vector3(1, 0, 1));
  boite.max.y = 9; // au-dessus du faîtage
  return (coupe.boite = boite);
}
function appliquerCoupe() {
  const point = new THREE.Vector3();
  point[coupe.sens.axe] = coupe.valeur;
  coupe.plan.setFromNormalAndCoplanarPoint(coupe.sens.normale, point);
  const plans = coupe.actif ? plansCoupe : null;
  const exclus = new Set([sol, ciel, reserves.groupe, typeof holo !== 'undefined' ? holo : null]);
  for (const enfant of scene.children) {
    if (exclus.has(enfant)) continue;
    enfant.traverse(o => {
      if (o.userData.outilVR || !o.material) return;
      for (const mat of [].concat(o.material)) {
        // Matière qui a déjà son propre plan (hologramme) : on n'y touche pas.
        if (mat.clippingPlanes && mat.clippingPlanes !== plansCoupe) continue;
        if (mat.clippingPlanes === plans) continue;
        mat.clippingPlanes = plans;
        mat.clipShadows = true;   // la partie coupée ne fait plus d'ombre (sinon le toit assombrit tout)
        mat.needsUpdate = true;   // nouveau programme de rendu, une seule fois
      }
    });
  }
  ombresFines.x = NaN;
  majPanneauCoupe();
}
function basculerCoupe(actif) {
  coupe.actif = actif;
  boutonCoupe.setAttribute('aria-pressed', String(actif));
  if (actif && boutonSoleil.getAttribute('aria-pressed') === 'true') boutonSoleil.click(); // un seul panneau à la fois
  appliquerCoupe();
}
function changerSensCoupe(id) {
  coupe.sens = SENS_COUPE.find(s => s.id === id) || coupe.sens;
  const b = boiteMaison(), axe = coupe.sens.axe;
  // Départ : 1,20 m (hauteur d'un plan d'archi), sinon le milieu de la maison.
  coupe.valeur = axe === 'y' ? 1.2 : (b.min[axe] + b.max[axe]) / 2;
  appliquerCoupe();
}
function bornesCoupe() {
  const b = boiteMaison(), axe = coupe.sens.axe;
  return axe === 'y' ? [0.1, b.max.y] : [b.min[axe], b.max[axe]];
}
function texteCoupe() {
  if (coupe.sens.axe === 'y') return `${coupe.sens.nom} : ${coupe.valeur.toFixed(2).replace('.', ',')} m`;
  const [a, b] = bornesCoupe();
  return `${coupe.sens.nom} : ${Math.round(((coupe.valeur - a) / (b - a)) * 100)} %`;
}
function panneauCoupe() {
  if (panneauCoupe.el) return panneauCoupe.el;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom));z-index:6;display:none;width:min(360px,calc(100vw - 24px));box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:10px 12px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
  el.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>✂️ Coupe</b><span data-valeur style="color:#5ad1ff;font-weight:700"></span></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${SENS_COUPE.map(s =>
      `<button data-sens="${s.id}" style="font:600 13px system-ui;border:0;border-radius:999px;padding:6px 10px;cursor:pointer;background:#38424a;color:#fff">${s.nom}</button>`).join('')}</div>
    <input data-curseur type="range" min="0" max="1000" style="width:100%;margin-top:8px">`;
  document.body.append(el);
  el.addEventListener('click', e => { const id = e.target.closest('[data-sens]')?.dataset.sens; if (id) changerSensCoupe(id); });
  el.addEventListener('input', e => {
    if (e.target.dataset.curseur === undefined) return;
    const [a, b] = bornesCoupe();
    coupe.valeur = a + (b - a) * Number(e.target.value) / 1000;
    appliquerCoupe();
  });
  return (panneauCoupe.el = el);
}
function majPanneauCoupe() {
  const el = panneauCoupe();
  el.style.display = coupe.actif ? 'block' : 'none';
  if (!coupe.actif) return;
  const [a, b] = bornesCoupe();
  el.querySelector('[data-valeur]').textContent = texteCoupe();
  el.querySelector('[data-curseur]').value = Math.round(((coupe.valeur - a) / (b - a)) * 1000);
  el.querySelectorAll('[data-sens]').forEach(x => { x.style.background = x.dataset.sens === coupe.sens.id ? '#1f6feb' : '#38424a'; });
}
const boutonCoupe = document.createElement('button');
boutonCoupe.id = 'coupe';
boutonCoupe.setAttribute('aria-pressed', 'false');
boutonCoupe.textContent = '✂️ Coupe';
boutonSoleil.after(boutonCoupe);
boutonCoupe.addEventListener('click', () => basculerCoupe(!coupe.actif));
// Soleil ouvert : la coupe se range (un seul panneau en bas).
boutonSoleil.addEventListener('click', () => { if (boutonSoleil.getAttribute('aria-pressed') === 'true' && coupe.actif) basculerCoupe(false); });
window.coupeMaquette = { coupe, basculer: basculerCoupe, sens: changerSensCoupe, appliquer: appliquerCoupe };

// ---------- (04/12) 🧱 Murs à abattre / à créer (sac à dos, lot 4, pour Josse) ----------
// D'après les phases de maison.js : un mur seulement « avant » est à abattre (rouge), un mur
// seulement « après » est à créer (vert) ; le même mur dans les deux phases avec d'autres
// ouvertures est modifié (orange : porte bouchée, ouverture créée). Boîtes de couleur
// transparentes posées sur les murs, construites seulement au premier clic.
const travauxMurs = { groupe: null, actif: false, bilan: null };
function construireTravauxMurs() {
  const groupe = new THREE.Group(), meme = (m, n) => `${m.a}|${m.b}` === `${n.a}|${n.b}` || `${m.a}|${m.b}` === `${n.b}|${n.a}`;
  const couleurs = { abattre: '#e0322a', creer: '#2ea043', modifier: '#f0883e' };
  const matieres = Object.fromEntries(Object.entries(couleurs).map(([k, c]) => [k, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.45, depthWrite: false })]));
  const bilan = { abattre: { nb: 0, cm: 0 }, creer: { nb: 0, cm: 0 }, modifier: { nb: 0, cm: 0 } };
  for (const m of murs) {
    if (m.niveau || !m.phase) continue; // murs du RDC qui changent seulement
    const autre = murs.find(n => n !== m && !n.niveau && n.phase && n.phase !== m.phase && meme(m, n));
    if (autre && m.phase === 'apres') continue; // la paire « modifié » n'est dessinée qu'une fois
    const genre = autre ? 'modifier' : m.phase === 'avant' ? 'abattre' : 'creer';
    const [ax, ay] = m.a, [bx, by] = m.b, longueur = Math.hypot(bx - ax, by - ay);
    const boite = new THREE.Mesh(new THREE.BoxGeometry(M(longueur), H + 0.02, M(m.ep + 4)), matieres[genre]);
    boite.position.set(M((ax + bx) / 2), H / 2, -M((ay + by) / 2));
    boite.rotation.y = Math.atan2(by - ay, bx - ax);
    boite.renderOrder = 2;
    groupe.add(boite);
    bilan[genre].nb++; bilan[genre].cm += longueur;
  }
  travauxMurs.bilan = bilan;
  scene.add(groupe);
  return (travauxMurs.groupe = groupe);
}
const legendeMurs = document.createElement('div');
legendeMurs.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(64px + env(safe-area-inset-top));z-index:6;display:none;max-width:calc(100vw - 24px);box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:8px 12px;font:600 13px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4);text-align:center;line-height:1.6';
document.body.append(legendeMurs);
const boutonMurs = document.createElement('button');
boutonMurs.id = 'murs-travaux';
boutonMurs.setAttribute('aria-pressed', 'false');
boutonMurs.textContent = '🧱 Murs';
boutonCoupe.after(boutonMurs);
boutonMurs.addEventListener('click', () => {
  travauxMurs.actif = !travauxMurs.actif;
  boutonMurs.setAttribute('aria-pressed', String(travauxMurs.actif));
  (travauxMurs.groupe || construireTravauxMurs()).visible = travauxMurs.actif;
  const b = travauxMurs.bilan, m = cm => `${(cm / 100).toFixed(1).replace('.', ',')} m`;
  legendeMurs.innerHTML = `<span style="color:#ff6b62">■ à abattre : ${b.abattre.nb} (${m(b.abattre.cm)})</span> · <span style="color:#56d364">■ à créer : ${b.creer.nb} (${m(b.creer.cm)})</span> · <span style="color:#f0a060">■ modifiés : ${b.modifier.nb}</span>`;
  legendeMurs.style.display = travauxMurs.actif ? 'block' : 'none';
});

// ---------- (04/12) ✅ Visite de contrôle par pièce (sac à dos, lot 5) ----------
// Une liste de points à vérifier par pièce, par artisan. On coche ✅ ou ❌ ; un ❌ pose
// aussitôt une punaise de réserve au milieu de la pièce (avec le point et l'artisan), qui
// remonte dans l'appli comme les autres. Les coches sont gardées sur l'appareil.
const POINTS_COMMUNS = [
  ['Chedotal', 'Prises et interrupteurs à la bonne place et hauteur'],
  ['Chedotal', 'Points lumineux et va-et-vient conformes'],
  ['Levraud', 'Placo droit, joints et angles propres'],
  ['Murs Sols Création', 'Sol de niveau, joints réguliers, plinthes posées'],
  ['Nous', 'Peinture : teinte conforme, sans traces'],
];
const POINTS_PIECES = [
  [/extension/i, [['Probemat', 'Baies : ouverture complète, volets roulants radio'], ['Moinard', 'Toit plat : pas d\'infiltration, descente d\'eau'], ['Josse', 'Seuil zéro avec le séjour, poutre et poteaux']]],
  [/s[ée]jour|salon/i, [['Josse', 'Ouverture vers l\'extension : poutre, enduit'], ['Murs Sols Création', 'Raccord carrelage séjour / extension']]],
  [/cuisine/i, [['Ixina', 'Meubles d\'aplomb, tiroirs et portes qui ne se cognent pas'], ['Chedotal', 'Arrivées d\'eau et prises du plan Ixina'], ['Ixina', 'Hotte, four, lave-vaisselle branchés et testés']]],
  [/salle d'eau|sdb|bain/i, [['Chedotal', 'Douche étanche, évacuation sans stagnation'], ['Chedotal', 'VMC en marche']]],
  [/buanderie/i, [['Chedotal', 'Arrivée et évacuation lave-linge'], ['Levraud', 'Cloison neuve d\'aplomb']]],
  [/wc/i, [['Chedotal', 'Chasse d\'eau, pas de fuite']]],
];
const pointsDe = nom => [...POINTS_COMMUNS, ...POINTS_PIECES.filter(([motif]) => motif.test(nom)).flatMap(([, liste]) => liste)];
const controle = { etats: JSON.parse(localStorage.getItem('controleVisite') || '{}'), piece: '' };
const clePoint = (piece, point) => `${piece}|${point}`;
const piecesControle = () => [...pieces.filter(p => visible(p.phase)), ...piecesEtage].map(p => p.nom).filter((n, i, t) => t.indexOf(n) === i);
function cocherPoint(nomPiece, artisan, point, etat) {
  const cle = clePoint(nomPiece, point), avant = controle.etats[cle];
  controle.etats[cle] = avant === etat ? undefined : etat; // second clic : on décoche
  localStorage.setItem('controleVisite', JSON.stringify(controle.etats));
  if (etat === 'ko' && avant !== 'ko') {
    // Punaise de réserve au milieu de la pièce, à 1 m du sol.
    const p = [...pieces, ...piecesEtage].find(q => q.nom === nomPiece && (q.niveau || visible(q.phase)));
    if (p) {
      const cx = p.poly.reduce((s, a) => s + a[0], 0) / p.poly.length, cy = p.poly.reduce((s, a) => s + a[1], 0) / p.poly.length;
      const ancien = reserves.artisan;
      reserves.artisan = artisan;
      const r = poserReserve({ point: new THREE.Vector3(M(cx), (p.niveau ? BASE_ETAGE : 0) + 1, -M(cy)) });
      reserves.artisan = ancien;
      modifierReserve(r, { texte: `Contrôle ${nomPiece} : ${point}` });
    }
  }
  majPanneauControle();
}
const panneauControle = document.createElement('div');
panneauControle.style.cssText = 'position:fixed;right:12px;top:calc(110px + env(safe-area-inset-top));z-index:6;display:none;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 220px);overflow:auto;box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:10px 12px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
panneauControle.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
document.body.append(panneauControle);
function majPanneauControle() {
  if (panneauControle.style.display === 'none') return;
  const liste = piecesControle();
  if (!liste.includes(controle.piece)) controle.piece = liste[0];
  const points = pointsDe(controle.piece);
  const total = liste.reduce((s, n) => { for (const [, p] of pointsDe(n)) { const e = controle.etats[clePoint(n, p)]; s[e || 'avoir']++; } return s; }, { ok: 0, ko: 0, avoir: 0 });
  const bouton = (actif, couleur, texte, attrs) => `<button ${attrs} style="border:0;border-radius:10px;padding:6px 9px;cursor:pointer;font:700 14px system-ui;background:${actif ? couleur : '#38424a'};color:#fff">${texte}</button>`;
  panneauControle.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>✅ Contrôle</b><span style="font-size:12px;color:#aab4bc">${total.ok} ✅ · ${total.ko} ❌ · ${total.avoir} à voir</span></div>
    <select data-piece style="width:100%;margin:8px 0;border-radius:10px;border:0;padding:6px;font:14px system-ui">${liste.map(n => `<option ${n === controle.piece ? 'selected' : ''}>${n}</option>`).join('')}</select>
    ${points.map(([artisan, point], i) => { const e = controle.etats[clePoint(controle.piece, point)];
      return `<div style="display:flex;gap:6px;align-items:center;padding:6px 0;border-top:1px solid #2d363d"><div style="flex:1">${point}<div style="font-size:11px;color:#aab4bc">${artisan}</div></div>
        ${bouton(e === 'ok', '#2ea043', '✅', `data-i="${i}" data-etat="ok"`)}${bouton(e === 'ko', '#e0322a', '❌', `data-i="${i}" data-etat="ko"`)}</div>`; }).join('')}
    <div style="font-size:11px;color:#aab4bc;margin-top:6px">❌ pose une réserve 📍 dans la pièce, pour l'artisan.</div>`;
}
panneauControle.addEventListener('change', e => { if (e.target.dataset.piece !== undefined) { controle.piece = e.target.value; majPanneauControle(); } });
panneauControle.addEventListener('click', e => {
  const b = e.target.closest('[data-etat]');
  if (!b) return;
  const [artisan, point] = pointsDe(controle.piece)[Number(b.dataset.i)];
  cocherPoint(controle.piece, artisan, point, b.dataset.etat);
});
const boutonControle = document.createElement('button');
boutonControle.id = 'controle';
boutonControle.setAttribute('aria-pressed', 'false');
boutonControle.textContent = '✅ Contrôle';
boutonMurs.after(boutonControle);
boutonControle.addEventListener('click', () => {
  const ouvert = boutonControle.getAttribute('aria-pressed') !== 'true';
  boutonControle.setAttribute('aria-pressed', String(ouvert));
  panneauControle.style.display = ouvert ? 'block' : 'none';
  if (ouvert && mode === 'visite') controle.piece = pieceDuJoueur()?.nom || controle.piece;
  majPanneauControle();
});
// ---------- (04/12) 📅 Frise du chantier (sac à dos, lot 6) ----------
// La maison se construit étape par étape, dans l'ordre des artisans. Chaque élément de la
// maquette reçoit une étape d'après sa nature (mur épais, cloison, vitre, sol, spot…). Un
// élément commun aux deux phases (mur existant) reste toujours là. Classement fait une fois.
var frise = null; // « var » : appliquerPhase la lit pendant la construction, avant cette ligne
// (04/12, Yoann) Ordre réel : on prépare dehors (la terrasse part), on monte l'extension jusqu'au
// « hors d'eau, hors d'air » (murs, toit, menuiseries), et SEULEMENT ENSUITE on ouvre les murs de
// la maison (démolition intérieure, poutre). Avant, la maison existante reste intacte.
const ETAPES_FRISE = [
  { nom: 'Avant travaux', qui: 'La maison aujourd\'hui' },
  { nom: 'Préparation dehors', qui: 'Nous : la terrasse part' },
  { nom: 'Gros œuvre de l\'extension', qui: 'Josse : dalle et murs, la maison reste fermée' },
  { nom: 'Toit plat', qui: 'CBP Perrais, Moinard' },
  { nom: 'Menuiseries : hors d\'eau, hors d\'air', qui: 'Probemat : baies, fenêtres, volets' },
  { nom: 'Ouverture des murs', qui: 'Josse : démolition intérieure, poutre et poteaux' },
  { nom: 'Placo et cloisons', qui: 'Levraud' },
  { nom: 'Électricité et plomberie', qui: 'Chedotal' },
  { nom: 'Carrelage', qui: 'Murs Sols Création' },
  { nom: 'Peinture', qui: 'Nous' },
  { nom: 'Cuisine', qui: 'Ixina' },
  { nom: 'Emménagement', qui: 'Les meubles' },
];
const matChape = new THREE.MeshStandardMaterial({ color: '#9a9690', roughness: 1 });
// Étape d'un élément d'après sa nature (numéros de ETAPES_FRISE).
function etapeDe(e) {
  if (e.userData.meuble) return 11;
  if (e.userData.peinture || e.userData.peint) return 9;
  if (e.isMesh && e.geometry?.type === 'ShapeGeometry' && e.position.y < 0.01) return 8; // sol
  if (e.isLight || e.material === matSpot) return 7;
  if (plafonds.includes(e)) return 6;
  if (piecesDeMur.includes(e)) return (e.geometry.parameters?.depth ?? 1) > 0.12 ? 2 : 6; // mur porteur ou cloison
  if (e.userData.cuisine) return 10; // façades Ixina qui s'ouvrent
  if (e.userData.menuiserie || e.isGroup || e.material === matVitre || e.material === matVolet) return 4;
  if (e.userData.toitDehors) return 3;
  return 10; // le reste du « après » : cuisine, plinthes, aménagements
}
// Vrai si le point (plan, cm) est dans la maison existante (pièces qui ne sont pas « après »),
// ou à moins de 20 cm de son contour (les murs existants et la façade qu'on va ouvrir).
function dansMaisonExistante(x, y, marge = 20) {
  for (const p of pieces) {
    if (p.phase === 'apres') continue;
    const poly = p.poly;
    let dedans = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dedans = !dedans;
      // Distance du point au côté [j, i].
      const dx = xi - xj, dy = yi - yj, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - xj) * dx + (y - yj) * dy) / l2));
      if (Math.hypot(x - xj - t * dx, y - yj - t * dy) < marge) return true;
    }
    if (dedans) return true;
  }
  return false;
}
// Classement fait une fois : étape, place (maison existante ou non) et menuiseries remplacées.
function classerFrise() {
  const boite = new THREE.Box3(), centre = new THREE.Vector3(), centres = new Map();
  frise.etapes = new Map(); frise.dedans = new Map(); frise.remplacee = new Set();
  for (const e of elements) {
    boite.setFromObject(e);
    if (boite.isEmpty()) e.getWorldPosition(centre); else boite.getCenter(centre);
    centres.set(e, [centre.x * 100, -centre.z * 100]);
    const n = etapeDe(e);
    frise.etapes.set(e, n);
    // Une ancienne vitre est au milieu d'un mur épais : on lui laisse plus de marge.
    frise.dedans.set(e, dansMaisonExistante(centre.x * 100, -centre.z * 100, e.userData.phase === 'avant' && n === 4 ? 45 : 20));
  }
  // Une ancienne fenêtre qui a sa remplaçante au même endroit part avec les menuiseries (étape 4).
  const neuves = elements.filter(e => e.userData.phase === 'apres' && frise.etapes.get(e) === 4).map(e => centres.get(e));
  for (const e of elements) {
    if (e.userData.phase !== 'avant' || frise.etapes.get(e) !== 4) continue;
    const [x, y] = centres.get(e);
    if (neuves.some(([a, b]) => Math.hypot(a - x, b - y) < 40)) frise.remplacee.add(e);
  }
}
function dansFrise(e) {
  if (!frise?.actif) return visible(e.userData.phase);
  const ph = e.userData.phase, etape = frise.etape;
  if (e.userData.meuble) return etape >= 11 && visible(ph); // chantier vide de meubles
  if (etape === 0) return ph !== 'apres';                     // la maison aujourd'hui
  const n = frise.etapes.get(e), dedans = frise.dedans.get(e);
  if (ph === 'avant') {
    if (!dedans) return false;                                  // dehors (terrasse, olivier) : parti dès la préparation
    if (frise.remplacee.has(e)) return etape < 4;               // fenêtre changée avec les menuiseries
    return etape < (plafonds.includes(e) ? 6 : 5);              // le reste tombe à l'ouverture des murs
  }
  if (ph !== 'apres') return true;                              // commun aux deux : toujours là
  if (n === 8) return etape >= (dedans ? 5 : 2);                // sol neuf : chape grise jusqu'au carrelage
  return Math.max(n, dedans ? 5 : 0) <= etape;                  // dans la maison : rien avant l'ouverture des murs
}
function appliquerFrise() {
  if (frise.actif) {
    if (!frise.etapes) classerFrise();
    const voulue = frise.etape === 0 ? 'avant' : 'apres';
    if (phase !== voulue) document.querySelector(`[data-phase="${voulue}"]`)?.click();
  }
  // Sols neufs : chape grise tant que le carrelage n'est pas posé.
  for (const [e, n] of frise.etapes || []) {
    if (n !== 8 || e.userData.phase !== 'apres') continue;
    e.userData.matOrigine ||= e.material;
    e.material = frise.actif && frise.etape < 8 ? matChape : e.userData.matOrigine;
  }  appliquerPhase();
  majPanneauFrise();
}
const panneauFrise = document.createElement('div');
panneauFrise.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom));z-index:6;display:none;width:min(380px,calc(100vw - 24px));box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:10px 12px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
panneauFrise.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
panneauFrise.innerHTML = `<div style="display:flex;align-items:center;gap:8px">
    <button data-pas="-1" style="border:0;border-radius:999px;width:38px;height:38px;font:700 18px system-ui;background:#38424a;color:#fff;cursor:pointer">◀</button>
    <div style="flex:1;text-align:center"><b data-nom></b><div data-qui style="font-size:12px;color:#aab4bc"></div></div>
    <button data-pas="1" style="border:0;border-radius:999px;width:38px;height:38px;font:700 18px system-ui;background:#38424a;color:#fff;cursor:pointer">▶</button></div>
  <input data-curseur type="range" min="0" max="${ETAPES_FRISE.length - 1}" step="1" style="width:100%;margin-top:8px">
  <div style="text-align:center"><button data-lecture style="border:0;border-radius:999px;padding:6px 14px;font:600 13px system-ui;background:#1f6feb;color:#fff;cursor:pointer">⏵ Lecture</button></div>`;
document.body.append(panneauFrise);
function majPanneauFrise() {
  panneauFrise.style.display = frise.actif ? 'block' : 'none';
  const e = ETAPES_FRISE[frise.etape];
  panneauFrise.querySelector('[data-nom]').textContent = `${frise.etape + 1}/${ETAPES_FRISE.length} · ${e.nom}`;
  panneauFrise.querySelector('[data-qui]').textContent = e.qui;
  panneauFrise.querySelector('[data-curseur]').value = frise.etape;
  panneauFrise.querySelector('[data-lecture]').textContent = frise.minuteur ? '⏸ Pause' : '⏵ Lecture';
}
function allerEtape(n) {
  frise.etape = Math.max(0, Math.min(ETAPES_FRISE.length - 1, n));
  appliquerFrise();
}
function arreterLecture() { clearInterval(frise.minuteur); frise.minuteur = null; }
panneauFrise.addEventListener('click', e => {
  const pas = e.target.closest('[data-pas]')?.dataset.pas;
  if (pas) { arreterLecture(); allerEtape(frise.etape + Number(pas)); }
  if (e.target.closest('[data-lecture]')) {
    if (frise.minuteur) arreterLecture();
    else {
      if (frise.etape === ETAPES_FRISE.length - 1) allerEtape(0);
      // Une étape toutes les 2 secondes, arrêt à la fin.
      frise.minuteur = setInterval(() => { if (frise.etape >= ETAPES_FRISE.length - 1) { arreterLecture(); majPanneauFrise(); } else allerEtape(frise.etape + 1); }, 2000);
    }
    majPanneauFrise();
  }
});
panneauFrise.addEventListener('input', e => { if (e.target.dataset.curseur !== undefined) { arreterLecture(); allerEtape(Number(e.target.value)); } });
frise = { actif: false, etape: 2, etapes: null, minuteur: null };
const boutonFrise = document.createElement('button');
boutonFrise.id = 'frise';
boutonFrise.setAttribute('aria-pressed', 'false');
boutonFrise.textContent = '📅 Frise';
boutonControle.after(boutonFrise);
boutonFrise.addEventListener('click', () => {
  frise.actif = !frise.actif;
  boutonFrise.setAttribute('aria-pressed', String(frise.actif));
  if (!frise.actif) arreterLecture();
  else {
    // Un seul panneau en bas de l'écran.
    if (coupe.actif) basculerCoupe(false);
    if (boutonSoleil.getAttribute('aria-pressed') === 'true') boutonSoleil.click();
  }
  appliquerFrise();
});
window.friseChantier = { aller: allerEtape, frise };

// En visite, le panneau suit la pièce où l'on entre (vérifié 2 fois par seconde, panneau ouvert seulement).
setInterval(() => {
  if (panneauControle.style.display === 'none' || mode !== 'visite') return;
  const ici = pieceDuJoueur()?.nom;
  if (ici && ici !== controle.piece) { controle.piece = ici; majPanneauControle(); }
}, 500);

// (02/12) Rayons de soleil visibles, comme dans Alyx : derrière chaque vitre que le soleil
// traverse, un volume de lumière très léger (l'air chargé de poussière) part de la vitre et
// descend jusqu'au sol dans la direction du soleil, avec des grains de poussière qui flottent.
// Ce sont de simples volumes transparents ajoutés à l'image : presque rien à calculer (casque
// et téléphone compris). Accrochés à leur vitre : ils suivent l'Avant/Après et le bouton Fenêtres.
const rayonsSoleil = { faits: false, temps: { value: 0 }, force: { value: 0 }, reglage: 1 };
window.rayonsSoleil = rayonsSoleil; // essais depuis la console (reglage : multiplicateur de force)
const BRUIT_GLSL = `
  float hasard(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float bruit(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hasard(i), hasard(i + vec2(1, 0)), f.x), mix(hasard(i + vec2(0, 1)), hasard(i + vec2(1, 1)), f.x), f.y); }`;
function construireRayons() {
  rayonsSoleil.faits = true;
  // (04/12) Le soleil peut changer d'heure : on retire d'abord les rayons de l'ancienne position.
  for (const o of rayonsSoleil.objets || []) { o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); }
  rayonsSoleil.objets = [];
  if (DECALAGE_SOLEIL.y <= 0.3) return; // soleil couché ou au ras de l'horizon : pas de rayons
  const versSol = DECALAGE_SOLEIL.clone().normalize().negate(); // du soleil vers la maison
  const toutes = [...pieces, ...piecesEtage];
  const vitres = [];
  scene.traverse(m => { if (m.isMesh && m.material === matVitre && m.parent === scene && m.geometry.parameters?.depth <= 0.021) vitres.push(m); });
  // Vrai volume : pour chaque pixel, on suit le regard à travers le rayon de soleil en 14 pas
  // et on additionne la lumière rencontrée (plus forte au cœur et près de la vitre, nulle sous
  // le sol). « versBoite » ramène un point du monde dans le rayon : u, v de -1 à 1 sur la largeur
  // et la hauteur de la vitre, k de 0 (vitre) à 1 (bout du rayon).
  const materiauRayon = (versBoite, sol) => new THREE.ShaderMaterial({
    uniforms: {
      temps: rayonsSoleil.temps, force: rayonsSoleil.force, couleur: { value: new THREE.Color('#ffe3b0') },
      versBoite: { value: versBoite }, sol: { value: sol }, dedans: { value: 0 },
    },
    vertexShader: `varying vec3 vMonde;
      void main() { vec4 m = modelMatrix * vec4(position, 1.0); vMonde = m.xyz;
        gl_Position = projectionMatrix * viewMatrix * m; }`,
    fragmentShader: `uniform float temps; uniform float force; uniform vec3 couleur; uniform mat4 versBoite;
      uniform float sol; uniform float dedans; varying vec3 vMonde;
      ${BRUIT_GLSL}
      void main() {
        vec3 regard = normalize(vMonde - cameraPosition);
        // Début : l'œil s'il est dans le rayon, sinon la face d'entrée. Fin : la face de sortie
        // (calculée dans le repère du rayon, où il devient une simple boîte).
        vec3 debut = dedans > 0.5 ? cameraPosition : vMonde;
        float longueur;
        if (dedans > 0.5) longueur = distance(cameraPosition, vMonde);
        else {
          vec3 a = (versBoite * vec4(debut, 1.0)).xyz, d = (versBoite * vec4(regard, 0.0)).xyz;
          vec3 bas = vec3(-1.0, -1.0, 0.0), haut = vec3(1.0);
          vec3 t1 = (bas - a) / d, t2 = (haut - a) / d;
          vec3 tSortie = max(t1, t2);
          longueur = max(0.0, min(min(tSortie.x, tSortie.y), tSortie.z));
        }
        longueur = min(longueur, 6.0);
        float pas = longueur / float(PAS), lumiere = 0.0;
        for (int i = 0; i < PAS; i++) {
          vec3 p = debut + regard * (pas * (float(i) + 0.5));
          if (p.y < sol) continue;
          vec3 q = (versBoite * vec4(p, 1.0)).xyz;
          float bord = smoothstep(1.0, 0.6, abs(q.x)) * smoothstep(1.0, 0.6, abs(q.y));
          float fondu = pow(clamp(1.0 - q.z, 0.0, 1.0), 1.3) * smoothstep(0.0, 0.05, q.z);
          float air = 0.6 + 0.4 * bruit(p.xz * 3.0 + p.y * 2.1 + vec2(temps * 0.05, temps * 0.03));
          lumiere += bord * fondu * air * pas;
        }
        gl_FragColor = vec4(couleur * force * lumiere, 1.0);
      }`,
    defines: { PAS: TELEPHONE ? 6 : 14 }, // nombre de pas dans le rayon
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: false,
  });
  const oeil = new THREE.Vector3();
  const matPoussiere = new THREE.ShaderMaterial({
    uniforms: { temps: rayonsSoleil.temps, force: rayonsSoleil.force, echelle: { value: innerHeight * rendu.getPixelRatio() } },
    vertexShader: `attribute float graine; attribute float avance; uniform float temps; uniform float echelle; varying float vLueur;
      void main() {
        // Chaque grain dérive doucement autour de sa place (quelques centimètres).
        vec3 p = position + vec3(sin(temps * 0.13 + graine * 40.0), sin(temps * 0.09 + graine * 17.0) * 0.6, cos(temps * 0.11 + graine * 23.0)) * 0.05;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(0.0035 * echelle / -mv.z, 1.0, 6.0);
        // Scintille quand il passe dans la lumière.
        vLueur = (1.0 - avance) * (0.4 + 0.6 * pow(0.5 + 0.5 * sin(temps * 1.3 + graine * 90.0), 3.0));
      }`,
    fragmentShader: `uniform float force; varying float vLueur;
      void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * vLueur * force * 1.5 * (1.0 - d * 2.0), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  for (const vitre of vitres) {
    vitre.updateMatrixWorld();
    const { width: l, height: h } = vitre.geometry.parameters;
    const centre = new THREE.Vector3().setFromMatrixPosition(vitre.matrixWorld);
    // Le soleil entre-t-il par cette vitre ? Un peu après elle, dans sa direction, on doit être dans une pièce.
    const apres = centre.clone().addScaledVector(versSol, 0.4);
    if (!toutes.some(p => dans(p.poly, apres.x * 100, -apres.z * 100))) continue;
    const sol = centre.y > BASE_ETAGE - 0.05 && BASE_ETAGE > 0 ? BASE_ETAGE : 0;
    const longueur = Math.min(7, (centre.y + h / 2 - sol) / -versSol.y + 0.3);
    const direction = versSol.clone().transformDirection(vitre.matrixWorld.clone().invert()).multiplyScalar(longueur);
    // 8 coins : la vitre, puis la même forme poussée dans la direction du soleil.
    const positions = [], coords = [];
    for (const k of [0, 1]) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(sx * l / 2 + direction.x * k, sy * h / 2 + direction.y * k, direction.z * k);
      coords.push(sx, sy, k);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    // Faces tournées vers l'extérieur ; si le rayon part vers l'arrière de la vitre, on les retourne.
    const faces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    if (direction.z < 0) for (let i = 0; i < faces.length; i += 3) [faces[i + 1], faces[i + 2]] = [faces[i + 2], faces[i + 1]];
    geo.setIndex(faces);
    // Repère du rayon : largeur, hauteur de la vitre et direction du soleil.
    const repere = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(l / 2, 0, 0), new THREE.Vector3(0, h / 2, 0), direction.clone());
    const versBoite = vitre.matrixWorld.clone().multiply(repere).invert();
    const matRayon = materiauRayon(versBoite, sol);
    const volume = new THREE.Mesh(geo, matRayon);
    volume.frustumCulled = false;
    // Œil dans le rayon : on dessine les faces du fond, et le calcul part de l'œil.
    volume.onBeforeRender = (r, s, camera) => {
      oeil.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(versBoite);
      const dedans = Math.abs(oeil.x) < 1 && Math.abs(oeil.y) < 1 && oeil.z > 0 && oeil.z < 1;
      matRayon.uniforms.dedans.value = dedans ? 1 : 0;
      matRayon.side = dedans ? THREE.BackSide : THREE.FrontSide;
    };
    volume.renderOrder = 5;
    volume.userData.horsOmbrage = true;
    volume.castShadow = volume.receiveShadow = false;
    vitre.add(volume);
    rayonsSoleil.objets.push(volume);
    // Poussière : environ 60 grains par mètre carré de vitre, répartis dans le volume.
    const nombre = Math.round(Math.min(160, 60 * l * h * 2));
    const grains = [], graines = [], avances = [];
    for (let i = 0; i < nombre; i++) {
      const a = Math.random() * 0.8;
      grains.push((Math.random() - 0.5) * l * 0.9 + direction.x * a, (Math.random() - 0.5) * h * 0.9 + direction.y * a, direction.z * a);
      graines.push(Math.random()); avances.push(a);
    }
    const geoGrains = new THREE.BufferGeometry();
    geoGrains.setAttribute('position', new THREE.Float32BufferAttribute(grains, 3));
    geoGrains.setAttribute('graine', new THREE.Float32BufferAttribute(graines, 1));
    geoGrains.setAttribute('avance', new THREE.Float32BufferAttribute(avances, 1));
    const poussiere = new THREE.Points(geoGrains, matPoussiere);
    poussiere.frustumCulled = false;
    vitre.add(poussiere);
    rayonsSoleil.objets.push(poussiere);
  }
}
function majRayons(t, visite) {
  if (!rayonsSoleil.faits) construireRayons();
  rayonsSoleil.temps.value = t / 1000;
  // Seulement en visite : vus de haut, ces volumes ressembleraient à des plaques claires.
  rayonsSoleil.force.value = visite ? 0.33 * rayonsSoleil.reglage : 0;
}

// (02/12) Lumière de chaque pièce, façon Half-Life: Alyx : à l'entrée dans une pièce, on la
// photographie dans les 6 directions depuis son centre (à 1,40 m du sol). Cette photo sert
// (1) de lumière qui rebondit : un mur jaune teinte la pièce, un couloir sans fenêtre est
// plus sombre ; (2) de reflets justes sur le carrelage, l'inox, les vitres et les laques.
// Deux prises de suite : la seconde voit la pièce déjà éclairée par la première (2 rebonds).
// Gardée en mémoire par pièce ; refaite si la lumière, la phase ou une peinture change.
// « var » : reglerLampes peut appeler invaliderSondes pendant la construction, avant cette ligne.
var sondes = { ciel: scene.environment, cache: new Map(), cle: '', version: 0 };
window.sondesLumiere = sondes; // essais depuis la console
function invaliderSondes() {
  if (!sondes) return;
  sondes.version++;
  for (const t of sondes.cache.values()) t.dispose();
  sondes.cache.clear();
  for (const v of sondes.volumes?.values() || []) v.textures?.forEach(t => t.dispose());
  sondes.volumes?.clear();
}
function boitePiece(p, sol) {
  const xs = p.poly.map(a => M(a[0])), zs = p.poly.map(a => -M(a[1]));
  return {
    min: new THREE.Vector3(Math.min(...xs), sol, Math.min(...zs)),
    max: new THREE.Vector3(Math.max(...xs), sol + H, Math.max(...zs)),
  };
}
function photographierPiece(boite) {
  if (!sondes.camera) {
    // 64 pixels par face sur téléphone, 128 sur PC : une lumière diffuse n'a pas besoin de plus.
    const taille = matchMedia('(pointer: coarse)').matches ? 64 : 128;
    sondes.cible = new THREE.WebGLCubeRenderTarget(taille, { type: THREE.HalfFloatType });
    sondes.camera = new THREE.CubeCamera(0.05, 200, sondes.cible);
    sondes.generateur = new THREE.PMREMGenerator(rendu);
  }
  const centre = boite.min.clone().add(boite.max).multiplyScalar(0.5);
  sondes.camera.position.set(centre.x, boite.min.y + 1.4, centre.z);
  // En casque, la prise de vue doit se faire hors du mode VR (sinon elle part dans le casque).
  const vr = rendu.xr.enabled;
  rendu.xr.enabled = false;
  let photo = null;
  for (let rebond = 0; rebond < (TELEPHONE ? 1 : 2); rebond++) { // téléphone : un seul rebond
    scene.environment = photo ? photo.texture : sondes.ciel;
    sondes.camera.update(rendu, scene);
    const suivante = sondes.generateur.fromCubemap(sondes.cible.texture);
    photo?.dispose();
    photo = suivante;
  }
  rendu.xr.enabled = vr;
  return photo;
}
function majSonde(dedans) {
  const ici = dedans ? pieceDuJoueur() : null;
  const cle = ici ? `${ici.nom}|${joueur.niveau}|${phase}|${sondes.version}` : 'ciel';
  if (cle === sondes.cle) { if (ici) avancerVolume(cle); return; }
  sondes.cle = cle;
  boiteReflet.volumeActif.value = 0; // nouvelle pièce : sa grille se mesure d'abord (avancerVolume)
  if (!ici) {
    scene.environment = sondes.ciel;
    boiteReflet.boiteActive.value = 0;
    lumiereCiel.intensity = 0.45 * (0.25 + 0.75 * soleilReel.force); // (04/12) plus sombre la nuit
    return;
  }
  const boite = boitePiece(ici, joueur.niveau === 1 ? BASE_ETAGE : 0);
  boiteReflet.boiteActive.value = 0; // la prise de vue elle-même se fait sans recalage
  if (!sondes.cache.has(cle)) sondes.cache.set(cle, photographierPiece(boite));
  scene.environment = sondes.cache.get(cle).texture;
  boiteReflet.boiteMin.value.copy(boite.min);
  boiteReflet.boiteMax.value.copy(boite.max);
  boiteReflet.boiteCentre.value.set((boite.min.x + boite.max.x) / 2, boite.min.y + 1.4, (boite.min.z + boite.max.z) / 2);
  boiteReflet.boiteActive.value = 1;
  // La photo de la pièce apporte déjà la lumière qui rebondit : le « ciel partout » est réduit.
  lumiereCiel.intensity = 0.2 * (0.25 + 0.75 * soleilReel.force);
  sondes.piece = ici;
  sondes.boite = boite;
}

// (02/12) Grille de sondes de la pièce (voir boiteReflet) : points tous les 1,20 m environ, à
// 30 cm des murs, sur deux hauteurs (60 cm et 1,70 m ; à 2 m, trop près des spots, le plafond
// ressortait trop clair). Mesurée petit à petit, quelques points par
// image (un seul en casque) pour ne jamais figer l'affichage ; la grille s'allume une fois
// complète. Un point hors de la pièce (pièce en L) prend la moyenne des autres.
sondes.volumes = new Map();
function preparerVolume(piece, boite) {
  const marge = 0.3, points = [];
  const x0 = boite.min.x + marge, x1 = boite.max.x - marge, z0 = boite.min.z + marge, z1 = boite.max.z - marge;
  const nx = THREE.MathUtils.clamp(Math.round((x1 - x0) / 1.2) + 1, 2, 7);
  const nz = THREE.MathUtils.clamp(Math.round((z1 - z0) / 1.2) + 1, 2, 7);
  const hauteurs = [boite.min.y + 0.6, boite.min.y + 1.7], ny = hauteurs.length;
  // Ordre d'une texture 3D : x d'abord, puis la hauteur, puis z.
  for (let iz = 0; iz < nz; iz++) for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const x = x0 + (x1 - x0) * ix / (nx - 1), z = z0 + (z1 - z0) * iz / (nz - 1);
    points.push({ position: new THREE.Vector3(x, hauteurs[iy], z), valide: dans(piece.poly, x * 100, -z * 100), sh: null });
  }
  return { points, indice: 0, pret: false, taille: new THREE.Vector3(nx, ny, nz),
    min: new THREE.Vector3(x0, hauteurs[0], z0), max: new THREE.Vector3(x1, hauteurs[ny - 1], z1), textures: null };
}
function mesurerPoint(point) {
  if (!sondes.cameraPoint) {
    sondes.ciblePoint = new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType });
    sondes.cameraPoint = new THREE.CubeCamera(0.05, 200, sondes.ciblePoint);
  }
  sondes.cameraPoint.position.copy(point.position);
  const vr = rendu.xr.enabled;
  rendu.xr.enabled = false;
  sondes.cameraPoint.update(rendu, scene);
  rendu.xr.enabled = vr;
  point.sh = LightProbeGenerator.fromCubeRenderTarget(rendu, sondes.ciblePoint).sh.coefficients.slice(0, 4).map(c => c.clone());
}
function finirVolume(v) {
  const valides = v.points.filter(p => p.sh);
  const moyenne = [0, 1, 2, 3].map(k => valides.reduce((s, p) => s.add(p.sh[k]), new THREE.Vector3()).divideScalar(Math.max(1, valides.length)));
  v.textures = [0, 1, 2, 3].map(k => {
    const donnees = new Uint16Array(v.points.length * 4);
    v.points.forEach((p, i) => {
      const c = p.sh ? p.sh[k] : moyenne[k];
      donnees[i * 4] = THREE.DataUtils.toHalfFloat(c.x);
      donnees[i * 4 + 1] = THREE.DataUtils.toHalfFloat(c.y);
      donnees[i * 4 + 2] = THREE.DataUtils.toHalfFloat(c.z);
      donnees[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    });
    const t = new THREE.Data3DTexture(donnees, v.taille.x, v.taille.y, v.taille.z);
    t.type = THREE.HalfFloatType;
    t.minFilter = t.magFilter = THREE.LinearFilter; // mélange doux entre deux points de mesure
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  });
  v.pret = true;
}
function avancerVolume(cle) {
  if (TELEPHONE) return; // (02/12) téléphone : une seule sonde par pièce suffit (fluidité d'abord)
  let v = sondes.volumes.get(cle);
  if (!v) sondes.volumes.set(cle, v = preparerVolume(sondes.piece, sondes.boite));
  if (!v.pret) {
    boiteReflet.volumeActif.value = 0; // mesures faites sans la grille (pas de boucle sur elle-même)
    const parImage = rendu.xr.isPresenting ? 1 : 4;
    for (let k = 0; k < parImage && v.indice < v.points.length; k++) {
      const point = v.points[v.indice++];
      if (point.valide) mesurerPoint(point);
    }
    if (v.indice < v.points.length) return;
    finirVolume(v);
  }
  if (boiteReflet.volumeActif.value === 1 && boiteReflet.volumeSh0.value === v.textures[0]) return;
  ['volumeSh0', 'volumeSh1', 'volumeSh2', 'volumeSh3'].forEach((nom, k) => { boiteReflet[nom].value = v.textures[k]; });
  boiteReflet.volumeMin.value.copy(v.min);
  boiteReflet.volumeMax.value.copy(v.max);
  boiteReflet.volumeTaille.value.copy(v.taille);
  boiteReflet.volumeActif.value = sondes.grilleCoupee ? 0 : 1;
}

// Suivi VR affiché sur l'écran du PC (diagnostic : le casque ne montre pas les erreurs).
const suiviVR = document.createElement('div');
suiviVR.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;background:#000c;color:#0f0;font:13px monospace;padding:6px 8px;border-radius:6px;display:none;white-space:pre';
document.body.append(suiviVR);
const etatVR = { images: 0, etape: '', erreur: '' };
function majSuiviVR() {
  suiviVR.style.display = 'block';
  suiviVR.textContent = `VR : ${etatVR.etape}\nimages envoyées : ${etatVR.images}${etatVR.yeux ? `\nyeux à ${etatVR.yeux.toFixed(2).replace('.', ',')} m du sol${etatVR.assis ? ' (mode assis : vue relevée)' : ''}` : ''}${etatVR.msOutils !== undefined ? `\ncalcul par image : ${etatVR.msOutils} ms${etatVR.holoMs ? ` (hologramme construit en ${etatVR.holoMs} ms)` : ''}` : ''}${etatVR.boutons ? `\ndernier bouton : ${etatVR.boutons}` : ''}${etatVR.erreur ? '\nERREUR : ' + etatVR.erreur : ''}`;
}
addEventListener('error', e => { etatVR.erreur = String(e.message || e.error); majSuiviVR(); });
addEventListener('unhandledrejection', e => { etatVR.erreur = String(e.reason?.message || e.reason); majSuiviVR(); });
setInterval(() => { if (etatVR.etape) majSuiviVR(); }, 500);
function erreurVR(err) {
  etatVR.erreur = String(err?.message || err);
  if (erreurVR.vue) return;
  erreurVR.vue = true;
  console.error(err);
  boutonVR.textContent = '🥽 VR : erreur';
  boutonVR.title = String(err?.stack || err);
}

// ---------- Réalité virtuelle (casque SteamVR, via WebXR dans Chrome ou Edge) ----------
// Bouton 🥽 VR : on entre dans la maison à taille réelle, au point de visite. Joystick gauche :
// marcher (dans la direction du regard), clic du joystick gauche : assis / debout ; joystick
// droit : tourner par crans de 30°, clic du joystick droit : basculer Avant / Après, bouton A/B
// de la manette droite : plafond de la cuisine suivant. Les murs et l'escalier se gèrent comme en visite.
rendu.xr.enabled = true;
rendu.xr.setReferenceSpaceType('local-floor');
// Index : 2 écrans 1440 × 1600 à 90-144 Hz. Images allégées (70 % de la définition demandée par
// SteamVR, rendu fovéal) et sans ombres pendant la visite au casque, sinon le PC ne suit pas.
// 23/11 : Index + RTX 3070 → pleine définition demandée par SteamVR (plus net) maintenant que
// l'hologramme ne coûte plus rien.
rendu.xr.setFramebufferScaleFactor(0.8);
rendu.xr.setFoveation(1);
// Ombres figées en casque (calculées une fois, plus à chaque image) : pas de recompilation des
// matériaux comme en les coupant, qui bloquait Chrome au passage en VR.
rendu.xr.addEventListener('sessionstart', () => { rendu.shadowMap.autoUpdate = false; rendu.shadowMap.needsUpdate = true; erreurVR.vue = false; });
rendu.xr.addEventListener('sessionend', () => { rendu.shadowMap.autoUpdate = !TELEPHONE; rendu.shadowMap.needsUpdate = true; });
const chariot = new THREE.Group();
const camXR = new THREE.PerspectiveCamera(70, 1, 0.05, 120);
chariot.add(camXR);
scene.add(chariot);
let lacetChariot = 0, cranTourne = 0;
const qTete = new THREE.Quaternion(), eTete = new THREE.Euler();
function majVR(dt) {
  // Direction du regard (lacet de la tête dans la maison) : la marche suit le regard.
  camXR.getWorldQuaternion(qTete);
  eTete.setFromQuaternion(qTete, 'YXZ');
  joueur.lacet = eTete.y;
  marche.x = 0; marche.y = 0;
  const appuyes = [];
  for (const src of rendu.xr.getSession()?.inputSources || []) {
    // Diagnostic (19/11) : boutons appuyés par manette, affichés sur l'écran du PC.
    const b = (src.gamepad?.buttons || []).map((x, i) => (x.pressed ? i : null)).filter(i => i !== null);
    if (b.length) appuyes.push(`${src.handedness === 'right' ? 'droite' : 'gauche'} ${b.join(',')}`);
    const a = src.gamepad?.axes;
    if (!a || a.length < 4) continue;
    const ax = Math.abs(a[2]) > 0.15 ? a[2] : 0, ay = Math.abs(a[3]) > 0.15 ? a[3] : 0;
    if (src.handedness === 'right') {
      // Clic du joystick droit : bascule Avant / Après (sur front montant).
      const clic = !!src.gamepad.buttons?.[3]?.pressed;
      if (clic && !majVR.clic) document.querySelector(`[data-phase="${phase === 'apres' ? 'avant' : 'apres'}"]`)?.click();
      majVR.clic = clic;
      // Bouton A ou B de la manette droite : plafond de la cuisine suivant (Yoann, 19/11),
      // comme le sélecteur « 🎨 Plafond cuisine » de l'écran, qui suit le même choix.
      // Sur l'Index, Chrome remonte A comme B sous le seul numéro 4 (relevé le 19/11) : A ou B.
      const boutonB = !!(src.gamepad.buttons?.[4]?.pressed || src.gamepad.buttons?.[5]?.pressed);
      // Outil peinture en main : A/B annule le dernier coup de bombe (au lieu du plafond).
      if (boutonB && !majVR.boutonB && outilDroit === 'peinture') annulerPeinture();
      else if (boutonB && !majVR.boutonB && outilDroit === 'metre') { remettreMetre(); mesureVR.txt = ''; majAideVR(); }
      else if (boutonB && !majVR.boutonB && outilDroit === 'carrelage') poseSuivanteVR(); // (Claude, 29/12/2026) pose suivante, sous les pieds
      // Outil réserves : A/B passe à l'artisan suivant (celui des prochaines punaises).
      else if (boutonB && !majVR.boutonB && outilDroit === 'reserve') {
        reserves.artisan = ARTISANS[(ARTISANS.indexOf(reserves.artisan) + 1) % ARTISANS.length]; majAideVR();
        afficherOutilJusqua = performance.now() + 1500;
      }
      // Outil coupe : A/B passe au sens suivant (hauteur, nord-sud, ouest-est).
      else if (boutonB && !majVR.boutonB && outilDroit === 'coupe') {
        changerSensCoupe(SENS_COUPE[(SENS_COUPE.indexOf(coupe.sens) + 1) % SENS_COUPE.length].id);
        if (!coupe.actif) basculerCoupe(true);
        majAideVR(); afficherOutilJusqua = performance.now() + 1500;
      }
      // Outil son : A/B passe du test des voies à la musique (et relance si ça joue).
      else if (boutonB && !majVR.boutonB && outilDroit === 'son') {
        const i = MODES_SON.findIndex(x => x.mode === sonVR.mode && x.zone === sonVR.zone), s = MODES_SON[(i + 1) % MODES_SON.length];
        const relancer = sonVR.actif && s.mode !== sonVR.mode;
        sonVR.mode = s.mode; sonVR.zone = s.zone; majVolumeSon(); majAideVR();
        if (relancer) lancerSon();
      }
      else if (boutonB && !majVR.boutonB && outilDroit === 'main' && (etatVR.assisSur || majOutilsVR.siege)) {
        if (etatVR.assisSur) seLever(); else sAsseoir(majOutilsVR.siege);
      }
      else if (boutonB && !majVR.boutonB && outilDroit === 'main' && majOutilsVR.table) {
        basculerRallonge(majOutilsVR.table);
        majOutilsVR.table = null; // l'aide se réécrit à l'image suivante (déplier / replier)
      }
      else if (boutonB && !majVR.boutonB && outilDroit === 'main') annulerDeplacementVR();
      // Outil électricité : A/B passe au type de point suivant.
      else if (boutonB && !majVR.boutonB && outilDroit === 'electricite') {
        typeVR = TYPES_VR[(TYPES_VR.indexOf(typeVR) + 1) % TYPES_VR.length]; majAideVR();
        afficherOutilJusqua = performance.now() + 1500;
      }
      else if (boutonB && !majVR.boutonB) {
        const c = choixPlafond(), sel = majSelecteurPlafond.el;
        if (c) {
          const i = c.liste.findIndex(v => v.nom === appliquerPlafond.nom);
          const suivant = c.liste[(i + 1) % c.liste.length].nom;
          if (sel) { sel.value = suivant; sel.dispatchEvent(new Event('change')); } else appliquerPlafond(suivant);
        }
      }
      majVR.boutonB = boutonB;
      // Tourner par crans (plus confortable qu'une rotation continue en casque). Meuble tenu à la
      // gâchette : le joystick droit le fait pivoter de 15° par cran au lieu de tourner la vue.
      // Joystick droit vers le haut / le bas : outil suivant / précédent de la main droite.
      if (outilDroit === 'coupe' && coupe.actif && Math.abs(ay) > 0.3 && Math.abs(ax) < 0.4) {
        // (04/12) Coupe : le joystick la fait monter / descendre (ou avancer) à 1 m par seconde.
        const [a, b] = bornesCoupe();
        coupe.valeur = Math.min(b, Math.max(a, coupe.valeur - ay * dt)); appliquerCoupe(); majAideVR();
      } else if (outilDroit === 'son' && Math.abs(ay) > 0.3 && Math.abs(ax) < 0.4) {
        sonVR.volume = Math.min(1, Math.max(0, sonVR.volume - ay * dt * 0.5)); majVolumeSon(); majAideVR();
      } else if (Math.abs(ay) > 0.7 && Math.abs(ax) < 0.4 && cranTourne <= 0 && !saisieVR) {
        changerOutilDroit(ay < 0 ? 1 : -1);
        cranTourne = 0.4;
      }
      if (Math.abs(ax) > 0.6 && cranTourne <= 0) {
        if (saisieVR) {
          const u = saisieVR.g.userData;
          bougerMeuble(saisieVR.g, u.x, u.y, ((u.angle - Math.sign(ax) * 15) % 360 + 360) % 360);
          cadre.setFromObject(saisieVR.g);
        } else lacetChariot -= Math.sign(ax) * Math.PI / 6;
        cranTourne = 0.35;
      }
    } else {
      marche.x = ax; marche.y = ay;
      if (etatVR.assisSur && Math.hypot(ax, ay) > 0.5) seLever();
      // Clic du joystick gauche : bascule assis / debout (Yoann, 19/11). Assis : la vue est
      // remontée à 1,65 m quelle que soit la hauteur du casque ; debout : vraie hauteur.
      const clicG = !!src.gamepad.buttons?.[3]?.pressed;
      if (clicG && !majVR.clicG) {
        const brut = camXR.position.y;
        etatVR.assis = etatVR.assis ? 0 : Math.max(0, 1.65 - brut);
      }
      majVR.clicG = clicG;
    }
  }
  if (appuyes.length) etatVR.boutons = appuyes.join(' / ');
  cranTourne -= dt;
  if (!etatVR.assisSur) majVisite(dt);
  // Mode assis (Sophie, 19/11) : si les yeux sont sous 1,40 m au départ (personne assise),
  // la vue est remontée à 1,65 m, hauteur d'un adulte debout. Décidé une fois, 1 s après l'entrée.
  if (etatVR.assis === undefined && etatVR.images > 60 && camXR.position.y > 0.3) {
    etatVR.assis = camXR.position.y < 1.4 ? 1.65 - camXR.position.y : 0;
  }
  chariot.position.set(joueur.x, joueur.alt + (etatVR.assis || 0), joueur.z);
  chariot.rotation.y = lacetChariot;
  // Hauteur réelle des yeux au-dessus du sol de la maison (contrôle d'échelle : si elle dépasse
  // la vraie taille, le sol de SteamVR est mal calé et la maison paraît plus petite).
  etatVR.yeux = camXR.position.y + (etatVR.assis || 0);
  try { majOutilsVR(); } catch (err) { erreurVR(err); }
  return camXR;
}

// ---------- VR (refonte du 23/11 au soir, retours de Yoann) : vraies mains, sac à dos, aide ----------
// Mains : modèles WebXR « generic-hand » (licence MIT), squelette complet ; les doigts se ferment
// avec la gâchette (index) et la poignée (autres doigts). Toutes les commandes sont sur la main
// droite ; la main gauche porte un panneau d'aide (outil en cours + que fait chaque bouton).
// Sac à dos : main droite au-dessus de l'épaule droite + gâchette = le menu des outils s'ouvre
// devant soi ; on vise une tuile, gâchette = on prend l'outil.
let saisieVR = null;
const outilsVR = new THREE.Group();
chariot.add(outilsVR);
const marquerOutil = o => { o.traverse(x => { x.userData.outilVR = true; }); return o; };
const chargeurMains = new GLTFLoader();
const URL_MAINS = 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0/dist/profiles/generic-hand/';
const DOIGTS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'], PHALANGES = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal'];
// Pose dans l'espace « grip » de la manette : doigts vers l'avant (-Z), paume tournée vers le
// manche (-X pour la droite, +X pour la gauche), poignet un peu en arrière du manche.
// (03/12) Les mains portent des gants façon Half-Life: Alyx (gant.js) ; l'écran bleu du gant
// gauche montre l'outil de la main droite.
let ecrireEcranGauche = null;
function mainVR(droite) {
  const g = new THREE.Group();
  g.userData.os = {};
  chargeurMains.load(URL_MAINS + (droite ? 'right' : 'left') + '.glb', gl => {
    const h = gl.scene;
    h.traverse(o => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; }
      if (o.isBone) { g.userData.os[o.name] = o; o.userData.repos = o.quaternion.clone(); o.userData.reposPos = o.position.clone(); }
    });
    const gant = habillerGant(h, droite, { normaleTissu: texturePhoto('tissu-normale', 4) });
    if (!droite && gant.ecrireEcran) { ecrireEcranGauche = gant.ecrireEcran; majAideVR(); }
    h.rotation.set(0, 0, droite ? -Math.PI / 2 : Math.PI / 2);
    h.position.set(droite ? 0.025 : -0.025, -0.01, 0.075);
    g.add(marquerOutil(h));
  }, undefined, err => erreurVR(err));
  return marquerOutil(g);
}
// (02/12) Pliage en chaîne. Dans ce modèle, les os des doigts ne sont PAS reliés entre eux (tous
// enfants directs de l'armature) : tourner une phalange ne déplaçait pas la suivante, chaque
// morceau pivotait sur place et le doigt paraissait cassé, surtout vu du dessus. Désormais on
// part de la base du doigt : chaque articulation plie autour de son axe (X local de l'os,
// flexion vers la paume) et entraîne toutes les phalanges suivantes, comme un vrai doigt.
const qCumul = new THREE.Quaternion(), qPli = new THREE.Quaternion(), vAxe = new THREE.Vector3(), vPos = new THREE.Vector3(), vEcart = new THREE.Vector3();
function plierDoigt(os, noms, angles) {
  const chaine = noms.map(n => os[n]);
  if (chaine.some(o => !o?.userData.reposPos)) return;
  qCumul.identity();
  vPos.copy(chaine[0].userData.reposPos);
  chaine.forEach((o, i) => {
    if (i > 0) vPos.add(vEcart.copy(o.userData.reposPos).sub(chaine[i - 1].userData.reposPos).applyQuaternion(qCumul));
    if (i < angles.length) {
      vAxe.set(1, 0, 0).applyQuaternion(o.userData.repos).applyQuaternion(qCumul).normalize();
      qCumul.premultiply(qPli.setFromAxisAngle(vAxe, -angles[i]));
    }
    o.position.copy(vPos);
    o.quaternion.copy(qCumul).multiply(o.userData.repos);
  });
}
function plierMain(main, gachette, poigne) {
  const os = main?.userData.os;
  if (!os) return;
  DOIGTS.forEach((d, k) => {
    // Repos : main posée autour du manche ; l'index suit la gâchette, les autres la poignée.
    // Répartition d'un vrai doigt : la 2e phalange plie le plus, la dernière le moins.
    const f = k === 0 ? 0.25 + gachette * 0.75 : 0.45 + poigne * 0.55;
    plierDoigt(os, [...PHALANGES, 'tip'].map(p => `${d}-${p}`), [f * 1.35, f * 1.6, f * 0.9]);
  });
  const p = 0.5 + poigne * 0.5;
  plierDoigt(os, ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'].map(n => `thumb-${n}`), [p * 0.3, p * 0.5, p * 0.6]);
}
// Panneau de texte (plan, toujours lisible) : lignes, la première en gros.
function panneauVR(l, h, px = 512) {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / l);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false }));
  m.renderOrder = 20;
  m.userData.ecrire = (lignes, { fond = 'rgba(18,22,27,0.88)', couleur = '#ffffff', titre = '#ffd84a' } = {}) => {
    const cle = JSON.stringify([lignes, fond]);
    if (m.userData.cle === cle) return;
    m.userData.cle = cle;
    const x = c.getContext('2d'), W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    x.fillStyle = fond; x.beginPath(); x.roundRect(4, 4, W - 8, H - 8, Math.min(W, H) * 0.08); x.fill();
    const n = lignes.length, haut = H / (n + 0.6);
    lignes.forEach((ligne, i) => {
      x.fillStyle = i === 0 ? titre : couleur;
      x.font = `${i === 0 ? 'bold ' : ''}${Math.round(haut * (i === 0 ? 0.62 : 0.5))}px system-ui`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(ligne, W / 2, haut * (i + 0.8), W - 24);
    });
    t.needsUpdate = true;
  };
  return m;
}
// Étiquette (sprite) toujours face au regard, pour les mesures.
function etiquetteVR(l = 0.22, h = 0.065) {
  const c = document.createElement('canvas'); c.width = 384; c.height = Math.round(384 * h / l);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(l, h, 1); s.renderOrder = 21;
  s.userData.ecrire = txt => {
    if (s.userData.txt === txt) return;
    s.userData.txt = txt;
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = 'rgba(18,22,27,0.9)'; x.beginPath(); x.roundRect(4, 4, c.width - 8, c.height - 8, 22); x.fill();
    x.fillStyle = '#ffd84a'; x.font = `bold ${Math.round(c.height * 0.55)}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(txt, c.width / 2, c.height / 2 + 2);
    t.needsUpdate = true;
  };
  return marquerOutil(s);
}
const enCm = d => `${Math.round(d * 100).toLocaleString('fr-FR')} cm`;
// Une manette : rayon (espace « target ray »), main (espace « grip »).
const manettesVR = [0, 1].map(i => {
  const ray = rendu.xr.getController(i), grip = rendu.xr.getControllerGrip(i);
  outilsVR.add(ray, grip);
  const ligne = marquerOutil(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 })));
  ligne.visible = false; ray.add(ligne);
  const bout = marquerOutil(new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false })));
  bout.visible = false; scene.add(bout);
  const m = { ray, grip, ligne, bout, main: null, src: null };
  ray.addEventListener('connected', e => {
    m.src = e.data;
    if (m.main) grip.remove(m.main);
    m.main = mainVR(e.data.handedness === 'right');
    grip.add(m.main);
    if (e.data.handedness === 'left') grip.add(aideVR);
  });
  ray.addEventListener('disconnected', () => { m.src = null; });
  return m;
});
const rayVR = new THREE.Raycaster(), matRay = new THREE.Matrix4();
const estVu = o => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
function viser(m, cibles) {
  matRay.identity().extractRotation(m.ray.matrixWorld);
  rayVR.ray.origin.setFromMatrixPosition(m.ray.matrixWorld);
  rayVR.ray.direction.set(0, 0, -1).applyMatrix4(matRay);
  rayVR.far = 30;
  rayVR.camera = camXR; // les étiquettes (sprites) en ont besoin pour être testées (erreur du 23/11)
  for (const h of rayVR.intersectObjects(cibles, true)) {
    if (h.object.userData.outilVR || h.object.isSprite || h.object.isLine || !estVu(h.object) || h.object.material?.visible === false) continue;
    return h;
  }
  return null;
}
// Rayon : longueur jusqu'au point visé, petite bille au bout.
function montrerRayon(m, h, couleur = '#ffffff') {
  m.ligne.visible = true;
  m.ligne.material.color.set(couleur);
  m.ligne.scale.z = h ? h.distance : 4;
  m.bout.visible = !!h;
  if (h) { m.bout.position.copy(h.point); m.bout.material.color.set(couleur); }
}
const meubleDe = o => { while (o && !meubles.includes(o)) o = o.parent; return o; };
const vTete = new THREE.Vector3(), vRegard = new THREE.Vector3(), vMain = new THREE.Vector3();
// Panneau d'aide au-dessus du poignet gauche (tourné vers soi quand on lève la main).
const aideVR = panneauVR(0.17, 0.11);
aideVR.position.set(0, 0.075, 0.04); aideVR.rotation.x = -0.9;
marquerOutil(aideVR);

// ---------- VR, lot 2 (23/11) : bombe de peinture et nuancier ----------
// Outils de la main droite (joystick droit haut / bas) : main (attraper) ou bombe de peinture.
// Nuancier au poignet gauche (visible avec la bombe) : on vise une pastille + gâchette pour
// prendre la teinte, puis on vise un mur + gâchette (tenue) pour le peindre. A/B : annuler.
// Teintes APPROCHÉES (écran ≠ échantillon) : les références du nuancier PPG Chromatic 2023
// sont à relever et à mettre en face de chaque pastille (ref).
const TEINTES_VR = [
  { nom: 'Vert Cardère (cuisine)', hex: '#aecba0' }, { nom: 'Beige clair (séjour)', hex: '#ece4d4' },
  { nom: 'Bleu gris', hex: '#8d9cab' }, { nom: 'Blanc cassé', hex: '#f2efe8' },
  { nom: 'Lin', hex: '#e3d7c3' }, { nom: 'Grège', hex: '#c9bba6' },
  { nom: 'Terracotta doux', hex: '#c97b5a' }, { nom: 'Vert sauge', hex: '#9fae8f' },
  { nom: 'Vert olive', hex: '#7d8455' }, { nom: 'Bleu canard', hex: '#2f6670' },
  { nom: 'Anthracite', hex: '#4a4d50' }, { nom: 'Ocre', hex: '#c9a25a' },
];
const OUTILS_DROITE = [{ id: 'main', nom: '✋ Main' }, { id: 'metre', nom: '📏 Mètre' }, { id: 'peinture', nom: '🎨 Peinture' }, { id: 'electricite', nom: '⚡ Électricité' }, { id: 'son', nom: '🔊 Son' }, { id: 'reserve', nom: '📍 Réserves' }, { id: 'coupe', nom: '✂️ Coupe' }, { id: 'carnet', nom: '🎤 Carnet' }, { id: 'carrelage', nom: '🧱 Carrelage' }];

// ---------- VR, lot 6 (23/11) : son spatial des enceintes ----------
// Outil 🔊 : gâchette = lancer / arrêter ; A/B = mode « test des voies » (bruit rose enceinte par
// enceinte, comme le calibrage d'un ampli) ou « musique » (petit morceau synthétisé, libre de
// droits). Chaque enceinte posée (Focal, arrières…) est une source placée à sa vraie position ;
// le son change avec la position de la tête. Réverbération simple de pièce (indicative : ce n'est
// pas une simulation acoustique des matériaux).
const sonVR = { ctx: null, listener: null, mode: 'voies', actif: false, sources: [], minuterie: null };
function preparerSon() { // appelé au clic sur 🥽 VR (geste utilisateur exigé pour l'audio)
  if (sonVR.listener) { sonVR.listener.context.resume(); return; }
  sonVR.listener = new THREE.AudioListener();
  camXR.add(sonVR.listener);
  sonVR.ctx = sonVR.listener.context;
  // Réverbération : réponse impulsionnelle de bruit décroissant (~0,6 s, séjour meublé).
  const d = sonVR.ctx.sampleRate * 0.6, ir = sonVR.ctx.createBuffer(2, d, sonVR.ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < d; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d, 3); }
  sonVR.reverb = sonVR.ctx.createConvolver(); sonVR.reverb.buffer = ir;
  const retour = sonVR.ctx.createGain(); retour.gain.value = 0.25;
  sonVR.reverb.connect(retour); retour.connect(sonVR.listener.getInput());
}
function enceintesPosees() {
  return meubles.filter(g => g.visible && !g.userData.places[phase]?.reserve && /enceinte|focal/i.test(g.userData.meuble.id + ' ' + g.userData.meuble.modele))
    .map(g => { const b = new THREE.Box3().setFromObject(g), c = new THREE.Vector3(); b.getCenter(c); c.y = b.max.y - 0.1; return { g, c }; });
}
function bruitRose(ctx, duree) {
  const n = ctx.sampleRate * duree, buf = ctx.createBuffer(1, n, ctx.sampleRate), x = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; x[i] = (b0 + b1 + b2 + w * 0.02) * 0.5; }
  return buf;
}
function arreterSon() {
  clearTimeout(sonVR.minuterie);
  for (const s of sonVR.sources) { try { s.audio.stop?.(); } catch {} try { s.audio.disconnect?.(); } catch {} scene.remove(s.audio); }
  sonVR.sources = []; sonVR.actif = false;
  if (sonVR.lecteur) sonVR.lecteur.pause();
}
// Musique libre (24/11) : 1re Gymnopédie d'Erik Satie au piano, enregistrement Musopen (Robin
// Alciatore), domaine public, hébergée par Wikimedia Commons (lecture autorisée depuis la page).
const MUSIQUE_VR = { titre: 'Satie, Gymnopédie n° 1', url: 'https://upload.wikimedia.org/wikipedia/commons/9/90/Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg' };
// Zones du Marantz : salon (Chorus avant, IW6 arrière, caisson) et salle à manger (zone 2 : IW6
// sur les poteaux). Choix au bouton A/B, volume au joystick droit (haut / bas).
const ZONES_SON = [{ id: 'salon', nom: 'salon' }, { id: 'repas', nom: 'salle à manger' }, { id: 'deux', nom: 'les deux zones' }];
const MODES_SON = [...ZONES_SON.map(z => ({ mode: 'musique', zone: z.id, nom: `🎵 Musique · ${z.nom}` })), { mode: 'voies', zone: 'deux', nom: '🔈 Test des voies' }];
sonVR.zone = 'salon'; sonVR.mode = 'musique'; sonVR.volume = 0.6;
const zoneEnceinte = e => (/repas/.test(e.g.userData.meuble.id) ? 'repas' : 'salon');
const gainZone = z => (sonVR.zone === 'deux' || sonVR.zone === z ? 1 : 0);
function majVolumeSon() {
  if (sonVR.maitre) sonVR.maitre.gain.setTargetAtTime(sonVR.volume, sonVR.ctx.currentTime, 0.05);
  for (const s of sonVR.sources) if (s.zone && s.gain) s.gain.gain.setTargetAtTime(gainZone(s.zone), sonVR.ctx.currentTime, 0.15);
}
function lancerSon() {
  if (!sonVR.listener) return;
  arreterSon();
  const enc = enceintesPosees();
  if (!enc.length) return;
  sonVR.actif = true;
  const source = (e, noeud) => {
    const a = new THREE.PositionalAudio(sonVR.listener);
    a.setRefDistance(1); a.setRolloffFactor(1.2); a.setDistanceModel('inverse');
    a.position.copy(e.c); scene.add(a);
    if (noeud) a.setNodeSource(noeud);
    a.getOutput().connect(sonVR.reverb);
    return a;
  };
  if (sonVR.mode === 'voies') {
    // Bruit rose 1,5 s par enceinte, à tour de rôle, en boucle.
    let k = 0;
    const suivante = () => {
      if (!sonVR.actif) return;
      sonVR.sources.forEach(s => { try { s.audio.stop(); } catch {} scene.remove(s.audio); });
      const e = enc[k++ % enc.length], a = source(e);
      a.setBuffer(bruitRose(sonVR.ctx, 1.5)); a.setVolume(sonVR.volume); a.play();
      sonVR.sources = [{ audio: a }];
      sonVR.minuterie = setTimeout(suivante, 1800);
    };
    suivante();
    return;
  }
  // Musique : un lecteur, un volume général, un gain par zone, une source par enceinte.
  const ctx = sonVR.ctx;
  if (!sonVR.lecteur) {
    sonVR.lecteur = new Audio(); sonVR.lecteur.crossOrigin = 'anonymous'; sonVR.lecteur.loop = true; sonVR.lecteur.src = MUSIQUE_VR.url;
    sonVR.noeudLecteur = ctx.createMediaElementSource(sonVR.lecteur);
    sonVR.maitre = ctx.createGain(); sonVR.noeudLecteur.connect(sonVR.maitre);
  }
  sonVR.maitre.gain.value = sonVR.volume;
  for (const e of enc) {
    const z = zoneEnceinte(e), g = ctx.createGain();
    g.gain.value = gainZone(z);
    sonVR.maitre.connect(g);
    const a = source(e, g);
    sonVR.sources.push({ audio: a, gain: g, zone: z });
  }
  sonVR.lecteur.play().catch(err => erreurVR(err));
}

// ---------- VR, lot 3 (23/11) : électricité au casque et câblage automatique ----------
// Outil ⚡ : on vise un mur, gâchette = pose du point choisi à l'endroit exact visé (hauteur
// comprise) ; point lumineux : on vise le plafond ou le sol. A/B = type suivant. Gâchette sur un
// point « à ajouter » = on l'efface (les points relevés existants ne s'effacent pas au casque).
const TYPES_VR = ['prise', 'prise2', 'inter', 'vav', 'rj45', 'hp', 'hp4', 'applique', 'lum'];
let typeVR = 'prise';
function poserPointVR(h) {
  const s = elec(), t = TYPES_ELEC[typeVR];
  const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  const niv = h.object.userData.niveau === 1 || h.point.y > BASE_ETAGE - 0.05 ? 1 : 0, sol = niv ? BASE_ETAGE : 0;
  const etat = phase === 'apres' ? 'nouveau' : 'existant', id = 'e' + Date.now().toString(36);
  let p;
  if (t.plafond) {
    if (Math.abs(n.y) < 0.5) return false; // un point lumineux se vise au plafond ou au sol
    p = { id, type: typeVR, etat, x: Math.round(h.point.x * 1000) / 10, y: Math.round(-h.point.z * 1000) / 10, z: t.z, a: 0, niv };
  } else {
    if (Math.abs(n.y) > 0.3) return false; // il faut une face verticale (mur, cloison)
    n.y = 0; n.normalize();
    p = { id, type: typeVR, etat, x: Math.round((h.point.x + n.x * 0.006) * 1000) / 10, y: Math.round(-(h.point.z + n.z * 0.006) * 1000) / 10,
      z: Math.max(5, Math.round((h.point.y - sol) * 100)), a: Math.round(Math.atan2(n.x, n.z) * 1000) / 1000, niv };
  }
  s.points.push(p); dessinerPoint(p); sauverElec(); majElec();
  return true;
}
function effacerPointVR(p) {
  const s = elec();
  if (p.etat !== 'nouveau') return false;
  s.points.splice(s.points.indexOf(p), 1);
  s.groupe.remove(s.meshes.get(p.id)); s.meshes.delete(p.id);
  sauverElec(); majElec();
  return true;
}
// Câblage automatique : chaque prise haut-parleur est reliée au plastron 4 HP le plus proche
// du même niveau (le bornier du home cinéma) : descente à 5 cm du sol, trajet au ras du sol,
// remontée au plastron. Trait pointillé orange, visible avec ⚡ (écran) ou l'outil ⚡ (casque).
const cablage = new THREE.Group();
scene.add(cablage);
function majCablage(montrer) {
  cablage.clear();
  cablage.visible = montrer;
  if (!montrer) return;
  const s = elec(), vus = s.points.filter(p => s.meshes.get(p.id)?.visible);
  for (const hp of vus.filter(p => p.type === 'hp')) {
    const bornier = vus.filter(p => p.type === 'hp4' && !!p.niv === !!hp.niv)
      .sort((a, b) => Math.hypot(a.x - hp.x, a.y - hp.y) - Math.hypot(b.x - hp.x, b.y - hp.y))[0];
    if (!bornier) continue;
    const base = hp.niv ? BASE_ETAGE : 0, v = (p, z) => new THREE.Vector3(M(p.x), base + M(z), -M(p.y));
    const g = new THREE.BufferGeometry().setFromPoints([v(hp, hp.z), v(hp, 5), v(bornier, 5), v(bornier, bornier.z)]);
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: '#ff8a1f', dashSize: 0.06, gapSize: 0.04, depthTest: false }));
    l.computeLineDistances(); l.renderOrder = 5;
    cablage.add(marquerOutil(l));
  }
  // (05/12) Option « 🔌 Voir les fils » : meuble télé transparent et câbles des prises proposées
  // vers leurs appareils. Une dizaine de tubes fins sans lumière : coût négligeable par image.
  const fils = montrer && panneauElec.fils && phase === 'apres';
  meubleTransparent('meuble-tv', fils, 0.22);
  // (05/12, Yoann) Appareils branchés à demi transparents : plus visibles que le meuble, mais on voit
  // à travers eux les fils et les prises (les téléphones restent pleins, posés sur l'accoudoir).
  for (const id of new Set(CABLES_PRISES.flatMap(r => r.appareils))) if (!/iphone|android/.test(id)) meubleTransparent(id, fils, 0.5);
  if (!fils) return;
  const boite = id => {
    const g = meubles.find(m => m.userData.meuble.id === id);
    return g?.visible ? new THREE.Box3().setFromObject(g) : null;
  };
  for (const p of vus) {
    const regle = CABLES_PRISES.find(r => r.type === p.type && r.note.test(p.note || ''));
    if (!regle) continue;
    const depart = new THREE.Vector3(M(p.x), M(p.z), -M(p.y));
    const sortie = depart.clone().add(new THREE.Vector3(Math.sin(p.a), 0, Math.cos(p.a)).multiplyScalar(0.04));
    regle.appareils.forEach((id, rang) => {
      const b = boite(id);
      if (!b) return;
      // Arrivée : point de l'appareil le plus proche de la prise (le dos, en général).
      const arrivee = b.clampPoint(sortie, new THREE.Vector3());
      arrivee.x += (rang - (regle.appareils.length - 1) / 2) * 0.02; // deux câbles côte à côte
      const etapes = [depart, sortie];
      if (Math.hypot(arrivee.x - sortie.x, arrivee.z - sortie.z) > 1.2) {
        // Appareil loin du mur (téléphones) : le câble descend au sol, puis remonte le long du meuble.
        etapes.push(new THREE.Vector3(sortie.x, 0.02, sortie.z), new THREE.Vector3(arrivee.x, 0.02, arrivee.z + 0.06));
        etapes.push(new THREE.Vector3(arrivee.x, arrivee.y, arrivee.z + 0.06));
      } else etapes.push(new THREE.Vector3((sortie.x + arrivee.x) / 2, Math.min(sortie.y, arrivee.y) - 0.03, (sortie.z + arrivee.z) / 2));
      etapes.push(arrivee);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(etapes, false, 'centripetal'), 40, 0.005, 5),
        new THREE.MeshBasicMaterial({ color: regle.couleur, depthTest: false }));
      tube.renderOrder = 6; // vus à travers les appareils, comme les fils des haut-parleurs
      cablage.add(marquerOutil(tube));
    });
  }
}
// Quel appareil chaque prise proposée alimente (d'après le type et la consigne du point).
// Rouge : courant ; bleu : réseau ; blanc : antenne et USB (couleurs vives pour les repérer).
const CABLES_PRISES = [
  { type: 'prise2', note: /Marantz/, appareils: ['ampli', 'lecteur-dvd'], couleur: '#e0403a' },
  { type: 'prise2', note: /Box TV/, appareils: ['box-tv'], couleur: '#e0403a' },
  { type: 'prise2', note: /Télé/, appareils: ['tele'], couleur: '#e0403a' },
  { type: 'rj45', note: /côte à côte/, appareils: ['box-tv', 'ampli'], couleur: '#3d8bfd' },
  { type: 'rj45', note: /antenne/, appareils: ['tele'], couleur: '#f2f2f2' },
  { type: 'prise2', note: /caisson/i, appareils: ['caisson-basses'], couleur: '#e0403a' }, // (Claude, 30/12/2026) prise 19 devenue double : caisson + une lampe
  { type: 'prise', note: /USB/, appareils: ['iphone', 'android'], couleur: '#f2f2f2' },
];
// Rend un meuble transparent (matériaux clonés, originaux gardés) ou lui rend son aspect.
function meubleTransparent(id, oui, opacite = 0.22) {
  const g = meubles.find(m => m.userData.meuble.id === id);
  if (!g || !!g.userData.transparent === oui) return;
  g.userData.transparent = oui;
  g.traverse(o => {
    if (!o.isMesh) return;
    if (oui) {
      o.userData.matOrigine = o.material;
      const transparent = m => Object.assign(m.clone(), { transparent: true, opacity: opacite, depthWrite: false });
      o.material = Array.isArray(o.material) ? o.material.map(transparent) : transparent(o.material);
      o.castShadow = false;
    } else if (o.userData.matOrigine) {
      for (const m of [].concat(o.material)) m.dispose();
      o.material = o.userData.matOrigine; delete o.userData.matOrigine;
      o.castShadow = true;
    }
  });
  rendu.shadowMap.needsUpdate = true;
}
majElec.cablage =actifEcran => majCablage(actifEcran || outilDroit === 'electricite');

// ---------- Menus repliables (05/12, Yoann : « le menu cache ce qui nous intéresse ») ----------
// Dès qu'on fait tourner, zoomer ou avancer la vue, les menus ouverts se replient sur leur
// première ligne (leur titre) pour laisser voir la maquette. Toucher un menu replié le rouvre ;
// ce premier toucher ne déclenche rien d'autre. Un simple toucher sur la maquette (poser une
// prise, choisir un meuble) ne replie pas : seul un glisser, la molette ou la marche le font.
{
  const style = document.createElement('style');
  style.textContent = `.repliable{transition:max-height .2s ease,opacity .2s}
.repliable.replie{max-height:40px!important;overflow:hidden!important;opacity:.92;cursor:pointer}
.repliable.replie::after{content:'▾ ouvrir';position:absolute;right:10px;top:10px;font:600 12px system-ui;color:#f5b800;background:#1e2429;padding-left:8px}`;
  document.head.append(style);
  const replier = () => { for (const el of document.querySelectorAll('.repliable:not(.replie)')) if (el.style.display !== 'none') { el.scrollTop = 0; el.classList.add('replie'); } }; // (Claude, 29/12/2026) remonté en haut : c'est le titre qui reste visible
  // Premier toucher sur un menu replié : il se rouvre, sans activer le bouton touché.
  document.addEventListener('click', e => {
    const el = e.target.closest?.('.repliable.replie');
    if (!el) return;
    el.classList.remove('replie');
    e.stopPropagation(); e.preventDefault();
  }, true);
  let depart = null;
  rendu.domElement.addEventListener('pointerdown', e => { depart = { x: e.clientX, y: e.clientY }; });
  rendu.domElement.addEventListener('pointermove', e => {
    if (depart && Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > SEUIL_TOUCHER + 6) { replier(); depart = null; }
  });
  addEventListener('pointerup', () => { depart = null; });
  rendu.domElement.addEventListener('wheel', replier, { passive: true });
  addEventListener('keydown', e => { if (/^(Arrow|Key[ZQSDWA])/.test(e.code) && !e.target.closest?.('input, textarea')) replier(); });
}

// ---------- 🎤 Carnet vocal pour Claude (05/12, Yoann) ----------
// On dicte une demande dans la maquette ; elle part avec l'endroit où l'on est (pièce, phase,
// position, direction du regard) et l'objet visé. Sur le PC (écran ou casque Index), elle va tout
// droit dans E:\claude\applis\maison-3d\CARNET.md par le service local (outils/carnet-local.mjs) ; au
// téléphone, dans la base du foyer (ligne « carnet »), recopiée dans CARNET.md à la prochaine
// ouverture de la maquette sur le PC. Claude traite le fichier quand on lui dit « traite le carnet
// de la maison ». Reconnaissance vocale du navigateur (gratuite) ; on peut aussi taper le texte.
const CARNET_LOCAL = 'http://127.0.0.1:8798';
const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
const carnet = { reco: null, ecoute: false, texte: '', vise: '', message: '' };
const appareilCarnet = () => rendu.xr.isPresenting ? 'casque' : TELEPHONE ? 'téléphone' : 'écran du PC';
const nomDeMeuble = g => String(g.userData.meuble.nom || g.userData.meuble.id).replace(/_/g, ' ');
// Meuble auquel appartient un objet 3D touché (on remonte ses parents), sinon rien.
function meubleDeObjet(o) {
  for (let p = o; p; p = p.parent) if (meubles.includes(p)) return p;
  return null;
}
// Où est-on, que regarde-t-on : ce qui permet à Claude de retrouver l'endroit sans question.
function contexteCarnet(objetVise) {
  const visite = mode === 'visite' || rendu.xr.isPresenting;
  const x = Math.round(visite ? joueur.x * 100 : orbite.target.x * 100), y = Math.round(visite ? -joueur.z * 100 : -orbite.target.z * 100);
  const niveau = visite ? joueur.niveau || 0 : 0;
  const piece = (niveau ? piecesEtage : pieces).find(q => (!q.phase || q.phase === phase) && dans(q.poly, x, y))?.nom || 'hors des pièces';
  const directions = ['le nord', 'le nord-ouest', 'l\'ouest', 'le sud-ouest', 'le sud', 'le sud-est', 'l\'est', 'le nord-est'];
  const tour = 2 * Math.PI, regard = directions[Math.round((((joueur.lacet % tour) + tour) % tour) / (Math.PI / 4)) % 8];
  let objet = objetVise || '';
  if (!objet && meubleChoisi) objet = nomDeMeuble(meubleChoisi);
  if (!objet && elec.s?.choisi) objet = `${TYPES_ELEC[elec.s.choisi.type]?.lib || 'point électrique'}${elec.s.choisi.note ? ` (${elec.s.choisi.note})` : ''}`;
  if (!objet && mode === 'visite') {
    // En visite : le meuble au centre de l'écran, à moins de 6 m.
    camVisite.updateMatrixWorld(); const rayon = new THREE.Raycaster(); rayon.setFromCamera(new THREE.Vector2(0, 0), camVisite); rayon.far = 6;
    const g = meubleDeObjet(rayon.intersectObjects(meubles.filter(m => m.visible), true)[0]?.object);
    if (g) objet = nomDeMeuble(g);
  }
  return { lieu: `${piece}${niveau ? ' (étage)' : ''}, ${phase === 'apres' ? 'après' : 'avant'} travaux, x ${x} y ${y}${visite ? `, regard vers ${regard}` : ''}`, objet };
}
// Envoi d'une phrase : d'abord le PC (CARNET.md), sinon la base du foyer, sinon cet appareil.
async function versCarnetPC(note) {
  if (TELEPHONE) return false; // le téléphone ne voit pas le PC (et éviterait une demande d'accès)
  try {
    const r = await fetch(`${CARNET_LOCAL}/carnet`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(note), signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch { return false; }
}
async function envoyerCarnet(texte, objetVise) {
  texte = String(texte || '').trim();
  if (!texte) return 'Rien à envoyer.';
  const note = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), date: new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }), appareil: appareilCarnet(), ...contexteCarnet(objetVise), texte };
  if (await versCarnetPC(note)) return '✅ Noté dans CARNET.md, sur le PC.';
  try {
    if (window.MAISON_CARNET_AJOUTER) { await window.MAISON_CARNET_AJOUTER(note); return '✅ Noté dans le carnet du foyer (recopié dans CARNET.md à la prochaine ouverture sur le PC).'; }
  } catch (err) { console.warn('Carnet du foyer indisponible', err); }
  const file = JSON.parse(localStorage.getItem('maquette-carnet') || '[]');
  file.push(note); localStorage.setItem('maquette-carnet', JSON.stringify(file));
  return '✅ Gardé sur cet appareil : il partira dans CARNET.md à la prochaine ouverture sur le PC.';
}
// Sur le PC : les phrases restées dans la base du foyer ou sur ce navigateur rejoignent CARNET.md.
async function recopierCarnet() {
  if (TELEPHONE) return;
  const attente = (window.MAISON_CARNET || []).filter(n => !n.surPC), recopiees = [];
  for (const n of attente) if (await versCarnetPC(n)) recopiees.push(n.id); else return;
  if (recopiees.length) await window.MAISON_CARNET_MARQUER?.(recopiees).catch(err => console.warn('Carnet : marque non enregistrée', err));
  const file = JSON.parse(localStorage.getItem('maquette-carnet') || '[]'), restent = [];
  for (const n of file) if (!(await versCarnetPC(n))) restent.push(n);
  localStorage.setItem('maquette-carnet', JSON.stringify(restent));
}
setTimeout(recopierCarnet, 3000);
// Écoute du micro : texte provisoire au fil de la parole, puis texte définitif.
function ecouterCarnet(debut, surTexte, fin) {
  if (!Reconnaissance) return null;
  const r = new Reconnaissance();
  r.lang = 'fr-FR'; r.interimResults = true; r.continuous = true;
  let definitif = '';
  r.onresult = e => {
    let provisoire = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) definitif += e.results[i][0].transcript; else provisoire += e.results[i][0].transcript;
    }
    surTexte(`${debut} ${definitif} ${provisoire}`.replace(/\s+/g, ' ').trim());
  };
  r.onerror = e => { carnet.message = e.error === 'not-allowed' ? 'Micro refusé : autorise-le dans le navigateur.' : `Micro : ${e.error}`; };
  r.onend = () => { carnet.ecoute = false; fin?.(); };
  r.start();
  carnet.ecoute = true;
  return r;
}

// Écran : bouton 🎤 Carnet → petit panneau en bas (parler, corriger, envoyer).
const panneauCarnet = document.createElement('div');
panneauCarnet.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom));z-index:7;display:none;width:min(380px,calc(100vw - 24px));box-sizing:border-box;background:#1e2429;color:#fff;border-radius:16px;padding:10px 12px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
panneauCarnet.classList.add('repliable');
document.body.append(panneauCarnet);
function majPanneauCarnet() {
  const c = contexteCarnet();
  const style = (fond, texte = '#fff') => `font:600 14px system-ui;border:0;border-radius:999px;padding:9px 14px;margin:6px 6px 0 0;cursor:pointer;background:${fond};color:${texte}`;
  panneauCarnet.innerHTML = '<b>🎤 Carnet pour Claude</b>' +
    `<p style="margin:4px 0 6px;color:#aab;font-size:12px">${esc(c.lieu)}${c.objet ? ` · ${esc(c.objet)}` : ''}</p>` +
    `<textarea data-carnet rows="3" placeholder="${Reconnaissance ? 'Touche Parler, ou écris ta demande…' : 'Écris ou dicte ta demande (micro du clavier)…'}" style="width:100%;box-sizing:border-box;border-radius:10px;border:0;padding:8px;font:15px system-ui">${esc(carnet.texte)}</textarea>` +
    '<div>' + (Reconnaissance ? `<button data-c="parler" style="${style(carnet.ecoute ? '#d1242f' : '#38424a')}">${carnet.ecoute ? '■ Terminer' : '● Parler'}</button>` : '') +
    `<button data-c="envoyer" style="${style('#f5b800', '#1e2429')}">Envoyer</button><button data-c="fermer" style="${style('#38424a')}">Fermer</button></div>` +
    (carnet.message ? `<p style="margin:6px 0 0;color:#9fd6a8">${esc(carnet.message)}</p>` : '');
}
panneauCarnet.addEventListener('input', e => { if (e.target.matches('[data-carnet]')) carnet.texte = e.target.value; });
panneauCarnet.addEventListener('click', async e => {
  const action = e.target.closest('[data-c]')?.dataset.c;
  if (action === 'parler') {
    if (carnet.ecoute) carnet.reco?.stop();
    else carnet.reco = ecouterCarnet(carnet.texte, t => { carnet.texte = t; const zone = panneauCarnet.querySelector('[data-carnet]'); if (zone) zone.value = t; }, majPanneauCarnet);
    carnet.message = ''; majPanneauCarnet();
  }
  if (action === 'envoyer') {
    carnet.reco?.stop();
    carnet.message = 'Envoi…'; majPanneauCarnet();
    carnet.message = await envoyerCarnet(carnet.texte);
    if (carnet.message.startsWith('✅')) carnet.texte = '';
    majPanneauCarnet();
    navigator.vibrate?.(30);
  }
  if (action === 'fermer') { carnet.reco?.stop(); panneauCarnet.style.display = 'none'; boutonCarnet.setAttribute('aria-pressed', 'false'); }
});
const boutonCarnet = document.createElement('button');
boutonCarnet.id = 'carnet';
boutonCarnet.setAttribute('aria-pressed', 'false');
boutonCarnet.textContent = '🎤 Carnet';
boutonReserves.after(boutonCarnet);
boutonCarnet.addEventListener('click', () => {
  const ouvrir = panneauCarnet.style.display === 'none';
  panneauCarnet.style.display = ouvrir ? 'block' : 'none';
  boutonCarnet.setAttribute('aria-pressed', String(ouvrir));
  if (ouvrir) { carnet.message = ''; panneauCarnet.classList.remove('replie'); majPanneauCarnet(); }
  else carnet.reco?.stop();
});
// Pour vérifier sans micro (console) : window.carnetMaison.envoyer('texte').
window.carnetMaison = { envoyer: envoyerCarnet, contexte: contexteCarnet, recopier: recopierCarnet };

// ---------- VR, lot 5 (23/11) : table holographique au bureau de l'étage ----------
// Socle lumineux sur la mezzanine (entre l'escalier et le meuble télé) et, au-dessus, le
// rez-de-chaussée en miniature au 1/60, en hologramme bleu, sans plafonds. Main droite (outil ✋) :
// gâchette tenue sur l'hologramme = tourner en tournant la main, découper en tranches en montant /
// descendant la main ; les deux gâchettes tenues = agrandir / réduire en écartant les mains.
const HOLO = { x: 590, y: 480, z: 100 }; // cm, chambre de Marine (niveau 1), sur le tapis : la mezzanine était trop chargée (Yoann, 23/11)
const holo = new THREE.Group(), holoMini = new THREE.Group(), coupeHolo = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
const matHolo = new THREE.MeshBasicMaterial({ color: '#5ad1ff', transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, clippingPlanes: [coupeHolo] });
const matHoloMeuble = matHolo.clone(); matHoloMeuble.color.set('#ffd27a'); matHoloMeuble.opacity = 0.35; matHoloMeuble.clippingPlanes = [coupeHolo];
rendu.localClippingEnabled = true;
holo.position.set(M(HOLO.x), BASE_ETAGE + M(HOLO.z), -M(HOLO.y));
scene.add(holo);
const socleHolo = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, M(HOLO.z) - 0.02, 48), new THREE.MeshStandardMaterial({ color: '#1d2329', roughness: 0.4, metalness: 0.5 }));
socleHolo.position.y = -(M(HOLO.z) - 0.02) / 2 - 0.02; holo.add(socleHolo);
const disqueHolo = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.01, 48), new THREE.MeshBasicMaterial({ color: '#5ad1ff', transparent: true, opacity: 0.55 }));
disqueHolo.position.y = -0.015; holo.add(disqueHolo);
holo.add(holoMini);
const etatHolo = { echelle: 1 / 35, tranche: 1, prise: null, deux: null }; // 1/35 : plus grand (Yoann, 23/11)
// Fusion simple de géométries non indexées (positions seules).
function fusionnerGeometries(liste) {
  const total = liste.reduce((s, g) => s + g.attributes.position.count, 0), pos = new Float32Array(total * 3);
  let k = 0;
  for (const g of liste) { pos.set(g.attributes.position.array, k); k += g.attributes.position.array.length; g.dispose(); }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return r;
}
function construireHolo() {
  holoMini.clear();
  const contenu = new THREE.Group(), b = new THREE.Box3(), c = new THREE.Vector3();
  // (les grands aplats du jardin, centrés sous la maison mais plus larges qu'elle, sont exclus)
  const dansMaison = o => { b.setFromObject(o); if (b.isEmpty()) return false; b.getCenter(c); return b.max.x - b.min.x < 16.5 && b.max.z - b.min.z < 15 && c.x > -0.5 && c.x < 16.5 && c.z > -15 && c.z < 0.5 && c.y < BASE_ETAGE - 0.05; };
  // Géométries fusionnées en deux volumes (murs, meubles) : 2 dessins par image au lieu de
  // milliers (la VR tombait à 17 images/s). Seules les positions sont gardées.
  const geos = { murs: [], meubles: [] };
  const copier = (o, cle) => {
    o.updateWorldMatrix(true, true);
    o.traverse(x => {
      if (!x.isMesh || !x.geometry?.attributes?.position || x.isSkinnedMesh) return;
      // Pièce détaillée (> 60 triangles : chaises, lampes, plantes…) : remplacée par sa boîte,
      // 12 triangles ; l'hologramme passe de ~215 000 à quelques dizaines de milliers.
      const nTri = (x.geometry.index ? x.geometry.index.count : x.geometry.attributes.position.count) / 3;
      let gg;
      if (nTri > 60) {
        x.geometry.computeBoundingBox();
        const bb = x.geometry.boundingBox, t = new THREE.Vector3(), c = new THREE.Vector3();
        bb.getSize(t); bb.getCenter(c);
        gg = new THREE.BoxGeometry(Math.max(t.x, 0.005), Math.max(t.y, 0.005), Math.max(t.z, 0.005)).translate(c.x, c.y, c.z);
        gg.deleteAttribute('normal'); gg.deleteAttribute('uv');
      } else {
        gg = new THREE.BufferGeometry();
        gg.setAttribute('position', x.geometry.attributes.position.clone());
        if (x.geometry.index) gg.setIndex(x.geometry.index.clone());
      }
      gg.applyMatrix4(x.matrixWorld);
      geos[cle].push(gg.index ? gg.toNonIndexed() : gg);
    });
  };
  for (const o of elements) if (o.visible && o.isMesh && !plafonds.includes(o) && !o.userData.outilVR && dansMaison(o)) copier(o, 'murs');
  for (const g of meubles) if (g.visible && dansMaison(g)) copier(g, 'meubles');
  for (const [cle, mat] of [['murs', matHolo], ['meubles', matHoloMeuble]]) {
    if (!geos[cle].length) continue;
    const fusion = fusionnerGeometries(geos[cle]);
    etatHolo.triangles = (etatHolo.triangles || 0) + fusion.attributes.position.count / 3;
    contenu.add(new THREE.Mesh(fusion, mat));
  }
  // Centre la miniature sur le socle, posée dessus.
  b.setFromObject(contenu); b.getCenter(c);
  contenu.position.set(-c.x, -b.min.y, -c.z);
  holoMini.add(contenu);
  etatHolo.hauteur = b.max.y - b.min.y;
  majHolo();
}
function majHolo() {
  holoMini.scale.setScalar(etatHolo.echelle);
  holo.updateMatrixWorld(true);
  // Tranche : on coupe tout ce qui dépasse la hauteur choisie (0 = sol, 1 = haut des murs).
  const base = new THREE.Vector3(); holo.getWorldPosition(base);
  coupeHolo.constant = base.y + 0.002 + etatHolo.tranche * (etatHolo.hauteur || 2.6) * etatHolo.echelle;
}
// Visible seulement au casque (à l'écran, la vue d'ensemble n'en a pas besoin).
holo.visible = false;
// Construit seulement quand on arrive à moins de 4 m (au démarrage, ça figeait Chrome et SteamVR
// coupait la session) ; voir majOutilsVR.
rendu.xr.addEventListener('sessionstart', () => { etatHolo.construit = false; });
rendu.xr.addEventListener('sessionend', () => { holo.visible = false; });
// Contrôle des outils VR sans casque : adresse avec « outils » dans le # (mains, aide, menu,
// nuancier posés dans le séjour, vers x 700, y 600, à 1,30 m).
if (location.hash.includes('outils')) setTimeout(() => {
  const o = new THREE.Vector3(M(700), 1.3, -M(600));
  [true, false].forEach((d, k) => {
    const mn = mainVR(d); mn.position.copy(o).add(new THREE.Vector3(d ? 0.15 : -0.15, -0.15, 0.25)); scene.add(mn);
    setTimeout(() => plierMain(mn, k ? 0 : 1, 0.5), 2500);
    if (!d) { aideVR.position.set(0, 0.075, 0.04); mn.add(aideVR); outilDroit = 'peinture'; majAideVR(); }
  });
  menuOutils.position.copy(o).add(new THREE.Vector3(0, 0.25, 0)); menuOutils.visible = true;
  nuancierVR.position.copy(o).add(new THREE.Vector3(0, -0.15, -0.15)); nuancierVR.visible = true;
  titreNuancier.userData.ecrire(['Mur choisi : Séjour — choisis une couleur']);
  window.testOutils = { manettesVR, majVR, majOutilsVR, menuOutils, changerOutilDroit, panneauCarrelageVR, boutonsPanneauSol: () => boutonsPanneauSol, toilePanneauSol, camXR, chariot, aideVR, etatSol: () => ({ carrelageChoisi, poseChoisie, jointChoisi, jointsMarques, quantitesAuCasque, outilDroit }), mainVR, plierMain, etatHolo, viser, nuancierVR, peindreFace, annulerPeinture, toutRemettrePeinture, historiquePeinture, choisirMurVR, couchesVR, peinturesVR, THREE, camEnsemble };
}, 2500);
// Contrôle du son sans casque : adresse avec « son » dans le # (outils de test dans la console).
if (location.hash.includes('son')) window.testSon = { preparerSon, lancerSon, arreterSon, enceintesPosees, sonVR };
// Aperçu à l'écran (contrôle sans casque) : adresse avec « holo » dans le #.
if (location.hash.includes('holo')) setTimeout(() => { const t0 = performance.now(); construireHolo(); holo.visible = true; window.testHolo = { ms: performance.now() - t0, etatHolo }; }, 2000);
// Appelé par la main droite (outil ✋) : renvoie vrai si l'hologramme est pris.
function manipulerHolo(m, appui, gp, autre) {
  // Visée : sphère autour de l'hologramme + socle (tester les milliers de pièces de la
  // miniature à chaque image faisait tomber la VR à 17 images/s).
  if (!holo.visible) return false;
  const centreHolo = new THREE.Vector3(); holo.getWorldPosition(centreHolo); centreHolo.y += 0.25;
  matRay.identity().extractRotation(m.ray.matrixWorld);
  rayVR.ray.origin.setFromMatrixPosition(m.ray.matrixWorld);
  rayVR.ray.direction.set(0, 0, -1).applyMatrix4(matRay);
  const vise = rayVR.ray.distanceToPoint(centreHolo) < 0.45 && rayVR.ray.origin.distanceTo(centreHolo) < 4 ? true : viser(m, [disqueHolo, socleHolo]);
  m.grip.getWorldPosition(vMain);
  const qMain = new THREE.Quaternion(); m.grip.getWorldQuaternion(qMain);
  const lacet = new THREE.Euler().setFromQuaternion(qMain, 'YXZ').y;
  if (!etatHolo.prise && vise && appui && !m.appuiAvant) {
    etatHolo.prise = { lacet, rot: holoMini.rotation.y, y: vMain.y, tranche: etatHolo.tranche };
    gp.hapticActuators?.[0]?.pulse?.(0.5, 50);
  }
  if (etatHolo.prise && !appui) { etatHolo.prise = null; etatHolo.deux = null; }
  if (!etatHolo.prise) return !!vise;
  // Deux mains (gâchette gauche tenue aussi) : écart des mains = échelle.
  const autrePos = new THREE.Vector3();
  if (autre && (autre.src?.gamepad?.buttons[0]?.value || 0) > 0.6) {
    autre.grip.getWorldPosition(autrePos);
    const d = autrePos.distanceTo(vMain);
    if (!etatHolo.deux) etatHolo.deux = { d, echelle: etatHolo.echelle };
    etatHolo.echelle = Math.min(1 / 8, Math.max(1 / 120, etatHolo.deux.echelle * d / Math.max(0.05, etatHolo.deux.d)));
  } else {
    etatHolo.deux = null;
    holoMini.rotation.y = etatHolo.prise.rot + (lacet - etatHolo.prise.lacet) * 1.5;
    etatHolo.tranche = Math.min(1, Math.max(0.05, etatHolo.prise.tranche + (vMain.y - etatHolo.prise.y) * 2.5));
  }
  majHolo();
  return true;
}
let outilDroit = 'main', afficherOutilJusqua = 0;
// Ce que fait chaque bouton, affiché sur le panneau d'aide du poignet gauche.
const AIDE_OUTILS = {
  main: ['✋ Main', 'Objet orange : gâchette + tirer vers soi', 'Gros meuble : gâchette tenue, il glisse', 'A/B : annuler · sur un siège : s\'asseoir'],
  metre: ['📏 Mètre', 'Gâchette : point 1, puis point 2', 'La distance s\'affiche en cm', '3e gâchette ou A/B : recommencer'],
  peinture: ['🎨 Peinture', 'Gâchette sur un mur : le choisir', 'Gâchette sur une couleur : appliquer', 'A/B : annuler'],
  electricite: ['⚡ Électricité', 'Gâchette sur un mur : poser le point', 'Gâchette sur un point bleu : l\'effacer', 'A/B : type suivant'],
  son: ['🔊 Son', 'Gâchette : lecture / arrêt', 'A/B : salon, salle à manger, les deux', 'Joystick ↑ ↓ : volume'],
  reserve: ['📍 Réserves', 'Gâchette : poser une punaise', 'Sur une punaise : levée / rouverte', 'A/B : artisan suivant'],
  coupe: ['✂️ Coupe', 'Gâchette : couper / maison entière', 'Joystick ↑ ↓ : déplacer la coupe', 'A/B : hauteur, nord-sud, ouest-est'],
  // (05/12) Carnet vocal pour Claude : on vise, on parle gâchette tenue, la phrase part en lâchant.
  carnet: ['🎤 Carnet pour Claude', 'Vise un objet, gâchette tenue : parle', 'Lâche : la phrase part dans le carnet', ''],
  // (Claude, 29/12/2026, demande de Yoann) Tout le panneau 🧱 de l'écran, au casque.
  carrelage: ['🧱 Carrelage', 'Gâchette : panneau devant soi', 'Gâchette sur un bouton : choisir', 'A/B : pose suivante'],
};
function majAideVR() {
  const l = [...AIDE_OUTILS[outilDroit]];
  if (outilDroit === 'electricite') l[0] = `⚡ ${TYPES_ELEC[typeVR].lib}`;
  if (outilDroit === 'son') { l[0] = MODES_SON.find(x => x.mode === sonVR.mode && x.zone === sonVR.zone)?.nom || '🔊 Son'; l[3] = `Joystick ↑ ↓ : volume ${Math.round(sonVR.volume * 100)} %`; }
  if (outilDroit === 'main' && etatVR.assisSur) l[3] = 'A/B ou marcher : se lever';
  if (outilDroit === 'metre' && mesureVR.txt) l[3] = `Dernière mesure : ${mesureVR.txt}`;
  if (outilDroit === 'reserve') l[0] = `📍 ${reserves.artisan}`;
  if (outilDroit === 'carnet') {
    if (!Reconnaissance) l[1] = 'Micro indisponible dans ce navigateur';
    else if (carnet.ecoute) l[1] = `🔴 ${carnet.texte || '…'}`.slice(0, 60);
    if (carnet.message) l[3] = carnet.message.slice(0, 60);
  }
  if (outilDroit === 'carrelage') l[0] = `🧱 ${carrelageChoisi === 'tiberLight' ? `Pose ${POSES_TIBER[poseChoisie].nom}` : CARRELAGES[carrelageChoisi].nom}`; // (Claude, 29/12/2026) ce qui est au sol
  if (outilDroit === 'coupe') l[0] = coupe.actif ? `✂️ ${texteCoupe()}` : '✂️ Coupe (maison entière)';
  l.push('🎒 Main droite sur l\'épaule + gâchette : outils');
  aideVR.userData.ecrire(l.filter(Boolean));
  // (03/12) Icône de l'outil sur le petit écran bleu du gant gauche.
  ecrireEcranGauche?.(AIDE_OUTILS[outilDroit][0].split(' ')[0]);
}
function changerOutilDroit(sens, id) {
  const i = OUTILS_DROITE.findIndex(o => o.id === outilDroit);
  outilDroit = id || OUTILS_DROITE[(i + sens + OUTILS_DROITE.length) % OUTILS_DROITE.length].id;
  afficherOutilJusqua = performance.now() + 1500;
  if (outilDroit !== 'main') { saisieVR = null; cadre.visible = false; }
  if (outilDroit !== 'peinture') choisirMurVR(null);
  if (outilDroit !== 'metre') remettreMetre();
  if (outilDroit === 'carrelage' && id) ouvrirPanneauCarrelageVR(); // (Claude, 29/12/2026) pris dans le sac : le panneau s'ouvre ; au joystick, on ne fait que passer
  else panneauCarrelageVR.visible = false; // rangé avec son outil
  majAideVR();
}

// --- Sac à dos : menu des outils, grandes tuiles devant soi ---
const menuOutils = new THREE.Group();
menuOutils.visible = false;
scene.add(menuOutils);
OUTILS_DROITE.forEach((o, k) => {
  const t = panneauVR(0.16, 0.11, 384);
  t.userData.ecrire([o.nom.split(' ')[0], o.nom.split(' ').slice(1).join(' ')], { fond: 'rgba(28,40,52,0.95)', titre: '#ffffff', couleur: '#ffd84a' });
  t.material.depthTest = true;
  // Tuiles sur deux rangées de 5 au plus (le sac se remplit d'outils de chantier ; 5 depuis le carrelage, Claude, 29/12/2026).
  const parRangee = 5, rangee = Math.floor(k / parRangee), dansRangee = Math.min(parRangee, OUTILS_DROITE.length - rangee * parRangee);
  t.position.set((k % parRangee - (dansRangee - 1) / 2) * 0.18, -rangee * 0.13, 0);
  t.userData.ui = { outil: o.id };
  menuOutils.add(t);
});
function ouvrirMenuOutils() {
  camXR.getWorldPosition(vTete); camXR.getWorldDirection(vRegard);
  vRegard.y = 0; vRegard.normalize();
  menuOutils.position.copy(vTete).addScaledVector(vRegard, 0.55); menuOutils.position.y -= 0.15;
  menuOutils.lookAt(vTete.x, menuOutils.position.y, vTete.z);
  menuOutils.visible = true;
}

// --- Carrelage (Claude, 29/12/2026, demande de Yoann : « gérer tout ce que tu as fait en VR ») ---
// Une seule image collée sur un rectangle : beaucoup plus léger au casque que trente boutons. Elle n'est redessinée qu'au moment d'un choix ;
// le survol est un simple voile clair posé par-dessus. Les choix passent par les mêmes fonctions que l'écran, donc le foyer les reçoit pareil.
const LARGEUR_PANNEAU_SOL = 1280, HAUTEUR_PANNEAU_SOL = 960, POINTS_PAR_METRE_SOL = 2000; // taille de l'image ; 64 × 48 cm dans la pièce
const toilePanneauSol = document.createElement('canvas'); // l'image du panneau
toilePanneauSol.width = LARGEUR_PANNEAU_SOL; toilePanneauSol.height = HAUTEUR_PANNEAU_SOL;
const imagePanneauSol = new THREE.CanvasTexture(toilePanneauSol); imagePanneauSol.colorSpace = THREE.SRGBColorSpace; imagePanneauSol.anisotropy = 4; // nette même vue un peu de côté
for (const { ligne, bout } of manettesVR) { ligne.renderOrder = bout.renderOrder = 22; bout.material.transparent = true; } // rayon et bille dessinés après le panneau, donc visibles dessus
const panneauCarrelageVR = new THREE.Mesh(new THREE.PlaneGeometry(LARGEUR_PANNEAU_SOL / POINTS_PAR_METRE_SOL, HAUTEUR_PANNEAU_SOL / POINTS_PAR_METRE_SOL),
  new THREE.MeshBasicMaterial({ map: imagePanneauSol, transparent: true, toneMapped: false, depthTest: false })); // teintes des joints fidèles, sans l'éclairage de la pièce ; jamais caché par un meuble ou un mur
panneauCarrelageVR.renderOrder = 19; panneauCarrelageVR.visible = false; scene.add(panneauCarrelageVR);
const voileSurvolSol = marquerOutil(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthTest: false }))); // bouton visé
voileSurvolSol.position.z = 0.002; voileSurvolSol.renderOrder = 20; voileSurvolSol.visible = false; panneauCarrelageVR.add(voileSurvolSol);
let boutonsPanneauSol = [], quantitesAuCasque = false; // boutons dessinés { x, y, largeur, hauteur, action, nom } ; vrai quand le plan remplace les poses
// Dessine un bouton et le retient pour la visée. choisi : entouré de jaune, comme à l'écran.
function boutonPanneauSol(dessin, x, y, largeur, hauteur, action, nom, choisi) {
  dessin.fillStyle = '#38424a'; dessin.beginPath(); dessin.roundRect(x, y, largeur, hauteur, 18); dessin.fill(); // fond du bouton
  if (choisi) { dessin.strokeStyle = '#f5b800'; dessin.lineWidth = 7; dessin.stroke(); } // choix en cours
  boutonsPanneauSol.push({ x, y, largeur, hauteur, action, nom }); // pour savoir ce que vise la main
}
// Écrit une ligne de texte ; elle se resserre plutôt que de déborder.
function textePanneauSol(dessin, texte, x, y, taille, largeur, { gras = false, couleur = '#ffffff', centre = false } = {}) {
  dessin.fillStyle = couleur; dessin.font = `${gras ? 'bold ' : ''}${taille}px system-ui`; dessin.textAlign = centre ? 'center' : 'left'; dessin.textBaseline = 'middle'; // style
  dessin.fillText(texte, x, y, largeur);
}
// La vignette d'une pose, avec un seul groupe en couleur, dans un carré de l'image.
function dessinerVignetteSol(dessin, pose, x, y, taille) {
  const { x0, y0, cote, carreaux } = vignettePose(pose), echelle = taille / cote; // mêmes carreaux que le menu de l'écran
  dessin.save(); dessin.beginPath(); dessin.roundRect(x, y, taille, taille, 10); dessin.clip(); // rien ne dépasse du carré
  dessin.translate(x, y); dessin.scale(echelle, echelle); dessin.translate(-x0, -y0); // on compte ensuite en modules
  dessin.strokeStyle = TEINTES_VIGNETTE.joint; dessin.lineWidth = cote / 60; // trait du joint
  for (const [colonne, ligne, largeur, hauteur, enCouleur] of carreaux) { dessin.fillStyle = enCouleur ? TEINTES_VIGNETTE.groupe : TEINTES_VIGNETTE.autres; dessin.fillRect(colonne, ligne, largeur, hauteur); dessin.strokeRect(colonne, ligne, largeur, hauteur); }
  dessin.restore();
}
// Le plan des pièces vu de dessus et ce qu'il faut acheter, à la place des poses.
function dessinerQuantitesSol(dessin) {
  const plan = calepinage(); if (!plan) return; // aucune pièce à carreler
  const { surfaceTotale, aCommander, achats } = commandeCarrelage(plan), [gauche, bas, droite, haut] = plan.cadre; // même calcul que la page à imprimer
  const echelle = Math.min(756 / (droite - gauche), 590 / (haut - bas)); // le plan tient dans 756 × 590 points
  dessin.save(); dessin.translate(20 + (756 - (droite - gauche) * echelle) / 2, 100); dessin.scale(echelle, -echelle); dessin.translate(-gauche, -haut); // nord en haut, en cm du plan
  const contour = new Path2D(); // contour de toutes les pièces carrelées
  for (const { poly } of plan.lesPieces) { poly.forEach(([x, y], rang) => { if (rang) contour.lineTo(x, y); else contour.moveTo(x, y); }); contour.closePath(); }
  dessin.save(); dessin.clip(contour); dessin.strokeStyle = '#ffffff'; dessin.lineWidth = 1.2; // carreaux rognés aux murs
  for (const { x, y, w, hh, format } of plan.carreaux) { dessin.fillStyle = TEINTES_FORMATS[format]; dessin.fillRect(x, y, w, hh); dessin.strokeRect(x, y, w, hh); }
  if (plan.escalier) { const [x0, y0, x1, y1] = plan.escalier; dessin.fillStyle = '#1e2429'; dessin.fillRect(x0, y0, x1 - x0, y1 - y0); } // pas de carrelage sous l'escalier
  dessin.restore(); dessin.strokeStyle = '#f5b800'; dessin.lineWidth = 3 / echelle; dessin.stroke(contour); dessin.restore(); // murs autour
  const lignes = [`${deuxDecimales(surfaceTotale)} m² à carreler, ${deuxDecimales(aCommander)} m² avec les chutes`]; // texte sous le plan
  for (const { emballage, combien, surface, detail, prix, reserve } of achats) lignes.push(...(combien.length > 30 ? [`${emballage} :`, combien] : [`${emballage} : ${combien}`]), ...(detail ? [detail] : []), `${deuxDecimales(surface)} m² · ≈ ${enEuros(prix)} € TTC${reserve}`); // ce qu'il faut acheter
  lignes.push('Estimation à faire confirmer par le carreleur'); // jamais présenté comme un devis
  lignes.forEach((ligne, rang) => textePanneauSol(dessin, ligne, 20, 722 + rang * 37, 27, 756, { gras: rang === 0, couleur: rang === lignes.length - 1 ? '#b9c2c9' : '#ffffff' }));
}
// Redessine tout le panneau ; ne fait rien tant qu'il est fermé (à l'écran et au téléphone, il ne coûte donc rien).
function dessinerPanneauCarrelageVR() {
  if (!panneauCarrelageVR.visible) return; // fermé
  const dessin = toilePanneauSol.getContext('2d'), tiber = carrelageChoisi === 'tiberLight'; // les poses et les joints ne concernent que le Tiber
  boutonsPanneauSol = []; dessin.clearRect(0, 0, LARGEUR_PANNEAU_SOL, HAUTEUR_PANNEAU_SOL); // page blanche
  dessin.fillStyle = 'rgba(30,36,41,0.96)'; dessin.beginPath(); dessin.roundRect(0, 0, LARGEUR_PANNEAU_SOL, HAUTEUR_PANNEAU_SOL, 36); dessin.fill(); // fond
  textePanneauSol(dessin, tiber ? `🧱 ${CARRELAGES.tiberLight.nom} · ${POSES_TIBER[poseChoisie].nom} · joint ${JOINTS_KIESEL[jointChoisi].nom}` : `🧱 ${CARRELAGES[carrelageChoisi].nom}`, 26, 48, 38, 1080, { gras: true, couleur: '#ffd84a' }); // ce qui est au sol
  boutonPanneauSol(dessin, 1130, 14, 134, 68, 'fermer', '', false); textePanneauSol(dessin, '✕', 1197, 50, 40, 100, { gras: true, centre: true }); // fermer
  if (quantitesAuCasque) dessinerQuantitesSol(dessin); // plan et quantités à la place des poses
  else if (tiber) NOMS_POSES.forEach((nom, rang) => { // quatre par ligne : huit opus, quatre bandes, quatre créations
    const x = 20 + rang % 4 * 190, y = 100 + Math.floor(rang / 4) * 212, pose = POSES_TIBER[nom]; // place du bouton
    boutonPanneauSol(dessin, x, y, 180, 202, 'pose', nom, nom === poseChoisie);
    dessinerVignetteSol(dessin, pose, x + 14, y + 10, 152); // son dessin
    textePanneauSol(dessin, pose.exterieur ? `${pose.nom} 20 mm` : pose.nom, x + 90, y + 182, 26, 168, { gras: true, centre: true }); // son nom ; 20 mm : prévue pour l'extérieur
  });
  else { textePanneauSol(dessin, 'Choisis Tiber Light, à droite,', 400, 480, 34, 740, { centre: true }); textePanneauSol(dessin, `pour voir les ${NOMS_POSES.length} poses.`, 400, 526, 34, 740, { centre: true }); }
  Object.entries(CARRELAGES).forEach(([nom, fiche], rang) => { // les deux carrelages
    const y = 100 + rang * 122; boutonPanneauSol(dessin, 800, y, 460, 110, 'carrelage', nom, nom === carrelageChoisi);
    dessin.fillStyle = fiche.pastille; dessin.beginPath(); dessin.roundRect(816, y + 15, 80, 80, 14); dessin.fill(); // sa teinte
    textePanneauSol(dessin, fiche.nom, 914, y + 38, 32, 335, { gras: true }); textePanneauSol(dessin, `${deuxDecimales(fiche.prix)} € le m² · ${fiche.note.split(' · ').at(-1)}`, 914, y + 78, 24, 335); // nom et prix
  });
  if (tiber) { // joints du Tiber
    textePanneauSol(dessin, 'Joint Kiesel', 806, 366, 26, 440, { couleur: '#b9c2c9' });
    Object.entries(JOINTS_KIESEL).forEach(([nom, joint], rang) => { // une moitié de colonne chacun
      const x = 800 + rang * 235; boutonPanneauSol(dessin, x, 390, 225, 90, 'joint', nom, nom === jointChoisi);
      dessin.fillStyle = joint.teinte; dessin.beginPath(); dessin.roundRect(x + 14, 412, 46, 46, 10); dessin.fill(); // sa teinte
      textePanneauSol(dessin, joint.nom, x + 72, 437, 26, 144, { gras: true });
    });
    boutonPanneauSol(dessin, 800, 500, 460, 90, 'voirJoints', '', jointsMarques); textePanneauSol(dessin, '👁 Voir les joints', 1030, 547, 32, 430, { gras: true, centre: true }); // joints foncés, sur cet appareil seulement
  }
  boutonPanneauSol(dessin, 800, 610, 460, 90, 'quantites', '', quantitesAuCasque); textePanneauSol(dessin, quantitesAuCasque && tiber ? '↩ Revenir aux poses' : quantitesAuCasque ? '↩ Fermer le plan' : '📐 Plan et quantités', 1030, 657, 32, 430, { gras: true, centre: true }); // l'un ou l'autre
  if (tiber) ['A/B : pose suivante, même panneau fermé', 'Le choix est enregistré pour le foyer'].forEach((ligne, rang) => textePanneauSol(dessin, ligne, 806, 746 + rang * 40, 24, 448, { couleur: '#b9c2c9' })); // rappel
  imagePanneauSol.needsUpdate = true; // envoyée une fois à la carte graphique
}
// Ouvre le panneau devant soi, à hauteur de poitrine : le sol reste visible derrière et dessous.
function ouvrirPanneauCarrelageVR() {
  chargerAspectsTiber(); // les images du Tiber arrivent pendant qu'on lit le panneau
  if (phase !== 'apres') document.querySelector('[data-phase="apres"]')?.click(); // le futur sol n'existe qu'après travaux
  camXR.getWorldPosition(vTete); camXR.getWorldDirection(vRegard); vRegard.y = 0; vRegard.normalize(); // tête et regard, à plat
  panneauCarrelageVR.position.copy(vTete).addScaledVector(vRegard, 0.62); panneauCarrelageVR.position.y -= 0.2; // à portée de vue
  panneauCarrelageVR.lookAt(vTete); // tourné et incliné vers les yeux
  panneauCarrelageVR.visible = true; dessinerPanneauCarrelageVR();
}
// Le bouton visé par la main, ou null. touche : résultat de viser().
function boutonViseSol(touche) {
  if (!touche?.uv) return null; // rien de visé
  const x = touche.uv.x * LARGEUR_PANNEAU_SOL, y = (1 - touche.uv.y) * HAUTEUR_PANNEAU_SOL; // place dans l'image
  return boutonsPanneauSol.find(bouton => x >= bouton.x && x <= bouton.x + bouton.largeur && y >= bouton.y && y <= bouton.y + bouton.hauteur) || null; // sous le rayon
}
function survolerBoutonSol(bouton) {
  voileSurvolSol.visible = Boolean(bouton); if (!bouton) return; // rien à éclairer
  voileSurvolSol.scale.set(bouton.largeur / POINTS_PAR_METRE_SOL, bouton.hauteur / POINTS_PAR_METRE_SOL, 1); // taille du bouton
  voileSurvolSol.position.x = (bouton.x + bouton.largeur / 2 - LARGEUR_PANNEAU_SOL / 2) / POINTS_PAR_METRE_SOL; // place du bouton
  voileSurvolSol.position.y = (HAUTEUR_PANNEAU_SOL / 2 - bouton.y - bouton.hauteur / 2) / POINTS_PAR_METRE_SOL;
}
// Fait ce que dit le bouton, avec les fonctions du panneau de l'écran.
function actionPanneauSol({ action, nom }) {
  if (action === 'fermer') { panneauCarrelageVR.visible = false; return; }
  if (action === 'carrelage') choisirCarrelage(nom); // Roma Celio ou Tiber Light
  if (action === 'pose') choisirPose(nom);
  if (action === 'joint') choisirJoint(nom);
  if (action === 'voirJoints') { jointsMarques = !jointsMarques; poserJointChoisi(); } // foncés, ou vraie teinte
  if (action === 'quantites') quantitesAuCasque = !quantitesAuCasque; // plan ou poses
  majPanneauCarrelage(); majAideVR(); // panneaux de l'écran et du casque, puis poignet gauche
}
// A/B : pose suivante, pour comparer en regardant le sol. Avec le Roma Celio, qui n'a qu'une pose, on ouvre le panneau.
function poseSuivanteVR() {
  if (carrelageChoisi !== 'tiberLight') { ouvrirPanneauCarrelageVR(); return; }
  choisirPose(NOMS_POSES[(NOMS_POSES.indexOf(poseChoisie) + 1) % NOMS_POSES.length]); majPanneauCarrelage(); majAideVR(); // la dernière ramène à la première
}
rendu.xr.addEventListener('sessionend', () => { panneauCarrelageVR.visible = false; }); // jamais oublié au milieu de la pièce

// --- Mètre : deux points au laser, distance en cm ---
const mesureVR = { a: null, b: null, txt: '',
  billes: [0, 1].map(() => { const b = marquerOutil(new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffd84a', depthTest: false }))); b.visible = false; scene.add(b); return b; }),
  trait: marquerOutil(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#ffd84a', depthTest: false }))),
  etiquette: etiquetteVR(0.3, 0.09) };
mesureVR.trait.visible = mesureVR.etiquette.visible = false;
scene.add(mesureVR.trait, mesureVR.etiquette);
function remettreMetre() { mesureVR.a = mesureVR.b = null; mesureVR.billes.forEach(b => { b.visible = false; }); mesureVR.trait.visible = mesureVR.etiquette.visible = false; }
function majMetre(bPoint) {
  const a = mesureVR.a, b = mesureVR.b || bPoint;
  mesureVR.billes[0].visible = !!a; if (a) mesureVR.billes[0].position.copy(a);
  mesureVR.billes[1].visible = !!b && !!a; if (a && b) mesureVR.billes[1].position.copy(b);
  const deux = !!(a && b);
  mesureVR.trait.visible = mesureVR.etiquette.visible = deux;
  if (!deux) return;
  mesureVR.trait.geometry.setFromPoints([a, b]);
  mesureVR.etiquette.position.copy(a).add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.08, 0));
  const txt = enCm(a.distanceTo(b));
  mesureVR.etiquette.userData.ecrire(txt);
  if (mesureVR.b) { mesureVR.txt = txt; majAideVR(); }
}

// --- Peinture : choisir un mur, puis une couleur sur le nuancier qui s'ouvre devant soi ---
let murVR = null; // clé mur|pièce|phase|côté du pan choisi
const surbrillances = new Map(); // clé → groupe de calques jaunes
function surbrillance(cle) {
  if (!surbrillances.has(cle)) {
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    for (const c of couchesVR) if (c.userData.peinture.cle === cle) {
      const k = new THREE.Mesh(c.geometry, mat);
      k.position.copy(c.position); k.quaternion.copy(c.quaternion);
      k.translateZ(0.002);
      g.add(k);
    }
    g.visible = false; scene.add(marquerOutil(g)); surbrillances.set(cle, g);
  }
  return surbrillances.get(cle);
}
let survolVR = null;
function survolerMurVR(cle) {
  if (survolVR && survolVR !== murVR) surbrillance(survolVR).visible = false;
  survolVR = cle;
  if (cle) { const g = surbrillance(cle); g.visible = true; g.children[0] && (g.children[0].material.opacity = cle === murVR ? 0.35 : 0.18); }
}
const nuancierVR = new THREE.Group();
nuancierVR.visible = false; scene.add(nuancierVR);
// (02/12) Fond plein derrière pastilles et boutons : un clic raté entre deux pastilles tombe sur
// ce fond (sans effet) au lieu de traverser le nuancier et de choisir le mur de derrière, qui
// recevait ensuite la couleur suivante (« ça fait n'importe quoi »).
{
  const fond = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.47), new THREE.MeshBasicMaterial({ color: '#1e2429', transparent: true, opacity: 0.85, depthWrite: false }));
  fond.position.set(0, -0.015, -0.004);
  fond.userData.ui = { fond: true };
  nuancierVR.add(fond);
}
const titreNuancier = panneauVR(0.5, 0.06, 640);
titreNuancier.position.set(0, 0.17, 0); titreNuancier.material.depthTest = true; nuancierVR.add(titreNuancier);
// 12 pastilles (24/11) : teintes Chromatic déjà posées dans la maison, puis les plus proches des
// couleurs actuelles (Vert Cardère…), remplies à l'ouverture du nuancier (remplirPastillesVR).
const pastillesVR = TEINTES_VR.map((t, k) => {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.075), new THREE.MeshBasicMaterial({ color: t.hex }));
  p.position.set(-0.21 + (k % 6) * 0.084, 0.085 - Math.floor(k / 6) * 0.09, 0);
  p.userData.ui = { teinte: t };
  nuancierVR.add(p);
  return p;
});
function remplirPastillesVR() {
  const l = nuancierChromatic;
  if (!l?.length) return;
  const proche = hex => { const c = new THREE.Color(hex); let mieux = null, dMin = 1e9;
    for (const t of l) { const d = new THREE.Color(t.hex); const e = (d.r - c.r) ** 2 + (d.g - c.g) ** 2 + (d.b - c.b) ** 2; if (e < dMin) { dMin = e; mieux = t; } } return mieux; };
  const choix = [];
  const ajouter = t => { if (t && !choix.some(x => x.code === t.code)) choix.push(t); };
  for (const r of Object.values(peinturesRef)) ajouter(l.find(t => t.code === r.code));
  for (const t of TEINTES_VR) ajouter(proche(t.hex));
  pastillesVR.forEach((p, k) => { const t = choix[k]; if (t) { p.material.color.set(t.hex); p.userData.ui = { teinte: { nom: `${t.code} ${t.nom}`, hex: t.hex, ref: { code: t.code, nom: t.nom } } }; } });
}
// Boutons plus grands (24/11 : « impossible de cliquer sur annuler »).
for (const [k, [lib, action]] of [['↶ Annuler', 'annuler'], ['⟲ Origine (ce mur)', 'origine'], ['⟲ Tout remettre', 'tout'], ['✕ Fermer', 'fermer']].entries()) {
  const b = panneauVR(0.245, 0.075, 512);
  b.userData.ecrire([lib], { fond: action === 'tout' ? 'rgba(122,46,46,0.95)' : 'rgba(60,66,74,0.95)', titre: '#ffffff' });
  b.material.depthTest = true;
  b.position.set(-0.13 + (k % 2) * 0.26, -0.115 - Math.floor(k / 2) * 0.085, 0);
  b.userData.ui = { action };
  nuancierVR.add(b);
}
function choisirMurVR(cle) {
  if (murVR) surbrillance(murVR).visible = false;
  murVR = cle;
  nuancierVR.visible = !!cle;
  if (!cle) return;
  const g = surbrillance(cle); g.visible = true; if (g.children[0]) g.children[0].material.opacity = 0.35;
  remplirPastillesVR();
  titreNuancier.userData.ecrire([`${nomFace(cle)} : choisis une couleur`]);
  // Le nuancier s'ouvre devant soi ; il reste en place tant qu'on est à moins de 1,20 m, sinon
  // (02/12) il revient devant soi : avant, il restait là où il s'était ouvert, et en s'éloignant
  // on ne pouvait plus atteindre « Annuler ».
  camXR.getWorldPosition(vTete);
  if (nuancierVR.userData.pose && nuancierVR.position.distanceTo(vTete) < 1.2) return;
  nuancierVR.userData.pose = true;
  camXR.getWorldDirection(vRegard);
  vRegard.y = 0; vRegard.normalize();
  nuancierVR.position.copy(vTete).addScaledVector(vRegard, 0.5); nuancierVR.position.y -= 0.22;
  nuancierVR.lookAt(vTete.x, nuancierVR.position.y, vTete.z);
}
const historiquePeinture = [];
let minuteriePeinture = null;
// (Claude, 29/12/2026) Faces repeintes ici et pas encore reçues par le foyer. Avant, toute la liste partait : si Yoann et Sophie peignaient
// chacun de leur côté, le dernier écran effaçait le travail de l'autre.
const peinturesEnAttente = new Set();
async function enregistrerPeintures() {
  if (!window.MAISON_FUSIONNER_MOBILIER) { // prototype local, sans le foyer
    try {
      localStorage.setItem('maquette-peintures', JSON.stringify(peinturesVR)); // couleurs
      localStorage.setItem('maquette-peintures-ref', JSON.stringify(peinturesRef)); // références du nuancier
    } catch { /* navigateur sans stockage */ }
    peinturesEnAttente.clear(); // plus rien à envoyer
    return;
  }
  const cles = [...peinturesEnAttente]; // faces à envoyer
  if (!cles.length) return; // déjà parties
  const couleurs = Object.fromEntries(cles.map(cle => [cle, peinturesVR[cle] || null])); // null = revenue à sa couleur d'origine
  const references = Object.fromEntries(cles.map(cle => [cle, peinturesRef[cle] || null])); // référence du nuancier, s'il y en a une
  try {
    await window.MAISON_FUSIONNER_MOBILIER({ _peintures: couleurs, _peinturesRef: references }); // fusion face par face
    for (const cle of cles) if ((peinturesVR[cle] || null) === couleurs[cle]) peinturesEnAttente.delete(cle); // reçue, et pas repeinte entre-temps
  } catch (probleme) {
    console.warn('Peintures non enregistrées, nouvel essai dans 5 secondes', probleme); // réseau coupé
    clearTimeout(minuteriePeinture); minuteriePeinture = setTimeout(enregistrerPeintures, 5000); // rien n'est perdu
  }
}
// (Claude, 29/12/2026) Interrupteur « Plafond de la même couleur » : la forme choisie (courbe 1 à 5) est gardée pour quand on le rallume.
function reglerPlafondEnCouleur(enCouleur) {
  plafondEnCouleur = enCouleur; plafondEnAttente = true; // affiché ici tout de suite
  rafraichirVertCuisine(); // montre ou cache la zone peinte
  try { localStorage.setItem('maquette-plafond-en-couleur', enCouleur ? 'oui' : 'non'); } catch { /* navigateur sans stockage */ }
  enregistrerPlafondEnCouleur();
}
async function enregistrerPlafondEnCouleur() {
  const choix = plafondEnCouleur; // valeur envoyée
  try {
    await window.MAISON_FUSIONNER_MOBILIER?.({ _plafondEnCouleur: choix }); // foyer, puis autres écrans
    if (choix === plafondEnCouleur) plafondEnAttente = false; // reçu, et pas rechangé entre-temps
  } catch (probleme) {
    console.warn('Choix du plafond non enregistré, nouvel essai dans 5 secondes', probleme); // réseau coupé
    setTimeout(enregistrerPlafondEnCouleur, 5000); // rien n'est perdu
  }
}
// (Claude, 29/12/2026, demande de Yoann) Un autre écran a changé une couleur : maquette.html relit le foyer et appelle cette fonction.
// On ne change que ce qui diffère ; une face peinte ici et pas encore envoyée garde sa couleur.
window.MAISON_RAFRAICHIR = donnees => {
  const poseRecue = poseValide(donnees?._poseCarrelage); // (Claude, 29/12/2026) pose choisie sur un autre écran
  if (!poseEnAttente && poseRecue !== poseChoisie) { poseChoisie = poseRecue; poserPoseChoisie(); majPanneauCarrelage(); } // posée ici aussi
  const jointRecu = donnees?._jointCarrelage === 'camel' ? 'camel' : 'safariSand'; // (Claude, 29/12/2026) joint choisi sur un autre écran
  if (!jointEnAttente && jointRecu !== jointChoisi) { jointChoisi = jointRecu; poserJointChoisi(); majPanneauCarrelage(); } // posé ici aussi
  const carrelageRecu = donnees?._carrelage === 'tiberLight' ? 'tiberLight' : 'romaCelio'; // (Claude, 29/12/2026) carrelage choisi sur un autre écran
  if (!carrelageEnAttente && carrelageRecu !== carrelageChoisi) { carrelageChoisi = carrelageRecu; poserCarrelageChoisi(); majPanneauCarrelage(); } // posé ici aussi
  const recues = donnees?._peintures || {}, references = donnees?._peinturesRef || {}; let change = false; // état du foyer
  for (const cle of new Set([...Object.keys(peinturesVR), ...Object.keys(recues)])) { // faces peintes ici ou ailleurs
    if (peinturesEnAttente.has(cle)) continue; // la nôtre est plus récente
    if ((recues[cle] || null) === (peinturesVR[cle] || null) && (references[cle]?.code || null) === (peinturesRef[cle]?.code || null)) continue; // rien de neuf
    if (recues[cle]) peinturesVR[cle] = recues[cle]; else delete peinturesVR[cle]; // couleur reçue, ou retour à l'origine
    if (references[cle]) peinturesRef[cle] = references[cle]; else delete peinturesRef[cle]; // sa référence
    const couleur = couleurDe(cle); // couleur à montrer
    if (couleur) for (const couche of couchesVR) if (couche.userData.peinture.cle === cle) couche.material = materiauPeinture(couleur); // repeint la face
    change = true;
  }
  if (donnees?._plafond && donnees._plafond !== appliquerPlafond.nom) { // forme du plafond peint choisie ailleurs
    appliquerPlafond(donnees._plafond); change = true;
    try { localStorage.setItem('maquette-plafond', donnees._plafond); } catch { /* navigateur sans stockage */ }
    if (majSelecteurPlafond.el) majSelecteurPlafond.el.value = appliquerPlafond.nom; // la liste montre le même choix
  }
  const plafondRecu = donnees?._plafondEnCouleur !== false; // interrupteur du plafond dans le foyer
  if (!plafondEnAttente && plafondRecu !== plafondEnCouleur) { plafondEnCouleur = plafondRecu; change = true; } // changé ailleurs
  for (const fiche of Object.values(donnees?._peinturesGardees || {})) if (!teintesGardees[fiche.code] || teintesGardees[fiche.code].maj < fiche.maj) { teintesGardees[fiche.code] = fiche; change = true; } // couleurs gardées
  if (!change) return; // écran déjà à jour
  if (!voixCouleur.ecoute) voixCouleur.message = '🔄 Mis à jour depuis un autre écran'; // l'ancien message ne vaut plus
  rafraichirVertCuisine(); // plafond, poutre et lumière suivent
  if (!voixCouleur.ecoute && !(panneauPeinture.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) majPanneauPeinture(); // sans gêner une dictée ou une saisie
};
const couleurDe = cle => peinturesVR[cle] || couchesVR.find(c => c.userData.peinture.cle === cle)?.userData.peinture.origine;
// ref = { code, nom } de la teinte Chromatic (affichée dans le panneau, enregistrée à part).
function peindreFace(cle, hex, sansHistorique, ref) {
  // (04/12) Mur vert de la cuisine : tous les verts de la cuisine changent ensemble (une seule étape
  // d'annulation), puis le plafond et la poutre suivent.
  const vertes = sansHistorique ? [] : faceVertes();
  if (vertes.includes(cle)) {
    historiquePeinture.push({ lot: vertes.map(k => ({ cle: k, avant: couleurDe(k), ref: peinturesRef[k] || null })) });
    for (const k of vertes) peindreFace(k, hex, true, ref);
    rafraichirVertCuisine();
    return;
  }
  const avant = couleurDe(cle), origine = couchesVR.find(c => c.userData.peinture.cle === cle)?.userData.peinture.origine;
  if (avant === hex && JSON.stringify(ref || null) === JSON.stringify(peinturesRef[cle] || null)) return;
  if (!sansHistorique) historiquePeinture.push({ cle, avant, ref: peinturesRef[cle] || null });
  if (hex === origine) { delete peinturesVR[cle]; delete peinturesRef[cle]; }
  else { peinturesVR[cle] = hex; if (ref) peinturesRef[cle] = ref; else delete peinturesRef[cle]; }
  for (const c of couchesVR) if (c.userData.peinture.cle === cle) c.material = materiauPeinture(hex);
  invaliderSondes(); // (02/12) la nouvelle couleur teinte aussi la lumière de la pièce
  clearTimeout(minuteriePeinture);
  peinturesEnAttente.add(cle); // (Claude, 29/12/2026) seule cette face sera envoyée
  minuteriePeinture = setTimeout(enregistrerPeintures, 150); // regroupe les murs peints ensemble, puis part presque aussitôt
  majPanneauPeinture?.();
}
function annulerPeinture() {
  const h = historiquePeinture.pop();
  if (!h) return;
  // (02/12) Une étape « tout remettre » se défait d'un seul coup (lot de murs).
  if (h.lot) for (const e of h.lot) peindreFace(e.cle, e.avant, true, e.ref);
  else peindreFace(h.cle, h.avant, true, h.ref);
  rafraichirVertCuisine(); // (04/12) plafond et poutre suivent le vert rendu
}
// Tout remettre d'origine (toutes les faces repeintes). (02/12) Une seule étape d'historique :
// un seul « Annuler » rend toutes les couleurs (avant : un Annuler par mur).
function toutRemettrePeinture() {
  const lot = [];
  for (const cle of Object.keys(peinturesVR)) {
    const origine = couchesVR.find(c => c.userData.peinture.cle === cle)?.userData.peinture.origine;
    if (!origine) continue;
    lot.push({ cle, avant: couleurDe(cle), ref: peinturesRef[cle] || null });
    peindreFace(cle, origine, true);
  }
  if (lot.length) historiquePeinture.push({ lot });
  rafraichirVertCuisine(); // (04/12) plafond et poutre reviennent au vert d'origine
  majPanneauPeinture?.();
}
// Nuancier Chromatic (Dorval, 1 162 teintes, fourni par Yoann le 24/11) : dans les données privées
// de la maison (window.MAISON.nuancier), sinon fichier local du prototype.
let nuancierChromatic = window.MAISON?.nuancier || null;
if (!nuancierChromatic) fetch('nuancier-chromatic.json').then(r => r.ok ? r.json() : null).then(l => { nuancierChromatic = l; }, () => {});
// Libellé d'une face : « Séjour, mur ouest » à partir de sa clé mur|pièce|phase|côté.
const nomFace = cle => { const [mur, piece] = cle.split('|'); return `${piece} (${mur})`; };

// ---------- Couleur à la voix (Claude, 29/12/2026, demande de Yoann pour Sophie) ----------
// Sophie lit son nuancier Chromatic, touche 🎤 et dit la référence (« 0767 ») ou le nom (« vert cardère ») : la teinte est posée
// aussitôt, sans passer par Claude. Le navigateur écrit ce qu'il entend ; les fonctions ci-dessous retrouvent la teinte dans la liste.
// DEBUT-COMPRENDRE-COULEUR (bloc sans écran ni 3D, essayé seul par outils/essai-couleur-voix.mjs)
const FAMILLES = ['Blanc', 'Gris', 'Beige', 'Brun', 'Jaune', 'Orange', 'Rouge', 'Rose', 'Violet', 'Bleu', 'Vert']; // familles de couleurs (boutons du panneau et voix)
const NOMBRES_EN_LETTRES = { zero: 0, un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 }; // mots que le micro peut écrire en lettres
const FAMILLES_ENTENDUES = { verre: 'vert', verres: 'vert', vers: 'vert', ver: 'vert', verte: 'vert', verts: 'vert', bleue: 'bleu', bleus: 'bleu', blanche: 'blanc', blancs: 'blanc', grise: 'gris', grille: 'gris', brin: 'brun', brune: 'brun', roses: 'rose', oranges: 'orange', beiges: 'beige', jaunes: 'jaune', rouges: 'rouge', violette: 'violet' }; // mots entendus à la place d'une famille de couleurs
const MOTS_INUTILES = /\b(mets|met|mettre|peins|peindre|applique|je|veux|voudrais|moi|plafond|plafonds|mur|murs|cuisine|couleur|teinte|reference|numero|code|chromatic|chromatique|stp|merci|euh)\b/g; // mots de la phrase qui ne nomment pas la teinte
const clesSonores = new Map(); // clés déjà calculées : chaque nom du nuancier n'est transformé qu'une fois
// Texte sans accent, sans ponctuation, en minuscules (comme SansAccent + Minuscule en WLangage).
function texteSimple(texte) {
  return String(texte ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); // ne garde que lettres, chiffres et espaces
}
// Écrit un texte « comme il se prononce » : deux mots qui sonnent pareil donnent la même clé.
function cleSonore(texte) {
  if (clesSonores.has(texte)) return clesSonores.get(texte); // déjà calculée
  const mots = texteSimple(texte).split(' ').map(mot => FAMILLES_ENTENDUES[mot] || mot); // « verre » redevient « vert »
  const cle = mots.map(mot => mot
    .replace(/ph/g, 'f').replace(/sch|sh|ch/g, '1') // ph = f ; ch = un seul son, noté 1
    .replace(/gu(?=[eiy])/g, '6').replace(/g(?=[eiy])/g, 'j').replace(/6/g, 'g') // gu = g dur ; ge et gi = j
    .replace(/c(?=[eiy])/g, 's').replace(/ck|qu|c|q/g, 'k') // ce et ci = s ; les autres c = k
    .replace(/x$/, '').replace(/x/g, 'ks').replace(/z/g, 's').replace(/w/g, 'v').replace(/y/g, 'i').replace(/h/g, '') // lettres au même son, h muet
    .replace(/eau|au/g, 'o').replace(/ou/g, '5').replace(/oeu|eu/g, '7').replace(/ai|ei/g, 'e') // voyelles composées
    .replace(/(?:an|am|en|em)(?![aeiouy57nm])/g, '2').replace(/(?:in|im|un)(?![aeiouy57nm])/g, '3').replace(/(?:on|om)(?![aeiouy57nm])/g, '4') // sons an, in, on
    .replace(/(.)\1+/g, '$1').replace(/(?<=..)[estdp]+$/, '')).join(''); // lettres doublées, puis fin de mot muette
  clesSonores.set(texte, cle); // gardée pour la prochaine fois
  return cle;
}
// Nombre de lettres à changer pour passer du nom à ce qui est entendu ; morceau = vrai : le nom peut être n'importe où dans la phrase.
function ecartSonore(nom, entendu, morceau) {
  let ligne = Array.from({ length: entendu.length + 1 }, (_, colonne) => morceau ? 0 : colonne); // première ligne du tableau de comparaison
  for (let rang = 1; rang <= nom.length; rang++) { // une ligne par lettre du nom
    const suivante = [rang]; // tout le début du nom manque
    for (let colonne = 1; colonne <= entendu.length; colonne++) { // une colonne par lettre entendue
      suivante[colonne] = Math.min(ligne[colonne] + 1, suivante[colonne - 1] + 1, ligne[colonne - 1] + (nom[rang - 1] === entendu[colonne - 1] ? 0 : 1)); // lettre en moins, en trop, ou changée
    }
    ligne = suivante; // passe à la lettre suivante
  }
  return morceau ? Math.min(...ligne) : ligne[entendu.length]; // meilleur endroit de la phrase, ou phrase entière
}
// Nombres écrits en lettres → chiffres : « zero sept cent soixante sept » donne « 0 767 ».
function chiffresDepuisLettres(texte) {
  const sortie = []; let nombre = null; // nombre en cours de lecture
  const ranger = () => { if (nombre !== null) sortie.push(String(nombre)); nombre = null; }; // termine le nombre en cours
  for (const mot of texte.split(' ')) { // un mot à la fois
    const valeur = NOMBRES_EN_LETTRES[mot]; // valeur du mot, s'il s'agit d'un nombre
    if (mot === 'et' && nombre !== null) continue; // « vingt et un »
    if (mot === 'cent' || mot === 'cents') { if (nombre === null) nombre = 100; else if (nombre % 1000 < 10 && nombre % 1000 > 0) nombre += (nombre % 1000) * 99; else nombre += 100; continue; } // sept cent = 700
    if (mot === 'mille') { nombre = (nombre || 1) * 1000; continue; } // mille = 1000
    if (valeur === undefined) { ranger(); sortie.push(mot); continue; } // mot ordinaire : recopié
    if (valeur === 20 && nombre !== null && nombre % 100 === 4) nombre += 76; // quatre-vingts
    else if (nombre && valeur && (nombre % 100 === 0 || (nombre % 10 === 0 && valeur < 10) || ([60, 80].includes(nombre % 100) && valeur < 17))) nombre += valeur; // suite du même nombre
    else { ranger(); nombre = valeur; } // nouveau nombre (« sept six sept » = 7 6 7)
  }
  ranger(); // dernier nombre
  return sortie.join(' ');
}
// Référence dite → « CH2 0767 » ; null si la phrase ne contient pas de référence.
function codeEntendu(texte) {
  const simple = chiffresDepuisLettres(texteSimple(texte).replace(MOTS_INUTILES, ' ').replace(/\s+/g, ' ').trim()); // nombres en chiffres, sans les mots inutiles
  const sansPrefixe = simple.replace(/\bh2o\b/g, 'h2 0').replace(/\b(?:c est h|c h|s h|ch|h|ache|hache)\s*2(?=\s|\d{3,4}\b)/g, ' '); // retire le « CH2 » de la gamme
  let chiffres = sansPrefixe.replace(/\D/g, ''); // colle les chiffres : « 07 67 » = 0767
  const lettres = sansPrefixe.replace(/[^a-z]/g, ''); // ce qui reste en lettres
  if (!chiffres || (lettres.length > 3 && (!/\d/.test(texte) || chiffres.length < 3))) return null; // un vrai nom de teinte, pas une référence
  if (chiffres.length > 3 && chiffres[0] === '2') chiffres = chiffres.slice(1); // le 2 de « CH2 » collé au numéro (aucune référence ne commence par 2)
  return chiffres.length > 4 ? null : `CH2 ${chiffres.padStart(4, '0')}`; // 767 = 0767
}
// Cherche la teinte dite. phrases = ce que le micro a compris, la plus probable d'abord.
// Rend { teinte } si c'est sûr, sinon { propositions } (les plus proches à l'oreille) et parfois { codeInconnu }.
function trouverTeinte(phrases, nuancier) {
  let codeInconnu = null; // référence dite, mais absente du nuancier
  for (const phrase of phrases) { // d'abord les références : elles ne laissent aucun doute
    const code = codeEntendu(phrase); // référence dans cette phrase ?
    if (!code) continue; // non : phrase suivante
    const teinte = nuancier.find(candidate => candidate.code === code); // recherche dans le nuancier
    if (teinte) return { teinte, propositions: [] }; // trouvée
    codeInconnu ||= code; // gardée pour le message
  }
  if (codeInconnu) return { codeInconnu, propositions: [] }; // numéro qui n'existe pas
  const nomPropre = teinte => texteSimple(teinte.nom.replace(/\d+/g, '')); // deux noms du fichier finissent par des chiffres parasites (« Morgiou215 »)
  for (const phrase of phrases) { // puis un nom écrit exactement comme dans le nuancier
    const dite = texteSimple(texteSimple(phrase).replace(MOTS_INUTILES, ' ')); // phrase sans les mots inutiles
    const exactes = dite ? nuancier.filter(teinte => nomPropre(teinte) === dite) : []; // une seule attendue (« Marron Flandre » existe deux fois)
    if (exactes.length === 1) return { teinte: exactes[0], propositions: [] }; // aucun doute
  }
  const entendues = phrases.map(phrase => cleSonore(texteSimple(phrase).replace(MOTS_INUTILES, ' '))).filter(cle => cle.length > 1); // phrases à l'oreille
  if (!entendues.length) return { propositions: [] }; // rien d'utilisable
  if (entendues[0].length < 6 && FAMILLES.some(famille => cleSonore(famille) === entendues[0])) return { propositions: [] }; // « vert » tout seul : trop vague pour choisir
  const notes = nuancier.filter(teinte => nomPropre(teinte)).map(teinte => { // une note par teinte : 0 = identique (la CH2 0900 n'a pas de nom : par sa référence seulement)
    const complet = cleSonore(nomPropre(teinte)), propre = cleSonore(nomPropre(teinte).split(' ').slice(1).join(' ')); // « vert cardère », puis « cardère » seul
    const note = Math.min(...entendues.map((entendu, rang) => { // meilleure phrase entendue
      const dansPhrase = ecartSonore(complet, entendu, true) / complet.length + 0.15 * Math.max(0, entendu.length - complet.length) / entendu.length; // nom complet, même au milieu d'une phrase
      const seul = propre.length > 2 ? ecartSonore(propre, entendu, false) / propre.length + 0.03 : 1; // nom dit sans sa famille
      return Math.min(dansPhrase, seul) + rang * 0.02; // la phrase la plus probable passe devant
    }));
    return { teinte, note };
  }).sort((premiere, seconde) => premiere.note - seconde.note); // la plus proche d'abord
  const sure = notes[0].note <= 0.28 && notes[1].note - notes[0].note >= 0.06; // assez proche, et nettement devant la suivante
  return { teinte: sure ? notes[0].teinte : null, propositions: notes.filter(resultat => resultat.note <= 0.5).slice(0, 6).map(resultat => resultat.teinte) }; // sinon on laisse choisir
}
// FIN-COMPRENDRE-COULEUR
const voixCouleur = { reconnaissance: null, ecoute: false, message: '', propositions: [], ecrire: !Reconnaissance, phrases: [], minuterie: null, silence: null, garde: null, relance: null }; // état du micro de la peinture
// La cible est-elle le vert de la cuisine (murs, poutre et plafond ensemble) ?
const cibleCuisine = cle => !cle || faceVertes().includes(cle);
// Vise les murs et le plafond de la cuisine (cible par défaut du micro).
function viserCuisine() {
  if (phase !== 'apres') document.querySelector('[data-phase="apres"]')?.click(); // cette cuisine n'existe qu'après travaux
  choisirFaceEcran(faceVertes()[0] || null); // un mur vert suffit : tous suivent
}
// Pose la teinte trouvée ; la palette reste affichée (Yoann, 29/12/2026).
function poserTeinteDite(teinte) {
  if (!peintureEcran.cle) viserCuisine(); // aucun mur choisi : la cuisine
  if (!peintureEcran.cle) { voixCouleur.message = 'Touche d\'abord un mur.'; majPanneauPeinture(); return; } // maquette sans cuisine verte
  peindreFace(peintureEcran.cle, teinte.hex, false, { code: teinte.code, nom: teinte.nom }); // même chemin qu'un clic : enregistrement et Annuler compris
  surbrillance(peintureEcran.cle).visible = false; // retire le voile jaune, qui fausserait la couleur
  voixCouleur.propositions = []; voixCouleur.message = `✅ ${teinte.nom || teinte.code} posé`; // confirmation
  navigator.vibrate?.(30); // retour au toucher
  majPanneauPeinture();
}
// Traite ce qui a été dit (ou écrit) : pose la teinte, ou propose les plus proches.
function appliquerCouleurDite(phrases) {
  if (!nuancierChromatic) { voixCouleur.message = 'Le nuancier n\'est pas encore chargé, réessaie.'; majPanneauPeinture(); return; } // liste pas encore là
  if (/^annul/.test(texteSimple(phrases[0]))) { annulerPeinture(); voixCouleur.message = '↶ Couleur précédente'; majPanneauPeinture(); return; } // « annule »
  if (/^(je (la |le )?)?garde( la| le)?$/.test(texteSimple(phrases[0]))) { if (!teintesGardees[teintePosee()?.code]?.garde) basculerTeinteGardee(); majPanneauPeinture(); return; } // « je la garde »
  const demandePlafond = /^(?:(sans|pas) (?:le |de )?plafond|plafond (blanc)|(?:avec (?:le )?plafond|plafond en couleur))$/.exec(texteSimple(phrases[0])); // « sans le plafond », « plafond blanc », « avec le plafond »
  if (demandePlafond) { reglerPlafondEnCouleur(!(demandePlafond[1] || demandePlafond[2])); voixCouleur.message = plafondEnCouleur ? 'Plafond de la couleur des murs' : 'Plafond blanc'; majPanneauPeinture(); return; } // interrupteur à la voix
  if (/\b(cuisine|plafond)\b/.test(texteSimple(phrases[0]))) viserCuisine(); // « plafond cuisine vert cardère » : change de cible
  const resultat = trouverTeinte(phrases, nuancierChromatic); // recherche sur l'appareil, sans IA
  if (resultat.teinte) { poserTeinteDite(resultat.teinte); return; } // sûr : posée tout de suite
  voixCouleur.propositions = resultat.propositions; // pas sûr : on ne peint rien
  voixCouleur.message = resultat.codeInconnu ? `La référence ${resultat.codeInconnu} n'existe pas.` : `Entendu « ${phrases[0]} ». ${resultat.propositions.length ? 'Laquelle ?' : 'Pas trouvé : redis-la, ou dis la référence.'}`; // message clair
  majPanneauPeinture();
}
// Coupe l'écoute en cours et l'oublie : ses signaux tardifs ne comptent plus.
// (Claude, 29/12/2026) Panne vue par Yoann : après deux couleurs, le micro n'écoutait plus. L'ancien code attendait le signal « micro coupé »
// du téléphone (onend), qui n'arrive pas toujours : il se croyait encore en écoute. Désormais, rien ne dépend de ce signal.
function couperMicro() {
  const micro = voixCouleur.reconnaissance; // écoute en cours, s'il y en a une
  clearTimeout(voixCouleur.silence); clearTimeout(voixCouleur.garde); clearTimeout(voixCouleur.relance); // plus aucune minuterie
  voixCouleur.reconnaissance = null; voixCouleur.ecoute = false; // prêt pour le prochain toucher, tout de suite
  if (!micro) return; // rien à couper
  micro.onresult = micro.onerror = micro.onend = micro.onstart = null; // on ne l'écoute plus
  try { micro.abort(); } catch (probleme) { console.warn('Micro déjà coupé', probleme); } // libère le micro du téléphone
}
// Affiche un message sans redessiner le panneau : un toucher en cours sur un bouton n'est pas perdu.
function direMessageVoix(message) {
  voixCouleur.message = message; // gardé pour le prochain dessin
  const zone = panneauPeinture.querySelector('[data-voix-message]'); // ligne sous le bouton
  if (zone) zone.textContent = message; // seulement le texte
}
// Bouton 🎤 : une phrase, puis le micro se coupe tout seul.
function ecouterCouleur() {
  const dejaEntendu = voixCouleur.ecoute && voixCouleur.phrases.length; // second toucher après avoir parlé
  if (dejaEntendu) { terminerEcoute(''); return; } // on prend ce qui a été entendu
  const occupe = voixCouleur.ecoute; // second toucher sans rien d'entendu : on repart de zéro
  couperMicro(); // jamais deux écoutes à la fois
  if (!peintureEcran.cle) viserCuisine(); // cible par défaut
  voixCouleur.propositions = []; voixCouleur.phrases = []; // nouvelle demande
  if (!Reconnaissance) { voixCouleur.message = 'Utilise le micro du clavier, ou écris.'; majPanneauPeinture(); panneauPeinture.querySelector('[data-p="dictee"]')?.focus(); return; } // appareil sans reconnaissance
  if (carnet.ecoute) carnet.reco?.abort(); // un seul micro à la fois
  voixCouleur.ecoute = true; voixCouleur.message = 'Je t\'écoute : référence ou nom…'; // affiché avant le démarrage
  majPanneauPeinture(); panneauPeinture.scrollTop = 0; // bouton et message en vue
  if (occupe) voixCouleur.relance = setTimeout(demarrerMicro, 300); else demarrerMicro(); // laisse au téléphone le temps de libérer le micro
}
// Démarre une écoute neuve ; la fin est décidée ici, par nos minuteries.
function demarrerMicro() {
  const micro = new Reconnaissance(); // écoute neuve à chaque toucher
  micro.lang = 'fr-FR'; micro.interimResults = true; micro.maxAlternatives = 5; // français, texte provisoire, cinq hypothèses
  micro.onstart = () => { clearTimeout(voixCouleur.garde); voixCouleur.garde = setTimeout(() => terminerEcoute('no-speech'), 9000); }; // micro ouvert (autorisation donnée) : 9 s au plus sans parole
  micro.onresult = evenement => { // le navigateur a entendu quelque chose
    const derniere = evenement.results[evenement.results.length - 1]; // dernière phrase reçue
    voixCouleur.phrases = Array.from(derniere, hypothese => hypothese.transcript).filter(phrase => phrase.trim()); // ses hypothèses non vides
    if (!voixCouleur.phrases.length) return; // Android envoie parfois un texte vide
    direMessageVoix(`« ${voixCouleur.phrases[0]} »`); // montre ce qui est entendu
    clearTimeout(voixCouleur.garde); clearTimeout(voixCouleur.silence); // la parole continue peut-être
    voixCouleur.silence = setTimeout(() => terminerEcoute(''), derniere.isFinal ? 350 : 1300); // phrase finie, ou silence : on applique
  };
  micro.onerror = evenement => terminerEcoute(evenement.error); // refus, silence, réseau…
  micro.onend = () => terminerEcoute('no-speech'); // coupé par le téléphone : on applique ce qu'on a
  voixCouleur.reconnaissance = micro; // retenue pour pouvoir la couper
  try { micro.start(); } catch (probleme) { console.warn('Micro de la peinture', probleme); terminerEcoute('demarrage'); } // démarrage refusé
}
// Fin de l'écoute, une seule fois, quel que soit le signal arrivé en premier.
function terminerEcoute(erreur) {
  if (!voixCouleur.ecoute) return; // déjà terminée
  const phrases = voixCouleur.phrases; // ce qui a été entendu
  couperMicro(); voixCouleur.phrases = []; // micro libéré avant de peindre
  if (!peintureEcran.actif) return; // panneau fermé entre-temps : ne rien peindre
  if (phrases.length) voixCouleur.ecrire = false; // le micro marche : le champ de secours laisse la place à la palette
  if (phrases.length) { appliquerCouleurDite(phrases); panneauPeinture.scrollTop = 0; return; } // cas normal
  const impossible = !['no-speech', 'aborted'].includes(erreur); // vraie panne, pas un simple silence
  if (impossible) voixCouleur.ecrire = true; // ajoute le champ à écrire
  voixCouleur.message = erreur === 'not-allowed' ? 'Micro refusé : autorise-le, ou écris la couleur.' : impossible ? `Le micro n'a pas marché (${erreur}). Touche 🎤 pour réessayer, ou écris.` : 'Rien entendu : touche 🎤 et parle.'; // quoi faire
  majPanneauPeinture();
}
// Partie « voix » du panneau : gros bouton, message, propositions, champ de secours.
function htmlVoixCouleur() {
  const cible = cibleCuisine(peintureEcran.cle) ? (plafondEnCouleur ? 'cuisine, murs et plafond' : 'cuisine, murs seulement') : nomFace(peintureEcran.cle); // ce qui sera peint
  let html = `<button data-p="voix" style="display:block;width:100%;font:600 16px system-ui;border:0;border-radius:12px;padding:13px;margin:8px 0 4px;cursor:pointer;background:${voixCouleur.ecoute ? '#d1242f' : '#f5b800'};color:${voixCouleur.ecoute ? '#fff' : '#1e2429'}">${voixCouleur.ecoute ? '● J\'écoute…' : '🎤 Dire la couleur'}<br><small style="font-weight:400">${esc(cible)}</small></button>`; // bouton principal
  html += `<p data-voix-message style="margin:6px 0">${esc(voixCouleur.message)}</p>`; // entendu, posé, ou quoi faire
  for (const teinte of voixCouleur.propositions) html += `<button data-p="proposition:${esc(teinte.code)}" style="display:flex;align-items:center;gap:10px;width:100%;border:0;border-radius:10px;padding:8px;margin:4px 0;font:14px system-ui;cursor:pointer;background:#38424a;color:#fff"><span style="width:30px;height:30px;border-radius:7px;background:${teinte.hex}"></span><b>${esc(teinte.code)}</b> ${esc(teinte.nom)}</button>`; // un toucher = posée
  if (voixCouleur.ecrire) html += '<input data-p="dictee" placeholder="0767, ou vert cardère" style="width:100%;box-sizing:border-box;margin:4px 0;padding:10px;border-radius:8px;border:0;font:16px system-ui">'; // 16 px : l'iPhone ne zoome pas
  return html;
}

// ---------- Peinture à l'écran (24/11) : bouton 🎨, clic sur un mur, nuancier Chromatic ----------
// Hors VR, en vue d'ensemble comme en visite : un clic (sans glisser) sur un mur le choisit (calque
// jaune) ; le panneau montre sa teinte, une recherche (code « 0767 » ou nom « cardère »), des
// familles et les pastilles ; clic = appliquer. Annuler, Couleur d'origine (ce mur), Tout remettre.
let peintureEcran = { actif: false, cle: null, filtre: '', famille: '' };
const boutonPeinture = document.createElement('button');
boutonPeinture.id = 'peinture';
boutonPeinture.setAttribute('aria-pressed', 'false');
boutonPeinture.textContent = '🎨 Peinture';
document.getElementById('meubles')?.after(boutonPeinture);
const panneauPeinture = document.createElement('div');
panneauPeinture.style.cssText = 'position:fixed;right:12px;top:var(--haut-reserve,110px);z-index:7;display:none;width:min(360px,calc(100vw - 24px));max-height:' + (TELEPHONE ? '64vh' : '72vh') + ';overflow:auto;background:#1e2429;color:#fff;border-radius:14px;padding:10px;font:14px system-ui;box-shadow:0 8px 24px rgb(0 0 0 / .4)';
panneauPeinture.classList.add('repliable'); // (05/12) se replie quand on bouge la vue
document.body.append(panneauPeinture);
const btnP = (act, lib, fond = '#38424a') => `<button data-p="${act}" style="font:600 13px system-ui;border:0;border-radius:999px;padding:7px 11px;margin:3px 3px 0 0;cursor:pointer;background:${fond};color:#fff">${lib}</button>`;
function majPanneauPeinture() {
  panneauPeinture.style.display = peintureEcran.actif ? 'block' : 'none';
  if (!peintureEcran.actif) return;
  const barre = document.querySelector('.barre');
  if (barre) document.body.style.setProperty('--haut-reserve', `${Math.round(barre.getBoundingClientRect().bottom) + 8}px`);
  const cle = peintureEcran.cle, txt = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let html = '<b>🎨 Peinture</b>' + htmlVoixCouleur() + htmlPlafondEnCouleur() + htmlTeintesGardees(); // (Claude, 29/12/2026) micro, puis couleurs gardées, en tête du panneau
  if (!cle) html += '<p style="margin:8px 0;color:#cdd">Pour une autre pièce, touche d\'abord son mur.</p>';
  else {
    const hex = couleurDe(cle), ref = peinturesRef[cle], origine = couchesVR.find(c => c.userData.peinture.cle === cle)?.userData.peinture.origine;
    const refOrig = nuancierChromatic?.find(t => t.hex.toLowerCase() === String(origine).toLowerCase());
    html += `<p style="margin:8px 0 4px">${cibleCuisine(cle) ? (plafondEnCouleur ? 'Cuisine, murs et plafond' : 'Cuisine, murs seulement') : txt(nomFace(cle))}</p>
      <div style="display:flex;align-items:center;gap:8px"><span style="width:34px;height:34px;border-radius:8px;border:1px solid #fff4;background:${hex}"></span>
      <span>${ref ? `<b>${txt(ref.code)}</b> ${txt(ref.nom)}` : hex === origine ? `Couleur d'origine${refOrig ? ` · <b>${txt(refOrig.code)}</b> ${txt(refOrig.nom)}` : ''}` : txt(hex)}</span></div>`;
  }
  html += `<div>${btnP('annuler', '↶ Annuler', historiquePeinture.length ? '#38424a' : '#2a3036')}${cle ? btnP('origine', '⟲ Couleur d\'origine') : ''}${Object.keys(peinturesVR).length ? btnP('tout', '⟲ Tout remettre d\'origine', '#7a2e2e') : ''}${btnP('fermer', 'OK', '#f5b800')}</div>`;
  { // (Claude, 29/12/2026) palette toujours affichée, même après la voix ou sans mur choisi (demande de Yoann)
    html += `<input data-p="recherche" placeholder="Code (0767) ou nom (cardère)…" value="${txt(peintureEcran.filtre)}" style="width:100%;box-sizing:border-box;margin:8px 0 4px;padding:7px;border-radius:8px;border:0;font:inherit">
      <div>${FAMILLES.map(f => btnP(`famille:${f}`, f, peintureEcran.famille === f ? '#f5b800' : '#38424a')).join('')}</div>`;
    const sansAccent = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const q = sansAccent(peintureEcran.filtre.trim());
    const liste = (nuancierChromatic || []).filter(t => (!peintureEcran.famille || sansAccent(t.nom).startsWith(sansAccent(peintureEcran.famille))) &&
      (!q || sansAccent(`${t.code} ${t.nom}`).includes(q)));
    html += `<p style="margin:6px 0 4px;color:#aab;font-size:12px">${nuancierChromatic ? `${liste.length} teinte${liste.length > 1 ? 's' : ''} Chromatic${liste.length > 240 ? ' (240 premières : affine la recherche)' : ''}` : 'Nuancier en cours de chargement…'}</p>
      <div style="display:grid;grid-template-columns:repeat(8,1fr);gap:4px">${liste.slice(0, 240).map(t =>
        `<button data-p="teinte:${txt(t.code)}" title="${txt(t.code)} ${txt(t.nom)}" style="aspect-ratio:1;border-radius:6px;border:1px solid #0003;background:${t.hex};cursor:pointer"></button>`).join('')}</div>`;
  }
  panneauPeinture.innerHTML = html;
  const champ = panneauPeinture.querySelector('[data-p="recherche"]');
  if (champ && peintureEcran.focus) { champ.focus(); champ.setSelectionRange(champ.value.length, champ.value.length); }
}
// ---------- Couleurs gardées (Claude, 29/12/2026, demande de Yoann pour Sophie) ----------
// Sophie garde les teintes qui lui plaisent et passe de l'une à l'autre d'un toucher, sans les redire. Partagées par le foyer (clé
// _peinturesGardees de la ligne mobilier), avec une copie dans le navigateur : sans réseau, rien n'est perdu.
// Une fiche par référence : { code, nom, hex, garde, maj } ; retirée = garde à faux, pour ne pas revenir depuis un autre appareil.
const teintesGardees = {}; // fiches connues, rangées par référence
let teintesGardeesLocales = {}; // copie de cet appareil
try { teintesGardeesLocales = JSON.parse(localStorage.getItem('maquette-peintures-gardees') || '{}'); } catch { /* copie illisible : on part du foyer */ }
for (const source of [window.MAISON_MOBILIER?._peinturesGardees || {}, teintesGardeesLocales]) { // le foyer, puis cet appareil
  for (const fiche of Object.values(source)) if (!teintesGardees[fiche.code] || teintesGardees[fiche.code].maj < fiche.maj) teintesGardees[fiche.code] = fiche; // la plus récente gagne
}
// Envoie des fiches au foyer ; en cas d'échec, la copie de l'appareil repart à la prochaine ouverture.
async function envoyerTeintesGardees(fiches) {
  try { localStorage.setItem('maquette-peintures-gardees', JSON.stringify(teintesGardees)); } catch { /* navigateur sans stockage */ }
  try { await window.MAISON_FUSIONNER_MOBILIER?.({ _peinturesGardees: fiches }); } catch (probleme) { console.warn('Couleurs gardées non envoyées, elles repartiront à la prochaine ouverture', probleme); }
}
// À l'ouverture : renvoie ce que le foyer n'a pas encore reçu de cet appareil.
const fichesEnRetard = Object.fromEntries(Object.entries(teintesGardees).filter(([code, fiche]) => (window.MAISON_MOBILIER?._peinturesGardees?.[code]?.maj || 0) < fiche.maj));
if (window.MAISON_FUSIONNER_MOBILIER && Object.keys(fichesEnRetard).length) envoyerTeintesGardees(fichesEnRetard);
// Teinte du nuancier posée sur le mur visé (ou la cuisine), y compris la couleur d'origine ; rien si elle n'est pas au nuancier.
function teintePosee() {
  const cle = peintureEcran.cle || faceVertes()[0]; // même cible que le micro
  if (!cle) return null; // maquette sans cuisine verte
  const couleur = String(couleurDe(cle)).toLowerCase(), code = peinturesRef[cle]?.code; // couleur affichée et sa référence
  return nuancierChromatic?.find(teinte => code ? teinte.code === code : teinte.hex.toLowerCase() === couleur) || null; // par référence, sinon par couleur
}
// Garde la teinte posée, ou la retire si elle l'était déjà.
function basculerTeinteGardee() {
  const teinte = teintePosee(); // teinte concernée
  if (!teinte) return; // couleur hors nuancier
  const garde = !teintesGardees[teinte.code]?.garde; // l'inverse de l'état actuel
  teintesGardees[teinte.code] = { code: teinte.code, nom: teinte.nom, hex: teinte.hex, garde, maj: Date.now() }; // fiche datée
  envoyerTeintesGardees({ [teinte.code]: teintesGardees[teinte.code] }); // seulement cette fiche
  voixCouleur.message = garde ? `⭐ ${teinte.nom || teinte.code} gardée` : `${teinte.nom || teinte.code} retirée`; // confirmation
  navigator.vibrate?.(20); // retour au toucher
}
// Interrupteur du plafond, montré seulement quand on peint la cuisine.
function htmlPlafondEnCouleur() {
  if (!cibleCuisine(peintureEcran.cle) || !choixPlafond()) return ''; // autre pièce
  return `<button data-p="plafond" role="switch" aria-checked="${plafondEnCouleur}" style="display:flex;align-items:center;gap:10px;width:100%;border:0;border-radius:12px;padding:10px 12px;margin:6px 0;cursor:pointer;background:#38424a;color:#fff;font:600 14px system-ui;text-align:left">
    <span style="flex:1">Plafond${plafondEnCouleur ? ' de la couleur des murs' : ' blanc'}</span>
    <span style="flex:none;width:46px;height:26px;border-radius:13px;position:relative;background:${plafondEnCouleur ? '#f5b800' : '#7a858d'}"><i style="position:absolute;top:3px;left:${plafondEnCouleur ? 23 : 3}px;width:20px;height:20px;border-radius:50%;background:#fff"></i></span></button>`; // jaune = en couleur, gris = blanc
}
// Rangée des couleurs gardées : un toucher = posée ; celle qui est posée est entourée en jaune.
function htmlTeintesGardees() {
  const posee = teintePosee(), gardees = Object.values(teintesGardees).filter(fiche => fiche.garde).sort((premiere, seconde) => premiere.maj - seconde.maj); // dans l'ordre où elle les a gardées
  let html = posee ? btnP('garder', teintesGardees[posee.code]?.garde ? `★ ${esc(posee.nom || posee.code)} : retirer` : `☆ Garder ${esc(posee.nom || posee.code)}`) : ''; // garder ou retirer la teinte affichée
  if (gardees.length) html += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:6px;margin:8px 0">${gardees.map(fiche => `<button data-p="gardee:${esc(fiche.code)}" aria-pressed="${posee?.code === fiche.code}" style="border:0;border-radius:10px;padding:4px;cursor:pointer;color:#fff;font:600 11px system-ui;background:#38424a;outline:${posee?.code === fiche.code ? '3px solid #f5b800' : 'none'}"><span style="display:block;height:34px;border-radius:7px;margin-bottom:3px;background:${esc(fiche.hex)}"></span>${esc(fiche.nom || fiche.code)}</button>`).join('')}</div>`; // grandes pastilles avec le nom
  return html;
}

function choisirFaceEcran(cle) {
  if (peintureEcran.cle) surbrillance(peintureEcran.cle).visible = false;
  peintureEcran.cle = cle;
  voixCouleur.message = ''; voixCouleur.propositions = []; // (Claude, 29/12/2026) nouveau mur : ancien message effacé
  if (cle) { const g = surbrillance(cle); g.visible = true; if (g.children[0]) g.children[0].material.opacity = 0.3; }
  majPanneauPeinture();
}
panneauPeinture.addEventListener('click', e => {
  const b = e.target.closest('[data-p]');
  if (!b || b.tagName === 'INPUT') return;
  const v = b.dataset.p;
  peintureEcran.focus = false;
  if (v === 'voix') { ecouterCouleur(); return; } // (Claude, 29/12/2026) micro
  if (voixCouleur.ecoute) couperMicro(); // autre bouton touché pendant l'écoute : on l'arrête
  if (v.startsWith('proposition:')) { const proposee = nuancierChromatic?.find(teinte => teinte.code === v.slice(12)); if (proposee) poserTeinteDite(proposee); return; } // teinte proposée après la voix
  if (v === 'plafond') { voixCouleur.message = ''; reglerPlafondEnCouleur(!plafondEnCouleur); navigator.vibrate?.(20); majPanneauPeinture(); return; } // (Claude, 29/12/2026) plafond en couleur ou blanc
  if (v === 'garder') { basculerTeinteGardee(); majPanneauPeinture(); return; } // (Claude, 29/12/2026) garder ou retirer la teinte affichée
  if (v.startsWith('gardee:')) { const gardee = teintesGardees[v.slice(7)]; if (gardee && teintePosee()?.code !== gardee.code) poserTeinteDite(gardee); return; } // couleur gardée : posée d'un toucher
  voixCouleur.message = ''; voixCouleur.propositions = []; // autre bouton : l'ancien message n'a plus de sens
  if (v === 'annuler') annulerPeinture();
  else if (v === 'origine' && peintureEcran.cle) { const o = couchesVR.find(c => c.userData.peinture.cle === peintureEcran.cle)?.userData.peinture.origine; if (o) peindreFace(peintureEcran.cle, o); }
  else if (v === 'tout' && confirm('Remettre tous les murs repeints à leur couleur d\'origine ?')) toutRemettrePeinture();
  else if (v === 'fermer') { peintureEcran.actif = false; couperMicro(); choisirFaceEcran(null); boutonPeinture.setAttribute('aria-pressed', 'false'); }
  else if (v.startsWith('famille:')) { const f = v.slice(8); peintureEcran.famille = peintureEcran.famille === f ? '' : f; }
  else if (v.startsWith('teinte:')) {
    if (!peintureEcran.cle) viserCuisine(); // (Claude, 29/12/2026) aucun mur choisi : la cuisine, comme pour la voix
    const t = nuancierChromatic?.find(x => x.code === v.slice(7));
    if (t && peintureEcran.cle) { peindreFace(peintureEcran.cle, t.hex, false, { code: t.code, nom: t.nom }); surbrillance(peintureEcran.cle).visible = false; } // (Claude, 29/12/2026) voile jaune retiré : on voit la vraie couleur
  }
  majPanneauPeinture();
});
panneauPeinture.addEventListener('input', e => {
  if (e.target.dataset.p === 'dictee') { // (Claude, 29/12/2026) dictée du clavier : posée après une courte pause
    const phrase = e.target.value.trim(); clearTimeout(voixCouleur.minuterie); // la phrase n'est peut-être pas finie
    if (phrase) voixCouleur.minuterie = setTimeout(() => { if (peintureEcran.actif) appliquerCouleurDite([phrase]); }, 1200); // plus rien n'arrive : on applique
    return;
  }
  if (e.target.dataset.p !== 'recherche') return;
  peintureEcran.filtre = e.target.value; peintureEcran.focus = true;
  majPanneauPeinture();
});
boutonPeinture.addEventListener('click', () => {
  peintureEcran.actif = !peintureEcran.actif;
  boutonPeinture.setAttribute('aria-pressed', String(peintureEcran.actif));
  if (!peintureEcran.actif) { couperMicro(); choisirFaceEcran(null); } // panneau fermé : micro coupé
  majPanneauPeinture();
});
// Clic sans glisser sur un mur : on le choisit (le rayon ne voit que les couches de peinture
// et les murs, pour ne pas viser à côté).
let departPeinture = null;
rendu.domElement.addEventListener('pointerdown', e => { departPeinture = { x: e.clientX, y: e.clientY }; });
rendu.domElement.addEventListener('pointerup', e => {
  if (!peintureEcran.actif || !departPeinture || Math.hypot(e.clientX - departPeinture.x, e.clientY - departPeinture.y) > SEUIL_TOUCHER) return;
  const r = rendu.domElement.getBoundingClientRect();
  pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  rayonMeuble.setFromCamera(pointeur, mode === 'visite' ? camVisite : camEnsemble);
  const vus = couchesVR.filter(c => { for (let x = c; x; x = x.parent) if (!x.visible) return false; return true; });
  // (Claude, 29/12/2026) Toucher le plafond peint de la cuisine choisit ses murs : ils ont toujours la même couleur (Yoann n'arrivait pas à le changer).
  const plafondsPeints = zonesPlafondChoix.map(zone => zone.mesh).filter(morceau => morceau.visible && morceau.material.visible); // seulement la forme affichée
  const h = rayonMeuble.intersectObjects([...vus, ...plafondsPeints, ...piecesDeMur.filter(m => m.visible)], false)[0];
  choisirFaceEcran(plafondsPeints.includes(h?.object) ? faceVertes()[0] || null : h?.object.userData.peinture?.cle || null); // un mur de la cuisine, ou le mur touché
});

// Historique des déplacements au casque : A/B (✋) remet le dernier meuble déplacé, avec ceux
// qui le suivent (chaises de la table), à sa place d'avant.
const histoMeublesVR = [];
function annulerDeplacementVR() {
  const h = histoMeublesVR.pop();
  if (!h) return;
  bougerMeuble(h.g, h.x, h.y, h.angle);
  for (const s of h.suiveurs) { Object.assign(s.f.userData, { x: s.x, y: s.y, angle: s.angle }); s.f.userData.places[phase] = { ...s.f.userData.places[phase], x: s.x, y: s.y, angle: s.angle }; placerMeuble(s.f); }
  sauverMeubles();
}
// --- S'asseoir (24/11) : A/B en visant un canapé, un lit, une chaise… ; marcher ou A/B = se lever ---
const SIEGES = /canape|fauteuil|lit|banquette|chaise|pouf|banc/i;
const hauteurAssise = o => (/lit/i.test(o.modele) ? 0.55 : /pouf/i.test(o.modele) ? 0.4 : 0.46);
function sAsseoir(g) {
  const o = g.userData.meuble, a = (g.userData.angle || 0) * Math.PI / 180, fx = Math.sin(a), fy = -Math.cos(a);
  const p = new THREE.Vector3(); g.getWorldPosition(p);
  // Face au devant du siège ; la tête (décalée dans la pièce réelle) ramenée au-dessus de l'assise.
  eTete.setFromQuaternion(camXR.quaternion, 'YXZ');
  lacetChariot = Math.atan2(-fx, fy) - eTete.y;
  const hx = camXR.position.x, hz = camXR.position.z, c = Math.cos(lacetChariot), s = Math.sin(lacetChariot);
  joueur.x = p.x + fx * 0.05 - (hx * c + hz * s);
  joueur.z = p.z - fy * 0.05 - (-hx * s + hz * c);
  joueur.alt = g.position.y - M(o.z || 0);
  etatVR.assis = hauteurAssise(o) + 0.72 - camXR.position.y; // yeux d'une personne assise
  etatVR.assisSur = g;
  majAideVR();
}
function seLever() {
  etatVR.assisSur = null;
  etatVR.assis = camXR.position.y < 1.4 ? 1.65 - camXR.position.y : 0;
  majAideVR();
}
// --- Prendre un meuble à la main (24/11) : main contre le meuble + gâchette ; il suit la main
// (et tourne avec elle) jusqu'à ce qu'on lâche. ---
let saisieMain = null;
const boiteProche = new THREE.Box3();
function meubleSousLaMain(vMainPos) {
  let meilleur = null, dMin = 0.06;
  for (const g of meubles) {
    if (!g.visible || g.userData.meuble.fixe || g.userData.places[phase]?.reserve) continue;
    if (Math.hypot(g.position.x - vMainPos.x, g.position.z - vMainPos.z) > 1.6) continue;
    // Boîte gardée en cache tant que le meuble n'a pas bougé (calcul coûteux à chaque image).
    const u = g.userData, cle = `${u.x}|${u.y}|${u.angle}|${g.position.y}`;
    if (u.boiteVR?.cle !== cle) u.boiteVR = { cle, boite: new THREE.Box3().setFromObject(g) };
    boiteProche.copy(u.boiteVR.boite);
    const d = boiteProche.distanceToPoint(vMainPos);
    if (d < dMin) { dMin = d; meilleur = g; }
  }
  return meilleur;
}
const lacetMain = m => { const q = new THREE.Quaternion(); m.grip.getWorldQuaternion(q); return new THREE.Euler().setFromQuaternion(q, 'YXZ').y; };

// ---------- (04/12) Prise façon Half-Life: Alyx (« gants à gravité »), demandée par Yoann ----------
// Petit objet visé (chaise, lampe, coussin…) : il s'illumine en orange. Gâchette = il est
// verrouillé ; petit coup de poignet vers soi (ou vers le haut) = il saute en cloche jusqu'à la
// main. Gâchette tenue : il reste dans la main et tourne avec elle. On lâche : il tombe (et part
// un peu si on le lance), puis il est posé et enregistré comme un déplacement normal (A/B annule).
// Gros meubles et meubles suivis par d'autres (table et ses chaises) : inchangé, ils glissent au sol.
// Coût : une boîte calculée une fois par objet, puis quelques additions par image.
const TAILLE_MAX_PRISE = 1.3;  // m : au-delà, le meuble glisse au sol au lieu de venir dans la main
const VITESSE_GESTE = 1.1;     // m/s de la main vers soi (ou vers le haut) pour l'attirer
const DUREE_VOL = 0.45;        // s de vol jusqu'à la main
const DUREE_VERROU = 2.5;      // s : sans geste, le verrou se relâche
let attraction = null;         // { m, g, etat: 'verrou' | 'vol' | 'tenu' | 'chute', … }
const lueur = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshBasicMaterial({ color: '#ff9a2e', transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
lueur.visible = false;
marquerOutil(lueur);
const boiteObjet = new THREE.Box3(), vCentreObjet = new THREE.Vector3(), vVitesseMain = new THREE.Vector3(), vVersSoi = new THREE.Vector3();
const vPointMain = new THREE.Vector3(), vAvantMain = new THREE.Vector3(), qPrise = new THREE.Quaternion(), AXE_HAUT = new THREE.Vector3(0, 1, 0);
// Boîte de l'objet dans son propre repère (sans sa position ni sa rotation), calculée une fois.
function boiteLocale(g) {
  const u = g.userData;
  // Recalculée si le modèle 3D (.glb) a remplacé le meuble simplifié depuis (nombre d'enfants changé).
  const enfants = g.children.filter(o => o !== lueur).length;
  if (u.boiteLocale?.enfants === enfants) return u.boiteLocale;
  const avaitLueur = lueur.parent === g;
  if (avaitLueur) g.remove(lueur);
  const position = g.position.clone(), rotation = g.rotation.y;
  g.position.set(0, 0, 0); g.rotation.y = 0; g.updateMatrixWorld(true);
  const parent = g.parent; if (parent) parent.updateMatrixWorld(true);
  // Le parent (scène) n'est pas déplacé : la boîte est donc bien celle du meuble seul.
  const b = new THREE.Box3().setFromObject(g);
  g.position.copy(position); g.rotation.y = rotation; g.updateMatrixWorld(true);
  if (avaitLueur) g.add(lueur);
  const taille = b.getSize(new THREE.Vector3()), centre = b.getCenter(new THREE.Vector3());
  return (u.boiteLocale = { taille, centre, max: Math.max(taille.x, taille.y, taille.z), enfants });
}
const objetAttirable = g => !!g && !g.userData.meuble.fixe && !suiveurs(g).length && boiteLocale(g).max <= TAILLE_MAX_PRISE;
// Lueur posée sur l'objet (enfant de l'objet : elle le suit pendant le vol).
function allumer(g, opacite) {
  if (lueur.parent !== g) {
    const b = boiteLocale(g);
    g.add(lueur);
    lueur.position.copy(b.centre);
    lueur.scale.copy(b.taille).multiplyScalar(1.06).addScalar(0.02);
  }
  lueur.visible = true;
  lueur.material.opacity = opacite;
}
const eteindre = () => { lueur.visible = false; };
// Point de prise : un peu devant la paume, plus loin pour un objet plus gros.
function pointDePrise(m, g, sortie) {
  m.grip.getWorldPosition(sortie);
  m.grip.getWorldQuaternion(qPrise);
  const recul = 0.06 + Math.max(boiteLocale(g).taille.x, boiteLocale(g).taille.z) * 0.45;
  return sortie.add(vAvantMain.set(0, -0.03, -recul).applyQuaternion(qPrise));
}
// Place l'objet pour que le centre de sa boîte soit en « centre », tourné de « lacet ».
function placerParCentre(g, centre, lacet) {
  g.rotation.y = lacet;
  g.position.copy(centre).sub(vCentreObjet.copy(boiteLocale(g).centre).applyAxisAngle(AXE_HAUT, lacet));
}
const centreMonde = (g, sortie) => sortie.copy(boiteLocale(g).centre).applyAxisAngle(AXE_HAUT, g.rotation.y).add(g.position);
// Pose finale : la position et l'angle deviennent ceux du meuble (comme un déplacement normal).
function poserObjetAttire(g) {
  const x = Math.round(g.position.x * 1000) / 10, y = Math.round(-g.position.z * 1000) / 10;
  const angle = Math.round(((g.rotation.y * 180 / Math.PI) % 360 + 360) % 360);
  bougerMeuble(g, x, y, angle);
  sauverMeubles();
}
// Renvoie true si la prise Alyx a géré la main droite pour cette image.
function gererAttraction(m, appui, clic, vibrer) {
  const maintenant = performance.now() / 1000;
  // Vitesse de la main (lissée), pour reconnaître le coup de poignet et le lancer.
  m.grip.getWorldPosition(vMain);
  if (m.posPrecedente) {
    const dt = Math.max(0.005, maintenant - m.tPrecedent);
    vVitesseMain.copy(vMain).sub(m.posPrecedente).divideScalar(dt);
    (m.vitesse ||= new THREE.Vector3()).lerp(vVitesseMain, 0.5);
  }
  (m.posPrecedente ||= new THREE.Vector3()).copy(vMain);
  m.tPrecedent = maintenant;

  const a = attraction;
  if (!a) {
    if (saisieVR) return false;
    const h = viser(m, meubles.filter(g => g.visible && !g.userData.meuble.fixe));
    const g = h && meubleDe(h.object);
    if (!objetAttirable(g)) { eteindre(); return false; } // gros meuble ou rien : glissement habituel
    montrerRayon(m, h, '#ff9a2e');
    cadre.visible = false;
    allumer(g, 0.07 + 0.04 * Math.sin(maintenant * 6));
    if (clic) { attraction = { m, g, etat: 'verrou', t0: maintenant }; vibrer(0.5, 40); }
    return true;
  }
  if (a.m !== m) return false;
  const g = a.g, u = g.userData;

  if (a.etat === 'verrou') {
    centreMonde(g, vCentreObjet);
    montrerRayon(m, { distance: vMain.distanceTo(vCentreObjet), point: vCentreObjet.clone() }, '#ff9a2e');
    allumer(g, 0.2 + 0.08 * Math.sin(maintenant * 14));
    if (!appui || maintenant - a.t0 > DUREE_VERROU) { attraction = null; eteindre(); return true; }
    camXR.getWorldPosition(vTete);
    vVersSoi.copy(vTete).sub(vCentreObjet).setY(0).normalize();
    const v = m.vitesse || vVitesseMain.set(0, 0, 0);
    const versSoi = v.x * vVersSoi.x + v.z * vVersSoi.z;
    if (versSoi > VITESSE_GESTE || v.y > VITESSE_GESTE * 1.2) {
      histoMeublesVR.push({ g, x: u.x, y: u.y, angle: u.angle, suiveurs: [] });
      Object.assign(a, { etat: 'vol', t0: maintenant, depart: vCentreObjet.clone(), lacet: g.rotation.y,
        cloche: 0.2 + Math.min(1, vMain.distanceTo(vCentreObjet) * 0.12) });
      vibrer(0.7, 60);
    }
    return true;
  }
  m.ligne.visible = m.bout.visible = false;
  if (a.etat === 'vol') {
    const s = Math.min(1, (maintenant - a.t0) / DUREE_VOL), e = s * s * (3 - 2 * s);
    pointDePrise(m, g, vPointMain);
    vCentreObjet.lerpVectors(a.depart, vPointMain, e);
    vCentreObjet.y += Math.sin(Math.PI * s) * a.cloche;
    placerParCentre(g, vCentreObjet, a.lacet);
    allumer(g, 0.25 * (1 - e) + 0.05);
    if (s >= 1) { Object.assign(a, { etat: 'tenu', lacetMain: lacetMain(m), lacetObjet: g.rotation.y }); vibrer(1, 90); eteindre(); }
    else if (!appui) Object.assign(a, { etat: 'chute', t0: maintenant, tPrecedent: maintenant, vitesse: new THREE.Vector3() });
    return true;
  }
  if (a.etat === 'tenu') {
    pointDePrise(m, g, vPointMain);
    placerParCentre(g, vPointMain, a.lacetObjet + (lacetMain(m) - a.lacetMain));
    if (!appui) {
      // Lancer : la vitesse de la main, limitée à 3 m/s à l'horizontale.
      const v = (m.vitesse || new THREE.Vector3()).clone();
      const horizontal = Math.hypot(v.x, v.z);
      if (horizontal > 3) { v.x *= 3 / horizontal; v.z *= 3 / horizontal; }
      Object.assign(a, { etat: 'chute', tPrecedent: maintenant, vitesse: v });
    }
    return true;
  }
  // Chute : pesanteur jusqu'à la hauteur où le meuble repose (son niveau et sa cote z).
  const dt = Math.min(0.05, maintenant - a.tPrecedent);
  a.tPrecedent = maintenant;
  a.vitesse.y -= 9.8 * dt;
  a.vitesse.x *= 0.98; a.vitesse.z *= 0.98;
  g.position.addScaledVector(a.vitesse, dt);
  const repos = (u.meuble.niveau ? BASE_ETAGE : 0) + M(u.meuble.z || 0);
  if (g.position.y <= repos) {
    g.position.y = repos;
    attraction = null;
    poserObjetAttire(g);
    vibrer(0.4, 40);
  }
  return true;
}
// Pour vérifier sans casque (console du navigateur) : window.priseAlyx.
window.priseAlyx = { basculerRallonge, objetAttirable, boiteLocale, placerParCentre, centreMonde, allumer, eteindre, meubles: () => meubles };
// Fin de la session VR pendant une prise : l'objet reprend sa dernière place enregistrée.
rendu.xr.addEventListener('sessionend', () => {
  if (attraction) { placerMeuble(attraction.g); attraction = null; }
  eteindre();
});

function majOutilsVR() {
  if (!majOutilsVR.aide) { majOutilsVR.aide = true; majAideVR(); }
  if (!etatHolo.construit) {
    camXR.getWorldPosition(vTete);
    const c = new THREE.Vector3(); holo.getWorldPosition(c);
    if (vTete.distanceTo(c) < 4) { etatHolo.construit = true; const t0 = performance.now(); try { construireHolo(); holo.visible = true; } catch (err) { erreurVR(err); } etatVR.holoMs = Math.round(performance.now() - t0); }
  }
  for (const m of manettesVR) {
    const src = m.src, gp = src?.gamepad;
    if (!src || !gp) continue;
    const gachette = gp.buttons[0]?.value || 0, poigne = gp.buttons[1]?.value || 0;
    plierMain(m.main, gachette, poigne);
    const appui = gachette > 0.6, clic = appui && !m.appuiAvant;
    m.appuiAvant = appui;
    if (src.handedness !== 'right') { m.ligne.visible = m.bout.visible = false; continue; } // main gauche : panneau d'aide
    const vibrer = (f, ms) => gp.hapticActuators?.[0]?.pulse?.(f, ms);

    // --- Sac à dos : main au-dessus de l'épaule droite ---
    camXR.getWorldPosition(vTete); camXR.getWorldDirection(vRegard);
    m.grip.getWorldPosition(vMain);
    const vers = vMain.clone().sub(vTete);
    const avant = vers.x * vRegard.x + vers.z * vRegard.z;
    const dansSac = vMain.y > vTete.y - 0.25 && avant < 0.12 && Math.hypot(vers.x, vers.z) < 0.45;
    if (dansSac && !m.dansSac) vibrer(0.35, 40);
    m.dansSac = dansSac;
    if (dansSac && clic) { ouvrirMenuOutils(); vibrer(0.8, 80); continue; }
    if (menuOutils.visible) {
      const h = viser(m, [menuOutils]);
      montrerRayon(m, h, '#ffd84a');
      menuOutils.children.forEach(t => { t.scale.setScalar(h?.object === t ? 1.12 : 1); });
      if (clic) {
        if (h?.object.userData.ui?.outil) { changerOutilDroit(0, h.object.userData.ui.outil); vibrer(0.7, 70); }
        menuOutils.visible = false;
      }
      continue;
    }

    if (outilDroit === 'son') {
      m.ligne.visible = m.bout.visible = false;
      if (clic) { if (sonVR.actif) arreterSon(); else lancerSon(); vibrer(0.5, 50); }
      continue;
    }

    if (majOutilsVR.cablage !== (outilDroit === 'electricite')) majCablage(majOutilsVR.cablage = outilDroit === 'electricite');
    if (outilDroit === 'electricite') {
      const s = elec();
      const hp = viser(m, s.groupe.children.filter(g => g.visible));
      let pt = null;
      for (let o = hp?.object; o && !pt; o = o.parent) pt = o.userData.point || null;
      const h = pt ? hp : viser(m, scene.children);
      montrerRayon(m, h, pt ? '#ff5a5a' : '#ffd84a');
      if (clic && h) {
        const ok = pt ? effacerPointVR(pt) : poserPointVR(h);
        vibrer(ok ? 0.6 : 0.2, ok ? 70 : 20);
        if (ok) majCablage(true);
      }
      continue;
    }

    if (outilDroit === 'coupe') {
      // (04/12) Coupe : la gâchette coupe la maison ou la remet entière.
      montrerRayon(m, null, '#5ad1ff');
      if (clic) { basculerCoupe(!coupe.actif); majAideVR(); vibrer(0.5, 50); }
      continue;
    }

    if (outilDroit === 'carnet') {
      // (05/12) Carnet vocal : gâchette tenue = micro ouvert ; en lâchant, la phrase part avec
      // l'objet visé au moment d'appuyer.
      const h = viser(m, scene.children);
      montrerRayon(m, h, carnet.ecoute ? '#ff4d4d' : '#f5b800');
      if (clic && !carnet.ecoute && Reconnaissance) {
        const g = h && meubleDeObjet(h.object);
        carnet.vise = g ? nomDeMeuble(g) : '';
        carnet.texte = ''; carnet.message = '';
        carnet.reco = ecouterCarnet('', t => { carnet.texte = t; majAideVR(); }, async () => {
          carnet.message = carnet.texte ? 'Envoi…' : 'Rien entendu';
          majAideVR();
          if (carnet.texte) { carnet.message = await envoyerCarnet(carnet.texte, carnet.vise); carnet.texte = ''; vibrer(0.8, 80); }
          majAideVR();
        });
        majAideVR(); vibrer(0.5, 40);
      }
      if (!appui && carnet.ecoute) carnet.reco?.stop();
      continue;
    }

    if (outilDroit === 'carrelage') {
      // (Claude, 29/12/2026) Panneau ouvert : on vise un bouton. À côté du panneau, la gâchette le ramène devant soi (il ne se perd jamais).
      const touche = panneauCarrelageVR.visible ? viser(m, [panneauCarrelageVR]) : null, bouton = boutonViseSol(touche);
      montrerRayon(m, touche, bouton ? '#ffd84a' : '#ffffff'); survolerBoutonSol(bouton);
      if (clic) {
        if (bouton) { actionPanneauSol(bouton); vibrer(0.7, 70); } // choix fait
        else if (!touche) { ouvrirPanneauCarrelageVR(); vibrer(0.4, 40); } // ouvert, ou ramené ; entre deux boutons, rien
      }
      continue;
    }

    if (outilDroit === 'reserve') {
      // (04/12) Réserves : on vise une punaise (levée / rouverte) ou une surface (nouvelle punaise).
      const hp = viser(m, reserves.groupe.children);
      const r = hp && reserveDe(hp.object);
      const h = r ? hp : viser(m, scene.children.filter(o => o !== reserves.groupe));
      montrerRayon(m, h, r ? '#2ea043' : '#e0322a');
      if (clic && h) {
        if (r) modifierReserve(r, { etat: r.etat === 'levee' ? 'ouverte' : 'levee' });
        else poserReserve(h);
        vibrer(0.6, 60);
      }
      continue;
    }

    if (outilDroit === 'metre') {
      const h = viser(m, scene.children);
      montrerRayon(m, h, '#ffd84a');
      if (!mesureVR.b) majMetre(h?.point); // mesure en direct entre le point 1 et le point visé
      if (clic && h) {
        if (mesureVR.b) { remettreMetre(); mesureVR.a = h.point.clone(); }
        else if (!mesureVR.a) mesureVR.a = h.point.clone();
        else mesureVR.b = h.point.clone();
        majMetre();
        vibrer(0.6, 50);
      }
      continue;
    }

    if (outilDroit === 'peinture') {
      // Nuancier ouvert : on vise d'abord ses pastilles et boutons.
      const hu = nuancierVR.visible ? viser(m, [nuancierVR]) : null;
      const ui = hu?.object.userData.ui;
      // Murs seulement (couches de peinture et murs) : on ne vise plus un meuble ou la pièce d'à côté.
      const h = ui ? hu : viser(m, [...couchesVR, ...piecesDeMur]);
      const face = !ui && h?.object.userData.peinture;
      montrerRayon(m, h, ui?.teinte?.hex || (face ? '#ffd84a' : '#ffffff'));
      m.bout.scale.setScalar(2);
      survolerMurVR(face ? face.cle : null);
      // (le titre garde 3 s un message de confirmation, voir « tout »)
      if (nuancierVR.visible && performance.now() > (nuancierVR.userData.messageJusqua || 0)) titreNuancier.userData.ecrire([ui?.teinte ? ui.teinte.nom : `${nomFace(murVR)} : choisis une couleur`]);
      if (clic) {
        if (ui?.teinte && murVR) { peindreFace(murVR, ui.teinte.hex, false, ui.teinte.ref); vibrer(0.7, 80); }
        else if (ui?.action === 'annuler') { annulerPeinture(); vibrer(0.5, 50); }
        else if (ui?.action === 'origine' && murVR) {
          const origine = couchesVR.find(c => c.userData.peinture.cle === murVR)?.userData.peinture.origine;
          if (origine) peindreFace(murVR, origine); vibrer(0.5, 50);
        } else if (ui?.action === 'tout') {
          // (02/12) Confirmation : un second clic dans les 3 secondes (avant : tout repartait d'un clic).
          if (performance.now() - (nuancierVR.userData.toutDemande || 0) < 3000) {
            nuancierVR.userData.toutDemande = 0; toutRemettrePeinture(); vibrer(0.8, 90);
            titreNuancier.userData.ecrire(['Couleurs du plan remises (Annuler pour revenir)']);
          } else {
            nuancierVR.userData.toutDemande = performance.now(); vibrer(0.3, 30);
            titreNuancier.userData.ecrire(['Tout remettre ? Clique encore pour confirmer']);
          }
          nuancierVR.userData.messageJusqua = performance.now() + 3000;
        }
        else if (ui?.action === 'fermer') { choisirMurVR(null); nuancierVR.userData.pose = false; vibrer(0.4, 40); }
        else if (face) { choisirMurVR(face.cle); vibrer(0.5, 50); }
        // (viser à côté ne ferme plus le nuancier : on pouvait le perdre en ratant un bouton)
      }
      continue;
    }

    // --- ✋ Main (24/11, façon « gravity gloves » d'Alyx) : on vise, gâchette tenue = le meuble suit
    // le rayon au sol en douceur (vitesse limitée, jamais à plus de 6 m), on lâche = posé ;
    // A/B = annuler le dernier déplacement (ou s'asseoir si on vise un siège). La prise au contact
    // de la main, qui emportait les meubles à toute vitesse, est retirée.
    // Siège visé (pour A/B = s'asseoir)
    {
      const hs = viser(m, meubles.filter(g => g.visible && SIEGES.test(g.userData.meuble.modele || '')));
      const sg = hs && meubleDe(hs.object);
      // (04/12) Table visée (et pas un siège) : A/B déplie ou replie la rallonge.
      const ht = !sg && viser(m, meubles.filter(g => g.visible && g.rallonge));
      const tb = (ht && meubleDe(ht.object)) || null;
      if (sg !== majOutilsVR.siege || tb !== majOutilsVR.table) {
        majOutilsVR.siege = sg || null; majOutilsVR.table = tb;
        const l = AIDE_OUTILS.main;
        l[3] = sg ? `A/B : s'asseoir (${sg.userData.meuble.nom || 'siège'})`.slice(0, 44)
          : tb ? `A/B : ${tb.rallonge.ouvert ? 'replier' : 'déplier'} la rallonge` : 'A/B : annuler · sur un siège : s\'asseoir';
        majAideVR();
      }
    }
    if (!saisieVR && !attraction && manipulerHolo(m, appui, gp, manettesVR.find(x => x !== m))) { montrerRayon(m, null, '#5ad1ff'); m.ligne.scale.z = 1.5; continue; }
    // (04/12) Gâchette sur une baie à moins de 3 m : elle coulisse (ouverte / fermée), ou son volet
    // roulant monte / descend si elle ne coulisse pas.
    if (clic && !saisieVR && !attraction) {
      const hb = viser(m, [...baies.filter(b => b.groupe.visible).map(b => b.groupe), ...ouvrants.filter(u => u.groupe.visible).map(u => u.groupe)]);
      // (04/12) Façade de la cuisine visée : elle s'ouvre ou se ferme.
      const u = hb && hb.distance < 3 ? hb.object.userData.ouvrant : null;
      if (u) { basculerOuvrant(u); vibrer(0.4, 40); continue; }
      const b = hb && hb.distance < 3 ? hb.object.userData.baie : null;
      if (b) {
        const e = etatBaie(b);
        reglerBaie(b, b.n ? { ouvert: e.ouvert > 0.5 ? 0 : 1 } : { volet: e.volet > 0.5 ? 0 : 1 });
        vibrer(0.5, 60);
        continue;
      }
    }
    if (gererAttraction(m, appui, clic, vibrer)) continue; // (04/12) petits objets : prise façon Alyx
    if (saisieVR) {
      if (!appui) { caleBanquettesMur(); caleTableBanquette(); sauverMeubles(); cadre.visible = false; saisieVR = null; vibrer(0.4, 40); }
      else {
        matRay.identity().extractRotation(m.ray.matrixWorld);
        rayVR.ray.origin.setFromMatrixPosition(m.ray.matrixWorld);
        rayVR.ray.direction.set(0, 0, -1).applyMatrix4(matRay);
        // Rayon presque à l'horizontale : le point au sol partait au loin ; on ne bouge pas.
        if (rayVR.ray.direction.y < -0.08 && rayVR.ray.intersectPlane(saisieVR.plan, surSol)) {
          const u = saisieVR.g.userData, cx = M(u.x), cz = -M(u.y);
          let tx = surSol.x + saisieVR.dx, tz = surSol.z + saisieVR.dz;
          // Pas plus de 6 m de la tête, et 2 cm par image au plus (≈ 1 m/s) : déplacement doux.
          camXR.getWorldPosition(vTete);
          const dTete = Math.hypot(tx - vTete.x, tz - vTete.z);
          if (dTete > 6) { tx = vTete.x + (tx - vTete.x) * 6 / dTete; tz = vTete.z + (tz - vTete.z) * 6 / dTete; }
          let dx = (tx - cx) * 0.25, dz = (tz - cz) * 0.25;
          const pas = Math.hypot(dx, dz); if (pas > 0.02) { dx *= 0.02 / pas; dz *= 0.02 / pas; }
          bougerMeuble(saisieVR.g, Math.round((cx + dx) * 1000) / 10, Math.round(-(cz + dz) * 1000) / 10, u.angle);
          cadre.setFromObject(saisieVR.g);
        }
      }
    }
    const h = saisieVR ? null : viser(m, meubles.filter(g => g.visible && !g.userData.meuble.fixe));
    const g = h && meubleDe(h.object);
    montrerRayon(m, h, g ? '#ffd84a' : '#ffffff');
    if (!saisieVR) { cadre.visible = !!g; if (g) cadre.setFromObject(g); }
    if (g && clic) {
      const plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), -g.position.y);
      if (rayVR.ray.intersectPlane(plan, surSol)) {
        saisieVR = { g, plan, dx: g.position.x - surSol.x, dz: g.position.z - surSol.z };
        const u = g.userData;
        histoMeublesVR.push({ g, x: u.x, y: u.y, angle: u.angle, suiveurs: suiveurs(g).map(f => ({ f, x: f.userData.x, y: f.userData.y, angle: f.userData.angle })) });
      }
      vibrer(0.6, 60);
    }
  }
}
// Avant / Après au casque : PLUS le grip (sur l'Index il se déclenche dès qu'on tient la
// manette, Sophie basculait sans le vouloir, 19/11). On appuie sur le joystick droit (clic
// du stick) pour basculer ; voir majVR.
const boutonVR = document.createElement('button');
boutonVR.id = 'vr';
boutonVR.setAttribute('aria-pressed', 'false');
boutonVR.textContent = '🥽 VR';
boutonVR.title = 'Visite au casque (SteamVR lancé, maquette ouverte dans Chrome ou Edge sur le PC)';
document.getElementById('plafonds')?.after(boutonVR);
boutonVR.addEventListener('click', async () => {
  const session = rendu.xr.getSession();
  if (session) { arreterSon(); await session.end(); return; }
  try { preparerSon(); } catch (err) { console.warn('Son indisponible', err); } // geste utilisateur : l'audio est autorisé ici
  const ok = await navigator.xr?.isSessionSupported?.('immersive-vr').catch(() => false);
  if (!ok) {
    // (pas d'alert() : la fenêtre bloquait la page et le pilotage à distance, 23/11)
    etatVR.etape = 'casque non détecté : branche le casque, lance SteamVR (il met ~30 s), puis reclique sur 🥽 VR'; majSuiviVR();
    return;
  }
  etatVR.etape = 'demande de session'; etatVR.images = 0; etatVR.erreur = ''; etatVR.assis = undefined; majSuiviVR();
  // Chrome demande l'accès au casque dans une bulle près de la barre d'adresse : sans réponse,
  // la demande reste en attente sans erreur. On le dit à l'écran au bout de 3 s.
  setTimeout(() => {
    if (etatVR.etape === 'demande de session') { etatVR.etape = 'en attente : clique « Autoriser » dans la bulle de Chrome (en haut, près de l\'adresse), et vérifie que le casque est vert dans SteamVR'; majSuiviVR(); }
  }, 3000);
  const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
  etatVR.etape = 'session obtenue'; majSuiviVR();
  if (mode !== 'visite') changerMode('visite');
  // La visite au casque commence toujours dans la maison après travaux.
  if (phase !== 'apres') document.querySelector('[data-phase="apres"]')?.click();
  lacetChariot = joueur.lacet; // on garde l'orientation de la visite
  // Chrome (157) gère les calques WebXR : three.js prend alors une « projection layer », et avec
  // SteamVR (Index) aucune image n'est jamais livrée (« la page ne répond pas » dans le casque).
  // On cache les calques à three.js pour cette session : il revient au XRWebGLLayer classique,
  // qui fonctionne (testé le 19/11/2026, ~60-80 images/s).
  const etatRendu = Object.getOwnPropertyDescriptor(XRSession.prototype, 'renderState');
  if (etatRendu?.get) Object.defineProperty(s, 'renderState', {
    configurable: true,
    get() {
      const rs = etatRendu.get.call(this);
      return new Proxy(rs, { get: (t, k) => (k === 'layers' ? undefined : (typeof t[k] === 'function' ? t[k].bind(t) : t[k])) });
    },
  });
  try { await rendu.xr.setSession(s); } catch (err) { erreurVR(err); throw err; }
  etatVR.etape = 'en cours'; majSuiviVR();
  s.addEventListener('end', () => { etatVR.etape = 'terminée'; majSuiviVR(); });
  boutonVR.setAttribute('aria-pressed', 'true');
  s.addEventListener('end', () => boutonVR.setAttribute('aria-pressed', 'false'));
});

addEventListener('resize', () => {
  rendu.setSize(innerWidth, innerHeight);
  ombrageContact.composition?.setSize(innerWidth, innerHeight);
  for (const c of [camEnsemble, camVisite]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
});

appliquerPhase();
rendu.setAnimationLoop(boucle); // (et non requestAnimationFrame : obligatoire pour le casque)
