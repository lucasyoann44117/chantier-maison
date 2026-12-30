// Suivi de chantier : connexion, tableau de bord, postes, planning, devis et factures.
(function () {
  'use strict';

  // Le foyer partage un compte : l'appareil dit qui agit (Android = Yoann,
  // iPhone = Sophie) ; sur PC, le choix est gardé dans le navigateur.
  const AUTEURS = ['Yoann', 'Sophie'];
  function appareil() {
    const ua = navigator.userAgent;
    if (/Android/i.test(ua)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPhone';
    return 'PC';
  }
  function auteur() {
    if (appareil() === 'Android') return 'Yoann';
    if (appareil() === 'iPhone') return 'Sophie';
    try { return localStorage.getItem('chantier-auteur'); } catch (e) { return null; }
  }
  const base = creerBase(window.CHANTIER_CONFIG || {});
  const signer = champs => ({ ...champs, auteur: auteur() });
  const db = {
    ...base,
    ajouter: (table, lignes) => base.ajouter(table, [].concat(lignes).map(signer)),
    modifier: (table, id, champs) => base.modifier(table, id, signer(champs)),
  };
  const TABLES = ['postes', 'devis', 'devis_historique', 'factures', 'taches', 'relances', 'reglages', 'documents', 'prets'];
  const D = Object.fromEntries(TABLES.map(t => [t, []]));
  const filtres = { planning: 'tout', vue: 'liste', mode: 'prevu', factures: 'a_payer', documents: 'tous' };
  // État du Drive, donné par la sauvegarde lancée à l'ouverture.
  let drive = null;

  const NOUS = 'Nous';
  const STATUTS_POSTE = { a_contacter: 'À contacter', relance: 'Relancé', planifie: 'Planifié', en_cours: 'En cours', termine: 'Terminé' };
  const TON_POSTE = { a_contacter: 'neutre', relance: 'att', planifie: 'info', en_cours: 'info', termine: 'ok' };
  const STATUTS_DEVIS = { estimatif: 'Estimatif', valide: 'Validé', refuse: 'Refusé' };
  const TON_DEVIS = { estimatif: 'neutre', valide: 'ok', refuse: 'mal' };
  const STATUTS_FACTURE = { a_payer: 'À payer', paye: 'Payée' };
  const SOURCES = { banque: 'Banque', apport: 'Apport personnel' };
  const STATUTS_TACHE = { a_faire: 'À faire', en_cours: 'En cours', fait: 'Réalisé' };
  const MOYENS = { telephone: 'Téléphone', sms: 'SMS', email: 'E-mail', sur_place: 'Sur place' };
  const TYPES_DOC = { devis: 'Devis', facture: 'Facture', plan: 'Plan', photo: 'Photo', banque: 'Banque', assurance: 'Attestation d\'assurance', autre: 'Autre' };

  // ---------- Outils ----------

  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => (v == null || v === '' ? null : Number(v));
  const somme = l => l.reduce((a, v) => a + (num(v) || 0), 0);
  const arrondi = v => Math.round(v * 100) / 100;
  const fmtEuros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  const euros = v => (num(v) == null ? '—' : fmtEuros.format(v));
  const ecart = v => (v > 0 ? '+' : '') + fmtEuros.format(v);
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) + ' %' : '—');
  const jour = s => new Date(s + 'T00:00:00');
  const date = s => (s ? jour(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const dateCourte = s => (s ? jour(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '');
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const aujourdhui = () => iso(new Date());
  const trouve = (table, id) => D[table].find(x => x.id === id);
  const pastille = (texte, ton) => `<span class="pastille ${ton}">${esc(texte)}</span>`;
  const entreprises = () => [...new Set(D.postes.map(p => p.entreprise).filter(Boolean))].sort();
  const optionsPostes = () => Object.fromEntries(D.postes.map(p => [p.id, p.nom]));
  const montantDevis = d => num(d.montant_valide) ?? num(d.montant_estimatif);

  function periode(debut, fin) {
    if (!debut && !fin) return '';
    if (!debut || !fin || debut === fin) return date(debut || fin);
    return `${dateCourte(debut)} → ${date(fin)}`;
  }

  function message(texte, erreur) {
    if (/row-level security/i.test(texte)) texte = 'Accès refusé : ce compte n\'est pas autorisé.';
    const t = $('#toast');
    t.textContent = texte;
    t.classList.toggle('erreur', !!erreur);
    t.hidden = false;
    clearTimeout(message.minuteur);
    message.minuteur = setTimeout(() => { t.hidden = true; }, erreur ? 6000 : 2500);
  }

  async function charger() {
    const res = await Promise.all(TABLES.map(t => db.lister(t)));
    TABLES.forEach((t, i) => { D[t] = res[i]; });
    // Relevé électrique (tableaux, circuits) : absent en mode démo.
    D.tableaux = db.lireMaquette ? await db.lireMaquette('tableaux').catch(() => null) : null;
    // Murs, pièces et points électriques de la maquette, pour dessiner le plan électrique.
    D.rdc = db.lireMaquette ? await db.lireMaquette('rdc').catch(() => null) : null;
    D.elec = db.lireMaquette ? await db.lireMaquette('electricite').catch(() => null) : null;
  }

  async function rafraichir() {
    try {
      await charger();
    } catch (e) {
      message(e.message, true);
    }
    afficher();
  }

  // ---------- Calculs ----------

  function bilanPoste(p) {
    const devis = D.devis.filter(x => x.poste_id === p.id && x.statut !== 'refuse');
    const factures = D.factures.filter(x => x.poste_id === p.id);
    const b = {
      devis: somme(devis.map(montantDevis)),
      initial: somme(devis.map(x => x.montant_initial)),
      valide: somme(devis.filter(x => x.statut === 'valide').map(montantDevis)),
      toutValide: devis.length > 0 && devis.every(x => x.statut === 'valide'),
      manque: devis.some(x => montantDevis(x) == null),
      facture: somme(factures.map(x => x.montant_ttc)),
      paye: somme(factures.map(x => x.montant_regle ?? (x.statut === 'paye' ? x.montant_ttc : 0))),
    };
    b.derive = arrondi(b.devis - b.initial);
    b.reste = Math.max(b.devis, b.facture) - b.paye;
    // Un poste sans devis (dossier DP, par exemple) n'est pas un dépassement.
    b.alerte = devis.length && b.facture > b.devis + 0.005 ? 'mal' : b.derive > 0.005 ? 'att' : '';
    return b;
  }

  function alertes(lignes) {
    const a = [];
    for (const d of D.devis) {
      if (d.statut !== 'estimatif' || !d.date_validite) continue;
      const jours = Math.round((jour(d.date_validite) - jour(aujourdhui())) / 86400000);
      if (jours > 21) continue;
      const p = trouve('postes', d.poste_id);
      const quoi = `Devis ${d.numero || ''} (${p ? p.nom : d.entreprise})`;
      a.push([jours <= 7 ? 'mal' : 'att', jours < 0 ? `${quoi} expiré le ${date(d.date_validite)}` : `${quoi} valable jusqu'au ${date(d.date_validite)}`, p ? `#poste/${p.id}` : '#devis']);
    }
    for (const { p, b } of lignes) {
      if (b.alerte === 'mal') a.push(['mal', `${p.nom} : facturé ${euros(b.facture)}, au-dessus du devis (${euros(b.devis)})`, `#poste/${p.id}`]);
      else if (b.alerte === 'att') a.push(['att', `${p.nom} : devis en hausse de ${ecart(b.derive)}`, `#poste/${p.id}`]);
      if (b.manque) a.push(['att', `${p.nom} : montant du devis à relever`, `#poste/${p.id}`]);
    }
    const cuisine = D.postes.find(p => p.code === 'cuisine');
    if (cuisine && !D.devis.some(d => d.poste_id === cuisine.id && d.statut === 'valide')) {
      // La livraison = le début prévu de l'intervention Ixina au planning.
      const livraison = D.taches.filter(t => t.poste_id === cuisine.id && estArtisan(t) && t.debut).map(t => t.debut).sort()[0];
      if (livraison) {
        const limite = jour(livraison);
        limite.setMonth(limite.getMonth() - 3);
        const jours = Math.round((limite - jour(aujourdhui())) / 86400000);
        a.push([jours <= 30 ? 'mal' : 'att', `Cuisine : confirmer la commande avant le ${date(iso(limite))}`, `#poste/${cuisine.id}`]);
      } else {
        a.push(['att', 'Cuisine : renseigner la date de livraison au planning pour connaître la limite de commande', `#poste/${cuisine.id}`]);
      }
    }
    const aPayer = D.factures.filter(f => f.statut === 'a_payer');
    if (aPayer.length) {
      const reste = somme(aPayer.map(f => (num(f.montant_ttc) || 0) - (num(f.montant_regle) || 0)));
      a.push(['info', `${aPayer.length} facture${aPayer.length > 1 ? 's' : ''} à payer : ${euros(reste)}`, '#factures']);
    }
    const desordre = D.taches.filter(t => t.statut !== 'fait' && conflit(t));
    if (desordre.length) a.push(['mal', `${desordre.length} tâche${desordre.length > 1 ? 's commencent' : ' commence'} avant la fin de celle qui doit passer avant`, '#planning']);
    const retard = D.taches.filter(t => t.statut !== 'fait' && !t.fin_reelle && t.fin && t.fin < aujourdhui());
    if (retard.length) a.push(['mal', `${retard.length} tâche${retard.length > 1 ? 's' : ''} en retard`, '#planning']);
    // Décennales qui ne couvrent pas le début prévu des travaux.
    const nonCouvertes = fichesAssurance().filter(f => f.etat.ton === 'mal');
    if (nonCouvertes.length) a.push(['mal', `Décennale à redemander : ${nonCouvertes.map(f => f.e).join(', ')}`, '#assurances']);
    return a;
  }

  // ---------- Vues ----------

  function vueBilan() {
    const qui = auteur();
    // 12/12/2026 Yoann : titre du Bilan avec le rond « Y&S » à droite (téléphone ; au PC il est dans le menu latéral).
    const titre = `<div class="titre-bilan"><h1>Tableau de bord</h1><button class="interrupteur-suite" type="button" data-suite-interrupteur aria-label="Passer en Édition Entreprise" title="Édition Entreprise"></button></div>`;
    const compte = `<p class="compte-mobile"><small>${qui ? `${esc(qui)} (${appareil()})` : esc(vueBilan.compte)}</small> · <button class="lien" data-action="deconnexion">Se déconnecter</button></p>`; // 12/12/2026 : plus de « Version » ici, elle est dans « À propos » (charte)
    if (!D.postes.length) {
      // seed.js reste hors du dépôt public : sans lui, on part d'un chantier vide.
      const charger = window.DONNEES_INITIALES
        ? `<p>Les postes, les devis et les tâches du cadrage peuvent être chargés en une fois, puis complétés au fil du chantier.</p>
          <button class="btn principal" data-action="precharger">Charger les données du chantier</button>`
        : '<p>Ajoute un premier poste depuis l\'écran Postes.</p>';
      return `${titre}
        <div class="vide"><p>Aucun poste pour l'instant.</p>${charger}</div>${db.demo ? '' : compte}`;
    }
    const lignes = D.postes.map(p => ({ p, b: bilanPoste(p) }));
    const t = {};
    for (const k of ['devis', 'valide', 'facture', 'paye', 'reste']) t[k] = somme(lignes.map(l => l.b[k]));
    const a = alertes(lignes);
    // Chaque carte ouvre son détail : c'est là que vivent devis et factures.
    const chiffre = (classe, lien, lib, v, detail) => `<a class="chiffre ${classe}" href="${lien}"><span>${lib}</span><strong>${euros(v)}</strong>${detail ? `<small>${detail}</small>` : ''}<i class="chiffre-voir" aria-hidden="true">›</i></a>`;
    const termines = D.postes.filter(p => p.statut === 'termine').length;

    return `${titre}
      <section class="chiffres">
        ${chiffre('devis', '#devis', 'Devis retenus', t.devis, `dont ${euros(t.valide)} validés`)}
        ${chiffre('facture', '#factures/toutes', 'Facturé', t.facture)}
        ${chiffre('paye', '#factures/paye', 'Payé', t.paye, `${pct(t.paye, t.devis)} des devis`)}
        ${chiffre('reste', '#reste', 'Reste à payer', t.reste)}
      </section>
      ${jaugeBudget(t)}
      ${lienFinancement()}
      ${lienAssurances()}
      ${lienElectricite()}
      ${blocSurfaces()}
      <section aria-label="Avancement des travaux">
        ${metre('Travaux', termines / D.postes.length, `${termines} poste${termines > 1 ? 's' : ''} terminé${termines > 1 ? 's' : ''} sur ${D.postes.length}`)}
      </section>
      ${a.length ? `<section><h2>À surveiller</h2><ul class="alertes">${a.map(([ton, txt, lien]) => `<li class="${ton}"><a href="${lien}">${esc(txt)}</a></li>`).join('')}</ul></section>` : ''}
      <section>
        <h2>Par poste</h2>
        <table class="bilan">
          <thead><tr><th>Poste</th><th>Devis</th><th>Facturé</th><th>Payé</th><th>Reste</th></tr></thead>
          <tbody>${lignes.map(({ p, b }) => `<tr class="${b.alerte}">
            <td><a href="#poste/${p.id}">${esc(p.nom)}</a><small>${esc(p.entreprise)}</small></td>
            <td data-label="Devis">${b.manque && !b.devis ? '<small>à relever</small>' : euros(b.devis)}${b.devis && !b.toutValide ? '<small>estimatif</small>' : ''}${b.derive ? `<small class="ecart">${ecart(b.derive)}</small>` : ''}</td>
            <td data-label="Facturé">${euros(b.facture)}</td>
            <td data-label="Payé">${euros(b.paye)}${b.paye ? `<small>${pct(b.paye, b.devis)}</small>` : ''}</td>
            <td data-label="Reste">${euros(b.reste)}</td>
          </tr>`).join('')}</tbody>
          <tfoot><tr><td>Total</td><td data-label="Devis">${euros(t.devis)}</td><td data-label="Facturé">${euros(t.facture)}</td><td data-label="Payé">${euros(t.paye)}</td><td data-label="Reste">${euros(t.reste)}</td></tr></tfoot>
        </table>
      </section>${db.demo ? '' : compte}`;
  }

  // Accès au comparatif des prêts, avec la meilleure offre en lice.
  function lienFinancement() {
    const enLice = pretsEnLice();
    const detail = !D.prets.length ? 'Comparer les offres de prêt'
      : enLice.length ? `${enLice.length} offre${enLice.length > 1 ? 's' : ''} · la moins chère : ${esc(nomPret(enLice[0].p))}` : 'Aucune offre en lice';
    return `<ul class="liste"><li><a class="ligne" href="#financement">
      <span class="corps"><strong>Financement</strong><small>${detail}</small></span>
      ${enLice.length ? `<span class="montant">${euros(enLice[0].c.cout)}</span>` : ''}</a></li></ul>`;
  }

  // ---------- Assurances décennales des artisans ----------

  // Une fiche par entreprise (hors « Nous »), les cas à régler d'abord.
  function fichesAssurance() {
    const entreprises = [...new Set(D.postes.map(p => p.entreprise).filter(e => e && e !== NOUS))];
    const rang = { mal: 0, att: 1, ok: 2 };
    return entreprises.map(e => ({ e, postes: D.postes.filter(p => p.entreprise === e), ...assuranceEntreprise(e) }))
      .sort((a, b) => rang[a.etat.ton] - rang[b.etat.ton]);
  }

  function lienAssurances() {
    const f = fichesAssurance();
    if (!f.length) return '';
    const ok = f.filter(x => x.etat.ton === 'ok').length;
    return `<ul class="liste"><li><a class="ligne" href="#assurances">
      <span class="corps"><strong>Assurances décennales</strong><small>${ok} artisan${ok > 1 ? 's' : ''} couvert${ok > 1 ? 's' : ''} sur ${f.length}</small></span>
      ${ok < f.length ? pastille(`${f.length - ok} à régler`, f.some(x => x.etat.ton === 'mal') ? 'mal' : 'att') : pastille('À jour', 'ok')}</a></li></ul>`;
  }

  // Ce qu'il faut demander, phrase prête à dire à l'artisan.
  function aDemander(f) {
    if (!f.a) return /cuisine|ixina/i.test(f.e + f.postes.map(p => p.nom).join(' '))
      ? `${f.e} : demander l'attestation de responsabilité civile professionnelle (et la décennale s'ils en ont une) ; une cuisine posée n'est en général pas couverte par la décennale.`
      : `${f.e} : demander l'attestation décennale.`;
    if (f.etat.ton === 'mal' && f.debut) return `${f.e} : demander l'attestation décennale ${f.debut.slice(0, 4)}, leur début est prévu le ${date(f.debut)} et l'actuelle s'arrête au ${date(f.a.valide_au)}.`;
    return `${f.e} : ${f.etat.texte.toLowerCase()}.`;
  }

  function vueAssurances() {
    const fiches = fichesAssurance();
    const aFaire = fiches.filter(f => f.etat.ton !== 'ok');
    const sansDate = fiches.filter(f => f.a && !f.debut);
    const ligne = f => {
      // notes : « Assureur. Activités couvertes. »
      const [assureur, ...reste] = String(f.a?.notes || '').replace(/\.$/, '').split('. ');
      const periode = f.a?.valide_au ? `chantiers ouverts ${f.a.valide_du ? `du ${date(f.a.valide_du)} ` : ''}au ${date(f.a.valide_au)}` : '';
      const corps = `<span class="corps"><strong>${esc(f.e)}</strong>
        <small>${esc(f.postes.map(p => p.nom).join(' · '))}</small>
        ${f.a ? `<small>${esc([assureur, periode].filter(Boolean).join(' · '))}</small>` : ''}
        ${reste.length ? `<small>${esc(reste.join('. '))}</small>` : ''}</span>${pastille(f.etat.texte, f.etat.ton)}`;
      return f.a ? `<li><button class="ligne" data-action="ouvrir-document" data-id="${f.a.id}">${corps}</button></li>`
        : `<li><a class="ligne" href="#poste/${f.postes[0].id}">${corps}</a></li>`;
    };
    return `<p class="retour"><a href="#bilan">← Bilan</a></p>
      <header class="entete"><h1>Assurances décennales</h1><button class="btn" data-action="nouveau-document">Ajouter une attestation</button></header>
      <section class="bloc"><h2>L'essentiel</h2><ul class="topo">
        <li>La décennale répare pendant <strong>10 ans après la réception</strong> les dommages graves : solidité de la maison, ou partie devenue inutilisable (fuites d'étanchéité, fissures structurelles…).</li>
        <li>Elle couvre les travaux dont le chantier <strong>démarre pendant la période</strong> écrite sur l'attestation. Sans déclaration d'ouverture de chantier (votre projet est en déclaration préalable), c'est la date où chaque artisan commence.</li>
        <li>L'attestation doit nommer l'<strong>activité</strong> faite chez vous (maçonnerie, couverture…). Un artisan qui sort de ses activités déclarées n'est pas couvert pour ce travail.</li>
        <li>Les attestations se renouvellent chaque 1<sup>er</sup> janvier : pour un démarrage en 2027, il faut celle de 2027.</li>
        <li>Gardez-les <strong>10 ans après la réception</strong> : elles servent en cas de sinistre et doivent être jointes à l'acte si vous vendez avant.</li>
      </ul></section>
      ${aFaire.length ? `<section class="bloc"><h2>À faire</h2><ul class="topo">${aFaire.map(f => `<li>${esc(aDemander(f))}</li>`).join('')}</ul></section>` : ''}
      <section class="bloc"><h2>Par artisan</h2><ul class="liste">${fiches.map(ligne).join('')}</ul>
        ${sansDate.length ? `<p class="discret">Sans date au planning (${esc(sansDate.map(f => f.e).join(', '))}) : la vérification se fera dès que leur début sera planifié. S'ils commencent après la fin de leur attestation, il faudra la nouvelle.</p>` : ''}
      </section>`;
  }

  // ---------- Électricité : relevé des tableaux et plans pour l'électricien ----------
  // Données : ligne « tableaux » de la table maquette (jamais dans le dépôt public).

  function lienElectricite() {
    const E = D.tableaux;
    if (!E) return '';
    const etapes = E.etapes || [];
    const faites = etapes.filter(e => e.fait).length;
    return `<ul class="liste"><li><a class="ligne" href="#electricite">
      <span class="corps"><strong>Plan électrique</strong><small>${faites} étape${faites > 1 ? 's' : ''} faite${faites > 1 ? 's' : ''} sur ${etapes.length}</small></span>
      ${pastille(faites === etapes.length ? 'Prêt' : 'En cours', faites === etapes.length ? 'ok' : 'att')}</a></li></ul>`;
  }

  // ---------- Surfaces des pièces ----------
  // Chiffres du plan de l'architecte (le plan fait foi), lus dans la maquette privée (rdc.surfaces).
  // Habitable = hauteur sous plafond d'au moins 1,80 m (comme la loi Carrez) ; garage à part.
  // Bloc repliable, l'état ouvert/fermé est retenu sur l'appareil.
  function blocSurfaces() {
    const S = D.rdc?.surfaces;
    if (!S?.niveaux?.length) return '';
    let ouvert = false;
    try { ouvert = localStorage.getItem('surfaces-ouvert') === '1'; } catch {}
    const r = v => Math.round(v * 100) / 100;
    const m2 = v => `<span class="m2">${r(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</span>`;
    const tot = { sol: 0, hab: 0, bas: 0, annexe: 0, nouveau: 0 };
    const niveaux = S.niveaux.map(n => {
      const t = { sol: 0, hab: 0, bas: 0 };
      const lignes = n.pieces.map(([nom, sol, hab, note]) => {
        const annexe = note === 'annexe', bas = annexe ? 0 : r(sol - hab);
        if (annexe) tot.annexe += sol; else { t.sol += sol; t.hab += hab; t.bas += bas; }
        if (note === 'nouveau') tot.nouveau += hab;
        return `<tr${annexe ? ' class="annexe"' : ''}><td>${esc(nom)}${note === 'nouveau' ? '<small>extension</small>' : annexe ? '<small>hors habitable</small>' : ''}</td>
          <td data-label="Au sol">${m2(sol)}</td><td data-label="≥ 1,80 m">${annexe ? '–' : m2(hab)}</td><td data-label="< 1,80 m">${bas ? m2(bas) : '–'}</td></tr>`;
      }).join('');
      tot.sol += t.sol; tot.hab += t.hab; tot.bas += t.bas;
      return `<h3>${esc(n.nom)}</h3><table class="bilan surfaces">
        <thead><tr><th>Pièce</th><th>Au sol</th><th>≥ 1,80 m</th><th>&lt; 1,80 m</th></tr></thead>
        <tbody>${lignes}</tbody>
        <tfoot><tr><td>Total</td><td data-label="Au sol">${m2(t.sol)}</td><td data-label="≥ 1,80 m">${m2(t.hab)}</td><td data-label="< 1,80 m">${t.bas ? m2(t.bas) : '–'}</td></tr></tfoot></table>`;
    }).join('');
    return `<details class="bloc surfaces-bloc" data-memo="surfaces-ouvert"${ouvert ? ' open' : ''}>
      <summary><span class="corps"><strong>Surfaces</strong><small>${m2(tot.hab)} habitables (≥ 1,80 m) · ${m2(tot.bas)} sous 1,80 m</small></span></summary>
      <ul class="recap-surfaces">
        <li><span>Habitable, hauteur ≥ 1,80 m (type Carrez)</span>${m2(tot.hab)}</li>
        <li><span>Sous 1,80 m (combles, hors Carrez)</span>${m2(tot.bas)}</li>
        <li><span>Total au sol, hors garage</span>${m2(tot.sol)}</li>
        ${tot.annexe ? `<li><span>Garage</span>${m2(tot.annexe)}</li>` : ''}
        ${tot.nouveau ? `<li><span>Gagné par l'extension (avant : ${m2(tot.hab - tot.nouveau)})</span><span class="m2">+ ${m2(tot.nouveau)}</span></li>` : ''}
      </ul>
      ${niveaux}
      <p class="discret">Source : ${esc(S.source || 'plans de l\'architecte')}.</p>
    </details>`;
  }

  // Plan électrique du rez-de-chaussée, dessiné depuis la maquette (murs, pièces, points posés
  // avec le bouton ⚡). Plan au propre, après travaux : murs gardés en plein, murs démolis en
  // pointillé. Couleur des points : existant noir, à déplacer vert, à ajouter bleu, à supprimer rouge.
  const TEINTES_ELEC = { existant: '#111', deplacer: '#2e8b57', nouveau: '#2f6fd0', retirer: '#c8372d' };
  const NOMS_ELEC = { prise: 'Prise', prise2: 'Prise double', inter: 'Interrupteur', vav: 'Va-et-vient', rj45: 'Prise RJ45 / TV', lum: 'Point lumineux', applique: 'Applique', hp: 'Prise haut-parleur', hp4: 'Plastron 4 HP (8 bornes)' };
  function symboleElec(type, c) {
    const t = `stroke="${c}" stroke-width="2.2" fill="none"`;
    switch (type) {
      case 'prise': return `<path d="M0 -16 V0 M-10 0 A10 10 0 0 0 10 0 Z" ${t}/>`;
      case 'prise2': return `<path d="M0 -16 V0 M-10 0 A10 10 0 0 0 10 0 Z M-10 7 H10" ${t}/>`;
      case 'inter': return `<circle cx="0" cy="8" r="6" ${t}/><path d="M4 12 L12 22" ${t}/>`;
      case 'vav': return `<circle cx="0" cy="8" r="6" ${t}/><path d="M4 12 L12 22 M-4 12 L-12 22" ${t}/>`;
      case 'rj45': return `<rect x="-9" y="0" width="18" height="13" ${t}/><text x="0" y="10" font-size="9" text-anchor="middle" fill="${c}" font-family="sans-serif">TV</text>`;
      case 'hp': return `<rect x="-9" y="0" width="18" height="13" ${t}/><text x="0" y="10" font-size="8" text-anchor="middle" fill="${c}" font-family="sans-serif">HP</text>`;
      case 'hp4': return `<rect x="-15" y="0" width="30" height="13" ${t}/><text x="0" y="10" font-size="8" text-anchor="middle" fill="${c}" font-family="sans-serif">HP×4</text>`;
      case 'applique': return `<path d="M0 -16 V0" ${t}/><circle cx="0" cy="9" r="9" ${t}/><path d="M-6 3 L6 15 M6 3 L-6 15" ${t}/>`;
      default: return `<circle r="13" ${t}/><path d="M-9 -9 L9 9 M9 -9 L-9 9" ${t}/>`; // point lumineux
    }
  }
  function planElectrique() {
    const R = D.rdc;
    if (!R?.murs) return '';
    const points = (D.elec?.points || []).filter(p => !p.niv);
    const xs = R.murs.flatMap(m => [m.a[0], m.b[0]]), ys = R.murs.flatMap(m => [m.a[1], m.b[1]]);
    const marge = 60, [x0, x1, y0, y1] = [Math.min(...xs) - marge, Math.max(...xs) + marge, Math.min(...ys) - marge, Math.max(...ys) + marge];
    const P = (x, y) => `${x.toFixed(1)},${(-y).toFixed(1)}`;
    let murs = '', baies = '';
    for (const m of R.murs) {
      if (m.niveau) continue;
      const [ax, ay] = m.a, L = Math.hypot(m.b[0] - ax, m.b[1] - ay), ux = (m.b[0] - ax) / L, uy = (m.b[1] - ay) / L, nx = -uy, ny = ux, e = (m.ep || 10) / 2;
      const quad = (s, f) => `<polygon points="${[[s, e], [f, e], [f, -e], [s, -e]].map(([t, d]) => P(ax + ux * t + nx * d, ay + uy * t + ny * d)).join(' ')}"/>`;
      const ouv = (m.ouvertures || []).slice().sort((a, b) => a.pos - b.pos);
      let s = 0, plein = '';
      for (const o of ouv) {
        plein += quad(s, o.pos);
        if (o.type === 'fenetre' || o.type === 'baie') {
          const [bx, by, cx, cy] = [ax + ux * o.pos, ay + uy * o.pos, ax + ux * (o.pos + o.largeur), ay + uy * (o.pos + o.largeur)];
          baies += `<line x1="${bx.toFixed(1)}" y1="${(-by).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(-cy).toFixed(1)}" stroke="#7aa7c7" stroke-width="4"/>`;
        }
        s = o.pos + o.largeur;
      }
      plein += quad(s, L);
      murs += m.phase === 'avant' ? `<g fill="none" stroke="#999" stroke-width="2" stroke-dasharray="6 5">${plein}</g>` : `<g fill="#3a3a3a">${plein}</g>`;
    }
    const noms = (R.pieces || []).filter(q => q.phase !== 'avant' && !q.niveau && q.poly?.length).map(q => {
      const cx = q.poly.reduce((t, p) => t + p[0], 0) / q.poly.length, cy = q.poly.reduce((t, p) => t + p[1], 0) / q.poly.length;
      return `<text x="${cx.toFixed(0)}" y="${(-cy).toFixed(0)}" font-size="26" text-anchor="middle" fill="#888" font-family="sans-serif">${esc(q.nom)}</text>`;
    }).join('');
    // Points avec consigne (plan technique cuisine…) : numérotés sur le plan, détaillés dessous.
    // (les notes des points existants, souvenirs de relevé photo, ne sont pas des consignes)
    const notes = points.filter(p => p.note && p.etat !== 'existant');
    const num = p => {
      const i = notes.indexOf(p);
      if (i < 0) return '';
      const vx = Math.sin(p.a), vy = Math.cos(p.a);
      return `<g transform="translate(${P(p.x + vx * 70, p.y - vy * 70)})"><circle r="15" fill="#fff" stroke="#2f6fd0" stroke-width="2.5"/><text y="6" font-size="17" font-weight="700" text-anchor="middle" fill="#2f6fd0" font-family="sans-serif">${i + 1}</text></g>`;
    };
    const sym = points.map(p => num(p) + (() => {
      const c = TEINTES_ELEC[p.etat] || TEINTES_ELEC.existant;
      // Symboles agrandis (× 1,8) pour rester lisibles sur un plan imprimé en A4.
      if (p.type === 'lum') return `<g transform="translate(${P(p.x, p.y)}) scale(1.8)">${symboleElec('lum', c)}</g>`;
      const vx = Math.sin(p.a), vy = Math.cos(p.a); // vers la pièce, en coordonnées SVG (y vers le bas)
      const ang = Math.atan2(-vx, vy) * 180 / Math.PI;
      return `<g transform="translate(${P(p.x + vx * 28, p.y - vy * 28)}) rotate(${ang.toFixed(1)}) scale(1.8)">${symboleElec(p.type, c)}</g>`;
    })()).join('');
    // Câblage automatique des haut-parleurs (23/11) : chaque prise HP reliée au plastron 4 HP le
    // plus proche (bornier du home cinéma), en pointillé orange, comme dans la maquette.
    const borniers = points.filter(p => p.type === 'hp4');
    const cables = borniers.length ? points.filter(p => p.type === 'hp').map(hp => {
      const b = borniers.slice().sort((a, c) => Math.hypot(a.x - hp.x, a.y - hp.y) - Math.hypot(c.x - hp.x, c.y - hp.y))[0];
      return `<line x1="${hp.x}" y1="${-hp.y}" x2="${b.x}" y2="${-b.y}" stroke="#ff8a1f" stroke-width="4" stroke-dasharray="14 9"/>`;
    }).join('') : '';
    const consignes = notes.length ? `<h3>Consignes</h3><ol class="consignes-elec">${notes.map(p => `<li><strong>${esc(p.note)}</strong> <small>${esc(NOMS_ELEC[p.type] || 'Point')} · ${p.z ? `${p.z} cm du sol` : 'au sol'}${p.etat === 'nouveau' ? ' · à ajouter' : ''}</small></li>`).join('')}</ol>` : '';
    const compte = {};
    for (const p of points) compte[p.etat] = (compte[p.etat] || 0) + 1;
    const legende = `<div class="legende-plan">
      ${Object.entries({ existant: 'Existant', deplacer: 'À déplacer', nouveau: 'À ajouter', retirer: 'À supprimer' }).map(([k, v]) => `<span><i style="background:${TEINTES_ELEC[k]}"></i>${v}${compte[k] ? ` (${compte[k]})` : ''}</span>`).join('')}
      </div><div class="legende-plan">${Object.entries(NOMS_ELEC).map(([k, v]) => `<span><svg viewBox="-16 -18 32 44" width="22" height="30">${symboleElec(k, '#333')}</svg>${v}</span>`).join('')}</div>`;
    return `<section class="bloc plan-impression"><h2>Plan du rez-de-chaussée</h2>
      <p class="discret pas-imprimer">Dessiné depuis la maquette : les points se posent avec le bouton ⚡ de la maquette, puis se marquent « à déplacer », « à ajouter » ou « à supprimer ». ${points.length ? `${points.length} point${points.length > 1 ? 's' : ''} posé${points.length > 1 ? 's' : ''}.` : 'Aucun point posé pour l\'instant.'}</p>
      <div class="plan-elec"><svg viewBox="${x0} ${-y1} ${x1 - x0} ${y1 - y0}" role="img" aria-label="Plan électrique du rez-de-chaussée">
        <rect x="${x0}" y="${-y1}" width="${x1 - x0}" height="${y1 - y0}" fill="#fff"/>${murs}${baies}${noms}${cables}${sym}</svg></div>
      ${cables ? '<p class="discret">Pointillés orange : câbles haut-parleurs, tirés automatiquement vers le plastron 4 HP (trajet indicatif, à faire passer par les plinthes ou les gaines).</p>' : ''}
      ${legende}
      ${consignes}
      <p class="pas-imprimer"><button class="btn" data-action="imprimer-plan">Imprimer ou enregistrer en PDF</button></p></section>`;
  }

  function vueElectricite() {
    const E = D.tableaux;
    if (!E) return `<p class="retour"><a href="#bilan">← Bilan</a></p><header class="entete"><h1>Plan électrique</h1></header><p class="discret">Pas encore de relevé.</p>`;
    const couleurs = [['#1d1d1f', 'Noir', 'existant, qui reste'], ['#2e8b57', 'Vert', 'à déplacer'], ['#2f6fd0', 'Bleu', 'à ajouter'], ['#c8372d', 'Rouge', 'à supprimer']];
    const module = m => `<li><div class="ligne"><span class="corps"><strong>${esc(m.n ? `${m.n}. ` : '')}${esc(m.etiquette)}${m.doute ? ' (?)' : ''}</strong>
      ${m.alimente ? `<small>${esc(m.alimente)}</small>` : '<small>Ce qu\'il alimente : à relever</small>'}</span>
      ${m.calibre ? `<span class="montant">${esc(m.calibre)}</span>` : ''}</div></li>`;
    return `<p class="retour"><a href="#bilan">← Bilan</a></p>
      <header class="entete"><h1>Plan électrique</h1></header>
      <section class="bloc"><h2>Où on en est</h2><ul class="topo">${(E.etapes || []).map(e => `<li>${e.fait ? '✅' : '⬜'} ${esc(e.texte)}</li>`).join('')}</ul>
        ${E.maj ? `<p class="discret">Mis à jour le ${date(E.maj)}.</p>` : ''}</section>
      ${planElectrique()}
      <section class="bloc"><h2>Code couleur du plan</h2><ul class="topo">${couleurs.map(([c, n, t]) => `<li><span style="display:inline-block;width:.9em;height:.9em;border-radius:50%;background:${c};border:1px solid #fff8;vertical-align:-.1em"></span> <strong>${n}</strong> : ${t}</li>`).join('')}</ul></section>
      ${(E.sections || []).map(s => `<section class="bloc"><h2>${esc(s.titre)}</h2>${s.source ? `<p class="discret">${esc(s.source)}</p>` : ''}<ul class="topo">${s.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>`).join('')}
      ${(E.aFaire || []).length ? `<section class="bloc"><h2>À faire</h2><ul class="topo">${E.aFaire.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
      ${(E.tableaux || []).map(t => `<section class="bloc"><h2>${esc(t.nom)}</h2>${t.lieu ? `<p class="discret">${esc(t.lieu)}</p>` : ''}
        ${t.rangees.map(r => `<h3>${esc(r.titre)}</h3><ul class="liste">${r.modules.map(module).join('')}</ul>`).join('')}</section>`).join('')}
      ${E.arrivee ? `<section class="bloc"><h2>Arrivée</h2><p>${esc(E.arrivee)}</p></section>` : ''}`;
  }

  // Graduation « ronde » de l'axe : 1, 2, 2,5 ou 5 fois une puissance de 10.
  function graduation(max) {
    const brut = max / 4;
    const puissance = 10 ** Math.floor(Math.log10(brut));
    const pas = [1, 2, 2.5, 5, 10].find(m => m * puissance >= brut) * puissance;
    return { pas, haut: Math.ceil(max / pas) * pas };
  }
  const kEuros = v => `${(v / 1000).toLocaleString('fr-FR')} k€`;

  // Jauge budget : les devis (hachurés comme un plan), le facturé par-dessus,
  // le payé dedans, et le budget en piquet de balisage.
  function jaugeBudget(t) {
    const budget = num((trouve('reglages', 'budget') || {}).valeur);
    const { pas, haut } = graduation(Math.max(budget || 0, t.devis, t.facture, 1) * 1.04);
    const x = v => ((v / haut) * 100).toFixed(2);
    const marge = budget != null ? budget - t.devis : null;
    let titre;
    if (budget == null) titre = `<strong>${euros(t.devis)}</strong> de devis retenus. Fixe un budget pour voir la marge.`;
    else if (marge >= 0) titre = `Marge : <strong class="bon">${euros(marge)}</strong> sous le budget de ${euros(budget)}`;
    else titre = `Dépassement : <strong class="mauvais">${euros(-marge)}</strong> au-dessus du budget de ${euros(budget)}`;

    const graduations = [];
    for (let v = 0; v <= haut + 0.5; v += pas) {
      if (budget != null && Math.abs(v - budget) < haut * 0.15) continue;
      graduations.push(`<span style="left:${x(v)}%">${v ? kEuros(v) : '0'}</span>`);
    }
    const ancre = v => (v / haut > 0.85 ? 'droite' : v / haut < 0.12 ? 'gauche' : '');
    const resume = `Devis ${euros(t.devis)}, facturé ${euros(t.facture)}, payé ${euros(t.paye)}${budget != null ? `, budget ${euros(budget)}` : ''}.`;

    return `<section class="budget">
      <header class="entete"><h2>Budget</h2><button class="btn petit" data-action="budget">${budget == null ? 'Fixer le budget' : 'Modifier le budget'}</button></header>
      <div class="budget-carte">
        <p class="budget-titre">${titre}</p>
        <div class="jauge" role="img" aria-label="${esc(resume)}">
          <div class="jauge-piste">
            <div class="j-devis" style="width:${x(t.devis)}%" data-info="Devis retenus : ${euros(t.devis)}"></div>
            <div class="j-facture" style="width:${x(t.facture)}%" data-info="Facturé : ${euros(t.facture)}"></div>
            <div class="j-paye" style="width:${x(t.paye)}%" data-info="Payé : ${euros(t.paye)}"></div>
            ${budget != null ? `<div class="j-budget" style="left:${x(budget)}%" data-info="Budget : ${euros(budget)}"></div>` : ''}
            <div class="j-ici ${ancre(t.facture)}" style="left:${x(t.facture)}%"><svg aria-hidden="true"><use href="#i-maison"/></svg><span>On en est là</span></div>
          </div>
          <div class="jauge-axe">${graduations.join('')}${budget != null ? `<span class="axe-budget ${ancre(budget)}" style="left:${x(budget)}%">Budget ${kEuros(budget)}</span>` : ''}</div>
        </div>
        <ul class="legende">
          <li><i class="l-devis"></i>Devis <strong>${budget ? pct(t.devis, budget) + ' du budget' : euros(t.devis)}</strong></li>
          <li><i class="l-facture"></i>Facturé <strong>${pct(t.facture, t.devis)} des devis</strong></li>
          <li><i class="l-paye"></i>Payé <strong>${pct(t.paye, t.facture)} du facturé</strong></li>
        </ul>
      </div>
    </section>`;
  }

  function formBudget() {
    const r = trouve('reglages', 'budget');
    ouvrirFormulaire({
      titre: 'Budget du chantier',
      valeurs: { valeur: r ? r.valeur : null },
      champs: [{ nom: 'valeur', libelle: 'Enveloppe totale TTC (extension, cuisine, frais)', type: 'euros' }],
      enregistrer: x => (r ? db.modifier('reglages', 'budget', { valeur: x.valeur }) : db.ajouter('reglages', { id: 'budget', valeur: x.valeur })),
    });
  }

  // Avancement dessiné comme un mètre ruban qui se déroule depuis son boîtier.
  function metre(libelle, part, detail) {
    const p = Math.max(0, Math.min(1, part || 0)) * 100;
    return `<div class="metre">
      <div class="metre-tete"><span>${libelle}</span><small>${detail}</small></div>
      <div class="metre-piste" role="progressbar" aria-label="${libelle}" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100">
        <span class="metre-boitier"></span>
        <div class="metre-rail"><div class="metre-ruban" style="width:${p.toFixed(1)}%"></div></div>
      </div>
    </div>`;
  }

  // Les dates d'un poste viennent de ses tâches au planning (prévu ou réalisé).
  function periodeTaches(taches, debut, fin) {
    const d = taches.map(t => t[debut] || t[fin]).filter(Boolean).sort();
    const f = taches.map(t => t[fin] || t[debut]).filter(Boolean).sort();
    return d.length ? periode(d[0], f[f.length - 1]) : '';
  }

  // Date de fin d'un poste : la dernière réalisation, une fois toutes ses tâches réalisées.
  function finPoste(taches) {
    if (!taches.length || taches.some(t => t.statut !== 'fait')) return '';
    return taches.map(t => t.fin_reelle).filter(Boolean).sort().pop() || '';
  }

  function vuePostes() {
    return `<header class="entete"><h1>Postes</h1><button class="btn" data-action="nouveau-poste">Ajouter un poste</button></header>
      <p class="resume">Un poste par lot de travaux : son entreprise, ses devis, ses factures et ses relances. Les dates se gèrent dans le Planning.</p>
      ${D.postes.length ? '' : '<p class="vide">Aucun poste pour l\'instant.</p>'}
      <ol class="liste">${D.postes.map(p => {
        const taches = D.taches.filter(t => t.poste_id === p.id);
        const fin = finPoste(taches);
        const dates = fin ? `terminé le ${date(fin)}` : periodeTaches(taches, 'debut', 'fin') && `${periodeTaches(taches, 'debut', 'fin')} (prévu)`;
        return `<li><a class="ligne" href="#poste/${p.id}">
          <span class="rang">${esc(p.ordre)}</span>
          <span class="corps"><strong>${esc(p.nom)}</strong><small>${esc(p.entreprise)}${dates ? ` · ${dates}` : ''}</small></span>
          ${pastille(STATUTS_POSTE[p.statut], TON_POSTE[p.statut])}
        </a></li>`;
      }).join('')}</ol>`;
  }

  function vuePoste(id) {
    const p = trouve('postes', id);
    if (!p) return '<p class="vide">Ce poste n\'existe plus. <a href="#postes">Retour aux postes</a></p>';
    const b = bilanPoste(p);
    const devis = D.devis.filter(x => x.poste_id === id);
    const factures = D.factures.filter(x => x.poste_id === id);
    const relances = D.relances.filter(x => x.poste_id === id);
    const taches = D.taches.filter(x => x.poste_id === id);
    const documents = D.documents.filter(x => x.poste_id === id);
    const section = (titre, action, contenu, vide) => `<section class="bloc">
      <header class="entete"><h2>${titre}</h2><button class="btn petit" data-action="${action}" data-poste="${id}">Ajouter</button></header>
      ${contenu || `<p class="discret">${vide}</p>`}</section>`;
    const infos = [
      ['Contact', esc(p.contact)],
      ['Téléphone', p.telephone ? `<a href="tel:${esc(p.telephone.replace(/\s/g, ''))}">${esc(p.telephone)}</a>` : ''],
      ['E-mail', p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : ''],
      ['Prévu', periodeTaches(taches, 'debut', 'fin')],
      ['Terminé le', finPoste(taches) && date(finPoste(taches))],
      ['Assurance décennale', ligneAssurance(p)],
    ].filter(([, v]) => v);

    return `<p class="retour"><a href="#postes">← Postes</a></p>
      <header class="entete">
        <div><h1>${esc(p.nom)}</h1><p class="discret">${esc(p.entreprise)}</p></div>
        <div class="actions">${pastille(STATUTS_POSTE[p.statut], TON_POSTE[p.statut])}<button class="btn" data-action="modifier-poste" data-id="${id}">Modifier</button></div>
      </header>
      <dl class="infos">
        ${infos.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
        <div><dt>Devis</dt><dd>${euros(b.devis)}${b.derive ? ` <span class="ecart">${ecart(b.derive)}</span>` : ''}</dd></div>
        <div><dt>Payé</dt><dd>${euros(b.paye)} <small class="discret">(${pct(b.paye, b.devis)})</small></dd></div>
        <div><dt>Reste à payer</dt><dd>${euros(b.reste)}</dd></div>
      </dl>
      ${p.notes ? `<p class="notes">${esc(p.notes)}</p>` : ''}
      ${section('Devis', 'nouveau-devis', devis.length && `<ul class="liste">${devis.map(ligneDevis).join('')}</ul>`, 'Aucun devis.')}
      ${section('Factures', 'nouvelle-facture', factures.length && `<ul class="liste">${factures.map(ligneFacture).join('')}</ul>`, 'Aucune facture.')}
      ${section('Relances', 'nouvelle-relance', relances.length && `<ul class="liste">${relances.map(r => `<li><button class="ligne" data-action="relance" data-id="${r.id}">
          <span class="corps"><strong>${date(r.date_relance)}${r.moyen ? ` · ${esc(MOYENS[r.moyen] || r.moyen)}` : ''}</strong><small>${esc(r.reponse) || 'Pas de réponse notée'}${r.auteur ? ` · par ${esc(r.auteur)}` : ''}</small></span>
        </button></li>`).join('')}</ul>`, 'Aucune relance.')}
      ${section('Documents', 'nouveau-document', documents.length && listeDocuments(documents), 'Aucun document.')}
      ${section('Au planning', 'nouvelle-tache', taches.length && listePlanning(taches, 'prevu', false), 'Aucune tâche liée.')}`;
  }

  // Attestation de l'entreprise du poste : période couverte, état, et lien pour l'ouvrir.
  function ligneAssurance(p) {
    if (!p.entreprise || p.entreprise === NOUS) return '';
    const { a, etat } = assuranceEntreprise(p.entreprise);
    const periode = a && a.valide_au ? `chantiers ouverts ${a.valide_du ? `du ${date(a.valide_du)} ` : ''}au ${date(a.valide_au)}` : '';
    return `${a ? `<button class="lien" data-action="ouvrir-document" data-id="${a.id}">${periode || esc(a.nom)}</button> ` : ''}${pastille(etat.texte, etat.ton)}`;
  }

  function ligneDevis(d) {
    const p = trouve('postes', d.poste_id);
    const m = montantDevis(d);
    const derive = m != null && d.montant_initial != null ? arrondi(m - d.montant_initial) : 0;
    return `<li><button class="ligne" data-action="devis" data-id="${d.id}">
      <span class="corps"><strong>${esc(p ? p.nom : 'Sans poste')}</strong><small>N° ${esc(d.numero || '—')} · ${esc(d.entreprise)}${d.statut === 'estimatif' && d.date_validite ? ` · valable jusqu'au ${date(d.date_validite)}` : ''}</small></span>
      <span class="montant">${m == null ? '<small>à relever</small>' : euros(m)}${derive ? `<small class="ecart">${ecart(derive)}</small>` : ''}</span>
      ${pastille(STATUTS_DEVIS[d.statut], TON_DEVIS[d.statut])}
    </button></li>`;
  }

  function ligneFacture(f) {
    const p = trouve('postes', f.poste_id);
    const partiel = f.statut === 'a_payer' && num(f.montant_regle) ? `<small>${euros(f.montant_regle)} réglés</small>` : '';
    return `<li><button class="ligne" data-action="facture" data-id="${f.id}">
      <span class="corps"><strong>${esc(f.entreprise || '—')} · N° ${esc(f.numero || '—')}</strong><small>${esc(p ? p.nom : 'Sans poste')}${f.date_facture ? ` · ${date(f.date_facture)}` : ''}${f.date_reglement ? ` · réglée le ${date(f.date_reglement)}` : ''}${f.source ? ` · ${SOURCES[f.source]}` : ''}</small></span>
      <span class="montant">${euros(f.montant_ttc)}${partiel}</span>
      ${pastille(STATUTS_FACTURE[f.statut], f.statut === 'paye' ? 'ok' : 'att')}
    </button></li>`;
  }

  const estArtisan = t => ![NOUS, ...AUTEURS].includes(t.responsable || NOUS);
  const debutDe = t => t.debut_reel || t.debut || t.fin;
  const finDe = t => t.fin_reelle || t.fin || t.debut_reel || t.debut;
  // Planning prévu ou réalisé : chacun a ses propres dates, l'un ne change
  // jamais l'ordre de l'autre.
  const DATES = {
    prevu: { debut: t => t.debut || t.fin, fin: t => t.fin || t.debut },
    realise: { debut: t => t.debut_reel, fin: t => t.fin_reelle || aujourdhui() },
  };
  // Par date de début : pour changer l'ordre, on change les dates. Les tâches
  // sans date suivent, dans l'ordre choisi à la main.
  const trierTaches = (liste, mode = 'prevu') => liste.slice().sort((a, b) => {
    const da = DATES[mode].debut(a), db = DATES[mode].debut(b);
    if (da && db) return da.localeCompare(db) || (a.ordre - b.ordre);
    if (da || db) return da ? -1 : 1;
    return a.ordre - b.ordre;
  });
  // Étapes : les tâches qui commencent avant la fin de la première tâche de
  // l'étape sont en parallèle et partagent la même ligne. Une tâche longue ne
  // prolonge pas l'étape, sinon elle avalerait toutes les suivantes.
  // Les tâches sans date sont seules.
  function etapes(liste, mode) {
    const { debut, fin } = DATES[mode];
    const groupes = [];
    let finEtape = null;
    for (const t of liste) {
      const d = debut(t);
      if (d && finEtape && d < finEtape) {
        groupes[groupes.length - 1].push(t);
      } else {
        groupes.push([t]);
        finEtape = d ? fin(t) : null;
      }
    }
    return groupes;
  }
  // Durée en jours calendaires, bornes comprises.
  const jours = (debut, fin) => Math.round((jour(fin) - jour(debut)) / 86400000) + 1;

  // Une tâche qui démarre avant la fin de celle qu'elle doit suivre.
  function conflit(t) {
    const avant = t.apres_id && trouve('taches', t.apres_id);
    const finAvant = avant && finDe(avant);
    const debut = debutDe(t);
    return finAvant && debut && debut < finAvant ? avant : null;
  }

  // 09/12/2026 Yoann : un rendez-vous écrit dans la tâche (« RDV le 29/12 à 13h », « Réunion à 18h »).
  // L'appli Planning de Yoann le reprend toute seule avec ces mêmes règles (Planning.Core\RendezVousChantier.cs) :
  // si on change une règle ici, la changer là-bas aussi. Renvoie { jour: 'AAAA-MM-JJ', heure: '13 h', lieu } ou null.
  function rendezVousDeLaTache(t) {
    if (t.statut === 'fait') return null;
    const motifHeure = /(^|[^\dA-Za-zÀ-ÿ])([01]?\d|2[0-3])\s?h\s?([0-5]\d)?(?![\dA-Za-zÀ-ÿ_])/i;
    const motifDate = /(^|\D)([0-3]?\d)\/([01]?\d)(?:\/(\d{4}|\d{2}))?(?!\d)/;
    const lignes = [t.titre || '', ...String(t.notes || '').split('\n')];
    for (const ligne of lignes) {
      const h = ligne.match(motifHeure);
      if (!h) continue;
      // Le jour : la date écrite sur la ligne, sinon celui de la tâche si elle tient sur un seul jour.
      let jour = null;
      const d = ligne.match(motifDate);
      if (d) {
        const m = Number(d[3]), j = Number(d[2]);
        const enTexte = an => `${an}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
        const valide = an => m >= 1 && m <= 12 && j >= 1 && j <= new Date(an, m, 0).getDate();
        if (d[4]) {
          // L'année est écrite (« 24/12/26 ») : on la prend telle quelle.
          let an = Number(d[4]);
          if (an < 100) an += 2000;
          if (valide(an)) jour = enTexte(an);
        } else {
          // 19/12/2026 (Planning 0.55) : sans année, l'année qui met la date au plus près du début de la tâche.
          // Avant : l'année du début, donc « RDV le 24/12 » dans une tâche de janvier 2027 tombait le 24/12/2027.
          const reference = new Date((t.debut || aujourdhui()) + 'T12:00');
          const ecart = an => Math.abs(new Date(enTexte(an) + 'T12:00') - reference);
          const annees = [-1, 0, 1].map(decalage => reference.getFullYear() + decalage).filter(valide);
          if (annees.length) jour = enTexte(annees.reduce((meilleure, an) => (ecart(an) < ecart(meilleure) ? an : meilleure)));
        }
      }
      if (!jour && t.debut && (!t.fin || t.fin === t.debut)) jour = t.debut;
      if (!jour) continue;
      const apres = ligne.slice(h.index + h[0].length);
      const lieu = (apres.match(/^\s*(?:à|a)\s+([^/,.;()\n]+)/i) || [])[1];
      return { jour, heure: h[3] ? `${Number(h[2])} h ${h[3]}` : `${Number(h[2])} h`, lieu: lieu ? lieu.trim() : '' };
    }
    return null;
  }

  // Une tâche du planning. En prévu : ses dates prévues ; en réalisé : sa date
  // de fin et sa durée (le début réel reste caché).
  function carteTache(t, mode) {
    const fait = t.statut === 'fait';
    const retard = !fait && t.fin && t.fin < aujourdhui();
    const c = conflit(t);
    const p = trouve('postes', t.poste_id);
    const type = p && p.nom !== t.titre ? p.nom : '';
    // 09/12/2026 : on montre que le rendez-vous est compris (il part dans le planning de Yoann).
    const rdv = rendezVousDeLaTache(t);
    const rdvTexte = rdv ? `<small class="rdv-compris">📅 Rendez-vous compris : ${new Date(rdv.jour + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} à ${esc(rdv.heure)}${rdv.lieu ? `, ${esc(rdv.lieu)}` : ''}</small>` : '';
    const quand = mode === 'prevu'
      ? `<span class="${retard ? 'retard' : ''}">${periode(t.debut, t.fin) || '<span class="discret">à dater</span>'}</span>`
      : fait ? `Terminé le ${date(t.fin_reelle)} <span class="discret">· ${jours(t.debut_reel, t.fin_reelle)} j</span>`
        : `<span class="discret">En cours depuis ${jours(t.debut_reel, aujourdhui())} j</span>`;
    return `<div class="tache-carte ${estArtisan(t) ? 'artisan' : 'nous'}${fait ? ' fait' : ''}">
      <button class="lien-ligne t-titre" data-action="tache" data-id="${t.id}"><strong>${esc(t.titre)}</strong>${type ? `<small>${esc(type)}</small>` : ''}${rdvTexte}${c && mode === 'prevu' ? `<small class="retard">⚠ commence avant la fin de « ${esc(c.titre)} »</small>` : ''}</button>
      <button class="etat ${t.statut}${t.id === carteTache.vient ? ' vient' : ''}" data-action="etat" data-id="${t.id}" title="Changer le statut">${STATUTS_TACHE[t.statut]}</button>
      <div class="t-infos"><span class="qui ${estArtisan(t) ? 'artisan' : 'nous'}">${esc(t.responsable || NOUS)}</span>${quand}</div>
      ${t.notes ? `<p class="t-note">${esc(t.notes)}</p>` : ''}
    </div>`;
  }

  // Le planning global : une ligne par étape, artisans et nous mêlés, par date.
  // Les tâches en parallèle sont côte à côte ; celles sans date, à la fin, se
  // déplacent par glisser-déposer.
  function listePlanning(taches, mode, deplacable) {
    const liste = mode === 'prevu' ? trierTaches(taches) : trierTaches(taches.filter(t => t.debut_reel), 'realise');
    if (!liste.length) {
      return mode === 'prevu' ? '<p class="vide">Rien à afficher.</p>'
        : '<p class="vide">Rien de commencé pour l\'instant. Une tâche apparaît ici dès qu\'elle passe « En cours ».</p>';
    }
    const groupes = etapes(liste, mode);
    const sansDate = g => mode === 'prevu' && !DATES.prevu.debut(g[0]);
    return `<ol class="etapes">${groupes.map((g, i) => `<li class="etape${g.length > 1 ? ' parallele' : ''}${sansDate(g) ? ' sans-date' : ''}" data-id="${g[0].id}">
        <div class="e-rang"><span class="rang">${i + 1}</span>${g.length > 1 ? '<small>en parallèle</small>' : ''}${deplacable && sansDate(g) ? '<span class="poignee" title="Glisser pour déplacer" aria-hidden="true">⠿</span>' : ''}</div>
        <div class="e-taches">${g.map(t => carteTache(t, mode)).join('')}</div>
      </li>`).join('')}</ol>
    ${deplacable && groupes.some(sansDate) ? '<p class="discret">Les tâches datées se rangent toutes seules par date, et celles qui se chevauchent se mettent côte à côte. Celles sans date sont à la fin : fais-les glisser par ⠿ pour les ordonner.</p>' : ''}`;
  }

  // Prévu / réalisé : pour chaque tâche commencée, la durée prévue (barre
  // claire) et la durée réelle (barre pleine, hachurée tant qu'elle est en cours).
  function vueEcarts(taches) {
    const lignes = taches.filter(t => t.debut_reel).map(t => ({
      t,
      prevu: t.debut && t.fin ? jours(t.debut, t.fin) : null,
      reel: jours(t.debut_reel, t.fin_reelle || aujourdhui()),
      enCours: !t.fin_reelle,
    }));
    if (!lignes.length) {
      return '<p class="vide">Rien de commencé pour l\'instant. Passe une tâche « En cours », puis « Réalisé » : le temps passé s\'affichera ici face au prévu.</p>';
    }
    const max = Math.max(...lignes.map(l => Math.max(l.prevu || 0, l.reel)));
    const w = n => `${((n / max) * 100).toFixed(1)}%`;
    const finies = lignes.filter(l => l.prevu && !l.enCours);
    const ecartTotal = somme(finies.map(l => l.reel - l.prevu));
    const signe = n => (n > 0 ? `+${n}` : String(n));
    const resume = finies.length
      ? `<p class="resume">${finies.length} tâche${finies.length > 1 ? 's' : ''} terminée${finies.length > 1 ? 's' : ''} : <strong>${somme(finies.map(l => l.prevu))} j prévus</strong>, <strong>${somme(finies.map(l => l.reel))} j réels</strong> (<span class="${ecartTotal > 0 ? 'retard' : 'bon'}">${signe(ecartTotal)} j</span>).</p>` : '';
    return `${resume}<ul class="ecarts">${lignes.map(l => {
      const e = l.prevu && !l.enCours ? l.reel - l.prevu : null;
      return `<li>
        <button class="lien-ligne e-nom" data-action="tache" data-id="${l.t.id}"><strong>${esc(l.t.titre)}</strong><small>${esc(l.t.responsable || NOUS)}${l.enCours ? ' · en cours' : ''}</small></button>
        <div class="e-barres">
          ${l.prevu ? `<span class="e-barre prevu" style="width:${w(l.prevu)}" data-info="Prévu : ${l.prevu} j (${periode(l.t.debut, l.t.fin)})"></span>` : '<span class="e-sans">pas de dates prévues</span>'}
          <span class="e-barre reel${l.enCours ? ' en-cours' : ''}" style="width:${w(l.reel)}" data-info="Réalisé : ${l.reel} j${l.enCours ? ' à ce jour' : ''}"></span>
        </div>
        <span class="e-chiffre">${l.reel} j${e != null ? `<small class="${e > 0 ? 'retard' : 'bon'}">${signe(e)} j</small>` : l.prevu ? `<small class="discret">sur ${l.prevu} j</small>` : ''}</span>
      </li>`;
    }).join('')}</ul>
    <ul class="legende"><li><i class="l-e-prevu"></i>Prévu</li><li><i class="l-e-reel"></i>Réalisé</li><li><i class="l-e-cours"></i>En cours</li></ul>`;
  }

  // Gantt : une ligne par tâche datée, dans l'ordre du planning. Barre claire
  // pour le prévu, barre pleine pour le réalisé ; 4 px par jour.
  function vueGantt(taches) {
    const PX = 4;
    const J = 86400000;
    const lignes = taches.filter(t => debutDe(t));
    const sansDate = taches.filter(t => !debutDe(t));
    const aDater = sansDate.length ? `<section class="bloc"><h2>À dater</h2><div class="a-dater">${sansDate.map(t =>
      `<button class="puce" data-action="tache" data-id="${t.id}">${esc(t.titre)}</button>`).join('')}</div></section>` : '';
    if (!lignes.length) {
      return `<p class="vide">Aucune date encore. Renseigne les dates prévues des tâches pour les voir ici.</p>${aDater}`;
    }

    const lundi = d => { const x = jour(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
    const dates = lignes.flatMap(t => [t.debut, t.fin, t.debut_reel, t.fin_reelle]).filter(Boolean).concat(aujourdhui()).sort();
    const d0 = lundi(dates[0]);
    const d1 = new Date(jour(dates[dates.length - 1]).getTime() + 14 * J);
    const x = d => Math.round((jour(d) - d0) / J) * PX;
    const largeur = Math.round((d1 - d0) / J) * PX;

    const mois = [];
    for (const m = new Date(d0.getFullYear(), d0.getMonth() + 1, 1); m < d1; m.setMonth(m.getMonth() + 1)) {
      mois.push(`<span style="left:${x(iso(m))}px">${m.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })}</span>`);
    }
    const segment = (t, debut, fin, classe, quoi) => {
      if (!debut && !fin) return '';
      const jalon = !debut || !fin;
      const l = x(debut || fin);
      const w = jalon ? 0 : Math.max(PX * 2, x(fin) - l + PX);
      const info = `${t.titre} · ${t.responsable || NOUS} · ${quoi} ${periode(debut, fin)}`;
      return `<button class="g-barre ${classe}${jalon ? ' jalon' : ''}" style="left:${l}px;width:${w}px" data-action="tache" data-id="${t.id}" data-info="${esc(info)}" aria-label="${esc(info)}"></button>`;
    };
    const barres = t => {
      const qui = estArtisan(t) ? 'artisan' : 'nous';
      const c = conflit(t) ? ' conflit' : '';
      const fait = t.statut === 'fait' ? ' fait' : '';
      return segment(t, t.debut, t.fin, `prevu ${qui}${c}`, 'prévu')
        + segment(t, t.debut_reel, t.fin_reelle, `reel ${qui}${fait}`, 'réalisé');
    };

    return `<div class="gantt-cadre"><div class="gantt" style="--largeur:${largeur}px;--auj:${x(aujourdhui())}px;--semaine:${PX * 7}px">
        <div class="g-ligne g-tete"><div class="g-nom"></div><div class="g-piste">${mois.join('')}</div></div>
        ${lignes.map(t => `<div class="g-ligne"><div class="g-nom"><strong>${esc(t.titre)}</strong><small>${esc(t.responsable || NOUS)}</small></div><div class="g-piste">${barres(t)}</div></div>`).join('')}
      </div></div>
      <ul class="legende"><li><i class="l-artisan"></i>Artisans</li><li><i class="l-nous"></i>Nous</li><li><i class="l-prevu"></i>Prévu</li><li><i class="l-reel"></i>Réalisé</li><li><i class="l-conflit"></i>Ordre à revoir</li><li><i class="l-auj"></i>Aujourd'hui</li></ul>
      ${aDater}`;
  }

  function vuePlanning() {
    const taches = trierTaches(D.taches).filter(t => filtres.planning === 'tout' || (filtres.planning === 'nous') !== estArtisan(t));
    const mode = filtres.vue === 'liste' ? puces('mode', { prevu: 'Prévu', realise: 'Réalisé' }) : '';
    const choix = `<div class="choix-planning">${puces('vue', { liste: 'Liste', gantt: 'Gantt', ecarts: 'Écarts' })}${mode}${puces('planning', { tout: 'Tout', artisans: 'Artisans', nous: 'Nous' })}</div>`;
    const contenu = !taches.length ? '<p class="vide">Rien à afficher.</p>'
      : filtres.vue === 'gantt' ? vueGantt(taches)
        : filtres.vue === 'ecarts' ? vueEcarts(taches)
          : listePlanning(taches, filtres.mode, filtres.planning === 'tout');
    return `<header class="entete"><h1>Planning</h1><button class="btn" data-action="nouvelle-tache">Ajouter une tâche</button></header>
      ${choix}${contenu}`;
  }

  function puces(groupe, choix) {
    return `<div class="puces" role="group">${Object.entries(choix).map(([v, l]) =>
      `<button class="puce" data-action="filtre" data-groupe="${groupe}" data-valeur="${v}" aria-pressed="${filtres[groupe] === v}">${l}</button>`).join('')}</div>`;
  }

  function vueDevis() {
    const ordre = id => (trouve('postes', id) || { ordre: 9999 }).ordre;
    const liste = D.devis.slice().sort((a, b) => ordre(a.poste_id) - ordre(b.poste_id));
    const retenus = liste.filter(d => d.statut !== 'refuse');
    const total = somme(retenus.map(montantDevis));
    const derive = arrondi(total - somme(retenus.map(d => d.montant_initial)));
    return `<p class="retour"><a href="#bilan">← Bilan</a></p>
      <header class="entete"><h1>Devis</h1><button class="btn" data-action="nouveau-devis">Ajouter un devis</button></header>
      <p class="resume">Retenus : <strong>${euros(total)}</strong> · validés : ${euros(somme(retenus.filter(d => d.statut === 'valide').map(montantDevis)))}${derive ? ` · dérive : <span class="ecart">${ecart(derive)}</span>` : ''}</p>
      <ul class="liste">${liste.map(ligneDevis).join('')}</ul>`;
  }

  const aRegler = f => (num(f.montant_ttc) || 0) - (num(f.montant_regle) || 0);
  const regle = f => num(f.montant_regle) ?? (f.statut === 'paye' ? num(f.montant_ttc) : 0);

  function vueFactures(filtre) {
    if (filtre) filtres.factures = filtre;
    const liste = D.factures.filter(f => filtres.factures === 'toutes' || f.statut === filtres.factures);
    const aPayer = D.factures.filter(f => f.statut === 'a_payer');
    // Payé : réparti selon la source du règlement (banque / apport personnel).
    const parSource = Object.entries(SOURCES).map(([k, l]) => [l, somme(D.factures.filter(f => f.source === k).map(regle))]).filter(([, v]) => v);
    const sansSource = somme(D.factures.filter(f => !f.source).map(regle));
    if (sansSource) parSource.push(['source non précisée', sansSource]);
    return `<p class="retour"><a href="#bilan">← Bilan</a></p>
      <header class="entete"><h1>Factures</h1><button class="btn" data-action="nouvelle-facture">Ajouter une facture</button></header>
      ${puces('factures', { a_payer: 'À payer', paye: 'Payées', toutes: 'Toutes' })}
      <p class="resume">À payer : <strong>${euros(somme(aPayer.map(aRegler)))}</strong> · payé : ${euros(somme(D.factures.map(regle)))}${parSource.length ? ` (${parSource.map(([l, v]) => `${l} ${euros(v)}`).join(', ')})` : ''}</p>
      ${liste.length ? `<ul class="liste">${liste.map(ligneFacture).join('')}</ul>` : '<p class="vide">Aucune facture ici.</p>'}`;
  }

  // Reste à payer : les factures en attente, puis ce qui reste à facturer par poste.
  function vueReste() {
    const aPayer = D.factures.filter(f => f.statut === 'a_payer');
    const postes = D.postes.map(p => ({ p, b: bilanPoste(p) })).filter(({ b }) => b.devis - b.facture > 0.005);
    return `<p class="retour"><a href="#bilan">← Bilan</a></p>
      <header class="entete"><h1>Reste à payer</h1></header>
      <section class="bloc"><h2>Factures à régler · ${euros(somme(aPayer.map(aRegler)))}</h2>
        ${aPayer.length ? `<ul class="liste">${aPayer.map(ligneFacture).join('')}</ul>` : '<p class="discret">Aucune facture en attente.</p>'}</section>
      <section class="bloc"><h2>Reste à facturer · ${euros(somme(postes.map(({ b }) => b.devis - b.facture)))}</h2>
        <ul class="liste">${postes.map(({ p, b }) => `<li><a class="ligne" href="#poste/${p.id}">
          <span class="corps"><strong>${esc(p.nom)}</strong><small>${esc(p.entreprise)} · devis ${euros(b.devis)}${b.facture ? ` · déjà facturé ${euros(b.facture)}` : ''}</small></span>
          <span class="montant">${euros(b.devis - b.facture)}</span>
        </a></li>`).join('')}</ul></section>`;
  }

  // ---------- Documents (fichiers dans le Google Drive du foyer) ----------

  function ligneDocument(x) {
    const p = trouve('postes', x.poste_id);
    const d = trouve('devis', x.devis_id);
    const f = trouve('factures', x.facture_id);
    const lie = [p && p.nom, d && `devis ${d.numero || ''}`, f && `facture ${f.numero || ''}`].filter(Boolean).join(' · ');
    return `<li class="doc"><button class="ligne" data-action="ouvrir-document" data-id="${x.id}">
        <span class="corps"><strong>${esc(x.nom)}</strong><small>${TYPES_DOC[x.type]}${lie ? ` · ${esc(lie)}` : ''} · ${date(x.created_at.slice(0, 10))}${x.auteur ? ` · ${esc(x.auteur)}` : ''}</small></span>
      </button><button class="btn petit" data-action="document" data-id="${x.id}">Modifier</button></li>`;
  }
  const listeDocuments = liste => `<ul class="liste">${liste.map(ligneDocument).join('')}</ul>`;

  function etatDrive(sous) {
    if (db.demo) return '<p class="discret">Mode démo : les documents passent par le Drive, disponible avec Supabase.</p>';
    const retour = { 'drive-annule': 'Liaison annulée.', 'drive-erreur': 'La liaison avec le Drive a échoué : recommencer.' }[sous];
    if (!drive) return '<p class="discret">Vérification du Drive…</p>';
    if (drive.erreur) return `<p class="discret">Drive injoignable : ${esc(drive.erreur.slice(0, 240))} · <button class="lien" data-action="sauvegarder">Réessayer</button></p>`;
    if (!drive.connecte) {
      return `<div class="vide">${retour ? `<p class="mauvais">${retour}</p>` : ''}
        <p>Les fichiers sont rangés dans le Google Drive du foyer, qu'il faut relier une seule fois.</p>
        <button class="btn principal" data-action="relier-drive">Relier le Drive</button></div>`;
    }
    const derniere = drive.derniere_sauvegarde ? date(iso(new Date(drive.derniere_sauvegarde))) : 'pas encore faite';
    return `<p class="resume">Rangés dans le Drive, dossier « Chantier maison ». Sauvegarde des données : ${derniere} · <button class="lien" data-action="sauvegarder">Sauvegarder maintenant</button></p>`;
  }

  function vueDocuments(sous) {
    const liste = D.documents.filter(x => filtres.documents === 'tous' || x.type === filtres.documents);
    return `<header class="entete"><h1>Documents</h1><button class="btn" data-action="nouveau-document">Ajouter un document</button></header>
      ${puces('documents', { tous: 'Tous', devis: 'Devis', facture: 'Factures', plan: 'Plans', photo: 'Photos', banque: 'Banque', assurance: 'Assurances', autre: 'Autres' })}
      ${etatDrive(sous)}
      ${liste.length ? listeDocuments(liste) : '<p class="vide">Aucun document ici.</p>'}`;
  }

  // Ouverture : sauvegarde hebdomadaire si besoin, et état du Drive.
  async function verifierDrive(force) {
    if (db.demo) return;
    try {
      drive = await db.drive('sauvegarder', force ? { force: '1' } : {}, '');
      if (force) message(drive.connecte ? 'Sauvegarde déposée dans le Drive' : 'Relier d\'abord le Drive', !drive.connecte);
    } catch (e) {
      drive = { erreur: e.message };
      if (force) message(e.message, true);
    }
    if (location.hash.startsWith('#documents')) afficher();
  }

  // Les photos du téléphone (3 à 5 Mo) sont réduites à environ 2000 px.
  async function reduireImage(f) {
    if (f.size < 600e3 || !/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type)) return f;
    try {
      const img = await createImageBitmap(f);
      const k = Math.min(1, 2000 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
      return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
    } catch (e) {
      return f;
    }
  }

  const extension = nom => (/\.\w{2,5}$/.exec(nom) || [''])[0];

  function formDocument(v) {
    const nouveau = !v.id;
    const optionsDevis = Object.fromEntries(D.devis.map(d => [d.id, `${d.numero || 'Sans numéro'} – ${d.entreprise || ''}`]));
    const optionsFactures = Object.fromEntries(D.factures.map(f => [f.id, `${f.numero || 'Sans numéro'} – ${f.entreprise || ''}`]));
    const champs = [
      ...(nouveau ? [{ nom: 'fichier', libelle: 'Fichier (PDF ou photo)', type: 'fichier', requis: true }] : []),
      { nom: 'nom', libelle: 'Nom', requis: !nouveau },
      { nom: 'type', libelle: 'Type', type: 'select', options: TYPES_DOC, requis: true, demi: true },
      { nom: 'poste_id', libelle: 'Poste', type: 'select', options: optionsPostes(), demi: true },
      { nom: 'devis_id', libelle: 'Devis lié', type: 'select', options: optionsDevis, demi: true },
      { nom: 'facture_id', libelle: 'Facture liée', type: 'select', options: optionsFactures, demi: true },
      // Attestation d'assurance : période des chantiers ouverts couverts.
      { nom: 'valide_du', libelle: 'Chantiers ouverts du', type: 'date', demi: true, assurance: true },
      { nom: 'valide_au', libelle: 'au', type: 'date', demi: true, assurance: true },
      { nom: 'notes', libelle: 'Notes', type: 'textarea' },
    ];
    const form = ouvrirFormulaire({
      titre: nouveau ? 'Ajouter un document' : 'Modifier le document',
      valeurs: v,
      champs,
      enregistrer: async x => {
        const lien = (x.devis_id && trouve('devis', x.devis_id)) || (x.facture_id && trouve('factures', x.facture_id));
        if (lien) x.poste_id = x.poste_id ?? lien.poste_id;
        const { fichier, ...fiche } = x;
        if (!nouveau) return db.modifier('documents', v.id, fiche);
        const f = await reduireImage(fichier);
        if (f.size > 25e6) throw new Error('Fichier trop lourd (25 Mo au plus).');
        fiche.nom = fiche.nom || fichier.name.replace(/\.\w{2,5}$/, '');
        const mime = f.type || 'application/octet-stream';
        const { drive_id } = await db.drive('envoyer', { nom: fiche.nom + extension(f.name), type: fiche.type, mime }, f);
        await db.ajouter('documents', { ...fiche, drive_id, mime, taille: f.size });
      },
      supprimer: !nouveau && (async () => {
        await db.drive('supprimer', { id: v.id }, '');
        await db.supprimer('documents', v.id);
      }),
    });
    if (nouveau) {
      // Le nom et le type se devinent du fichier choisi.
      form.elements.fichier.onchange = () => {
        const f = form.elements.fichier.files[0];
        if (!f) return;
        if (!form.elements.nom.value) form.elements.nom.value = f.name.replace(/\.\w{2,5}$/, '');
        if (f.type.startsWith('image/') && form.elements.type.value === 'autre') form.elements.type.value = 'photo';
        if (/attestation|assurance|d[ée]cennale/i.test(f.name)) form.elements.type.value = 'assurance';
        dates();
      };
    }
    // Les dates de couverture ne s'affichent que pour une attestation d'assurance.
    const dates = () => champs.filter(c => c.assurance).forEach(c => {
      form.elements[c.nom].closest('.champ').style.display = form.elements.type.value === 'assurance' ? '' : 'none';
    });
    form.elements.type.addEventListener('change', dates);
    dates();
  }

  // Attestations d'assurance d'une entreprise (rangées sur l'un de ses postes) et ce
  // qu'elles couvrent : la décennale vaut pour les travaux dont le chantier s'ouvre
  // pendant la période, soit, sans déclaration d'ouverture, le début des travaux de
  // l'entreprise (code des assurances, art. A243-1, annexe I).
  function assuranceEntreprise(entreprise) {
    const postes = D.postes.filter(p => p.entreprise && p.entreprise === entreprise).map(p => p.id);
    const attestations = D.documents.filter(x => x.type === 'assurance' && postes.includes(x.poste_id))
      .sort((a, b) => String(b.valide_au || '').localeCompare(String(a.valide_au || '')));
    const debut = D.taches.filter(t => postes.includes(t.poste_id)).map(t => t.debut_reel || t.debut).filter(Boolean).sort()[0] || '';
    const a = attestations[0];
    let etat = null;
    if (!a) etat = { texte: 'Pas d\'attestation', ton: 'att' };
    else if (!a.valide_au) etat = { texte: 'Dates à relever', ton: 'att' };
    else if (debut && (debut > a.valide_au || (a.valide_du && debut < a.valide_du))) {
      etat = { texte: `Ne couvre pas le début prévu (${date(debut)}) : demander la nouvelle`, ton: 'mal' };
    } else if (!debut && a.valide_au < iso(new Date())) etat = { texte: 'Expirée', ton: 'mal' };
    else etat = { texte: debut ? `Couvre le début prévu (${date(debut)})` : 'À jour', ton: 'ok' };
    return { attestations, a, etat, debut };
  }

  // Lecteur PDF chargé à la première ouverture d'un PDF.
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  let pdfjs = null;
  function chargerPdfjs() {
    pdfjs = pdfjs || new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
      s.onerror = () => { pdfjs = null; ko(new Error('Lecteur PDF indisponible : utiliser Télécharger.')); };
      document.head.append(s);
    });
    return pdfjs;
  }

  async function afficherPdf(blob, corps, dlg) {
    const lib = await chargerPdfjs();
    const pdf = await lib.getDocument({ data: await blob.arrayBuffer() }).promise;
    corps.innerHTML = '';
    const largeur = Math.min(corps.clientWidth, 1400) * Math.min(window.devicePixelRatio || 1, 2);
    for (let i = 1; i <= pdf.numPages && dlg.open; i++) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: largeur / page.getViewport({ scale: 1 }).width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      corps.append(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
  }

  async function ouvrirDocument(id) {
    const x = trouve('documents', id);
    const dlg = $('#dlg');
    if (dlg.open) dlg.close();
    dlg.innerHTML = `<div class="visionneuse">
      <header><h2>${esc(x.nom)}</h2><span class="espace"></span>
        <a class="btn petit" data-role="telecharger" hidden>Télécharger</a>
        <button type="button" class="btn petit" data-role="fermer">Fermer</button></header>
      <div class="vision-corps"><p class="discret">Chargement…</p></div>
    </div>`;
    const corps = dlg.querySelector('.vision-corps');
    let url = null;
    dlg.classList.add('plein');
    dlg.addEventListener('close', () => { dlg.classList.remove('plein'); if (url) URL.revokeObjectURL(url); }, { once: true });
    dlg.querySelector('[data-role=fermer]').onclick = () => dlg.close();
    dlg.showModal();
    try {
      const blob = await db.drive('ouvrir', { id });
      url = URL.createObjectURL(blob);
      const lien = dlg.querySelector('[data-role=telecharger]');
      lien.href = url;
      lien.download = x.nom + (extension(x.nom) ? '' : x.mime === 'application/pdf' ? '.pdf' : x.mime === 'image/jpeg' ? '.jpg' : '');
      lien.hidden = false;
      if ((x.mime || '').startsWith('image/')) corps.innerHTML = `<img src="${url}" alt="${esc(x.nom)}">`;
      else if (x.mime === 'application/pdf') await afficherPdf(blob, corps, dlg);
      else corps.innerHTML = '<p class="discret">Pas d\'aperçu pour ce type de fichier : utiliser Télécharger.</p>';
    } catch (e) {
      corps.innerHTML = `<p class="mauvais">${esc(e.message)}</p>`;
    }
  }

  // ---------- Financement (offres et simulations de prêt) ----------

  // Ce que coûte un prêt. Les chiffres de la banque priment ; ceux qui manquent
  // se calculent (prêt amortissable à mensualités constantes).
  function coutPret(p) {
    const capital = num(p.montant) || 0;
    const n = num(p.duree_mois) || 0;
    const r = (num(p.taux) || 0) / 1200;
    const horsAssurance = !n ? 0 : r ? capital * r / (1 - (1 + r) ** -n) : capital / n;
    const assuranceMois = num(p.assurance_mois) || 0;
    const c = {
      capital, n,
      mensualite: num(p.mensualite) ?? horsAssurance + assuranceMois,
      interets: num(p.interets) ?? Math.max(0, horsAssurance * n - capital),
      assurance: num(p.assurance_total) ?? assuranceMois * n,
      frais: (num(p.frais_dossier) || 0) + (num(p.frais_garantie) || 0),
    };
    c.cout = c.interets + c.assurance + c.frais;
    c.rembourse = capital + c.cout;
    return c;
  }
  const STATUTS_PRET = { simulation: 'Simulation', offre: 'Offre', retenu: 'Retenu', refuse: 'Refusé' };
  const TON_PRET = { simulation: 'neutre', offre: 'info', retenu: 'ok', refuse: 'mal' };
  const nomPret = p => [p.banque, p.libelle || (p.duree_mois && `${annees(p.duree_mois)}`)].filter(Boolean).join(' · ');
  const annees = mois => (mois % 12 ? `${mois} mois` : `${mois / 12} ans`);
  const taux = v => (num(v) == null ? '—' : `${String(num(v)).replace('.', ',')} %`);

  // Les offres en lice, de la moins chère à la plus chère au total.
  function pretsEnLice() {
    return D.prets.filter(p => p.statut !== 'refuse').map(p => ({ p, c: coutPret(p) })).sort((a, b) => a.c.cout - b.c.cout);
  }

  // « Prendre A plutôt que B » : ce qu'on gagne ou perd par mois et au total.
  function comparaison(a, b) {
    const parMois = arrondi(a.c.mensualite - b.c.mensualite);
    const total = arrondi(a.c.cout - b.c.cout);
    const mois = !parMois ? 'même mensualité'
      : parMois > 0 ? `<strong>${euros(parMois)}</strong> de plus par mois` : `<strong>${euros(-parMois)}</strong> de moins par mois`;
    const tout = !total ? 'même coût au total'
      : total > 0 ? `<span class="mauvais">${euros(total)} de plus au total</span>` : `<span class="bon">${euros(-total)} d'économie au total</span>`;
    return `${mois}, ${tout}`;
  }

  function cartePret({ p, c }, max, moinsCher) {
    const part = v => `${max ? (v / max) * 100 : 0}%`;
    const doc = p.document_id && trouve('documents', p.document_id);
    const ligne = (lib, v) => `<div><dt>${lib}</dt><dd>${v}</dd></div>`;
    return `<li class="pret${p.statut === 'refuse' ? ' refuse' : ''}">
      <header><button class="lien-ligne" data-action="pret" data-id="${p.id}"><strong>${esc(nomPret(p))}</strong>${p.date_doc ? `<small>${STATUTS_PRET[p.statut]} du ${date(p.date_doc)}</small>` : ''}</button>${pastille(STATUTS_PRET[p.statut], TON_PRET[p.statut])}</header>
      <p class="p-cout"><span>Coût du crédit</span><strong>${euros(c.cout)}</strong>${moinsCher && p.statut !== 'refuse'
        ? (moinsCher.p === p ? '<small class="bon">le moins cher</small>' : `<small>${ecart(arrondi(c.cout - moinsCher.c.cout))} par rapport à ${esc(nomPret(moinsCher.p))}</small>`) : ''}</p>
      <div class="p-barre" role="img" aria-label="Intérêts ${euros(c.interets)}, assurance ${euros(c.assurance)}, frais ${euros(c.frais)}">
        <i class="interets" style="width:${part(c.interets)}"></i><i class="assurance" style="width:${part(c.assurance)}"></i><i class="frais" style="width:${part(c.frais)}"></i>
      </div>
      <dl class="p-details">
        ${ligne('Mensualité', `<strong>${euros(c.mensualite)}</strong>`)}
        ${ligne('Durée', c.n ? annees(c.n) : '—')}
        ${ligne('Emprunté', euros(c.capital))}
        ${ligne('Taux · TAEG', `${taux(p.taux)} · ${taux(p.taeg)}`)}
        ${ligne('<i class="pt interets"></i>Intérêts', euros(c.interets))}
        ${ligne('<i class="pt assurance"></i>Assurance', euros(c.assurance))}
        ${ligne('<i class="pt frais"></i>Frais', euros(c.frais))}
        ${ligne('Total remboursé', euros(c.rembourse))}
      </dl>
      ${p.garantie || p.notes ? `<p class="discret">${esc([p.garantie && `Garantie : ${p.garantie}`, p.notes].filter(Boolean).join(' · '))}</p>` : ''}
      ${doc ? `<button class="btn petit" data-action="ouvrir-document" data-id="${doc.id}">Voir le document</button>` : ''}
    </li>`;
  }

  function vueFinancement() {
    const enLice = pretsEnLice();
    const refuses = D.prets.filter(p => p.statut === 'refuse').map(p => ({ p, c: coutPret(p) }));
    const tous = [...enLice, ...refuses];
    const max = Math.max(0, ...tous.map(x => x.c.cout));
    const meilleur = enLice[0];
    const devis = somme(D.postes.map(p => bilanPoste(p).devis));
    return `<p class="retour"><a href="#bilan">← Bilan</a></p>
      <header class="entete"><h1>Financement</h1><button class="btn" data-action="nouveau-pret">Ajouter une offre</button></header>
      ${!tous.length ? '<p class="vide">Aucune offre pour l\'instant. Ajoute les simulations et les offres des banques pour les comparer.</p>' : `
      ${meilleur ? `<p class="resume">${enLice.length > 1 ? 'Le moins cher au total' : 'Prêt'} : <strong>${esc(nomPret(meilleur.p))}</strong>, ${euros(meilleur.c.cout)} de crédit pour ${euros(meilleur.c.capital)} empruntés${devis ? ` (devis retenus : ${euros(devis)})` : ''}.</p>` : ''}
      ${enLice.length > 1 ? `<section class="bloc"><h2>Ce que change le choix</h2>
        <ul class="p-choix">${enLice.slice(1).map(x => `<li><span>${esc(nomPret(x.p))} plutôt que ${esc(nomPret(meilleur.p))}</span><small>${comparaison(x, meilleur)}</small></li>`).join('')}</ul></section>` : ''}
      <ul class="prets">${tous.map(x => cartePret(x, max, tous.length > 1 && meilleur)).join('')}</ul>
      <p class="discret">Coût du crédit = intérêts + assurance de vous deux + frais de dossier et de garantie. La banque, elle, ne compte dans son coût total et son TAEG que l'assurance obligatoire : le chiffre ici est donc plus complet. Ce comparatif met les chiffres à plat ; il ne remplace pas un conseil.</p>`}`;
  }

  function formPret(v) {
    const banques = [...new Set(['Crédit Mutuel de Bretagne', 'Crédit Agricole', ...D.prets.map(p => p.banque)])];
    const docs = Object.fromEntries(D.documents.filter(x => x.type === 'banque' || x.id === v.document_id).map(x => [x.id, x.nom]));
    ouvrirFormulaire({
      titre: v.id ? 'Modifier l\'offre' : 'Nouvelle offre de prêt',
      valeurs: v,
      champs: [
        { nom: 'banque', libelle: 'Banque', liste: banques, requis: true, demi: true },
        { nom: 'libelle', libelle: 'Intitulé (facultatif)', demi: true },
        { nom: 'statut', libelle: 'Statut', type: 'select', options: STATUTS_PRET, requis: true, demi: true },
        { nom: 'date_doc', libelle: 'Date du document', type: 'date', demi: true },
        { nom: 'montant', libelle: 'Montant emprunté (€)', type: 'euros', demi: true },
        { nom: 'duree_mois', libelle: 'Durée (mois)', type: 'number', demi: true },
        { nom: 'taux', libelle: 'Taux nominal (%)', type: 'euros', demi: true },
        { nom: 'taeg', libelle: 'TAEG (%)', type: 'euros', demi: true },
        { nom: 'mensualite', libelle: 'Mensualité assurance comprise (€)', type: 'euros', demi: true },
        { nom: 'interets', libelle: 'Total des intérêts (€)', type: 'euros', demi: true },
        { nom: 'assurance_mois', libelle: 'Assurance par mois, à deux (€)', type: 'euros', demi: true },
        { nom: 'assurance_total', libelle: 'Assurance totale, à deux (€)', type: 'euros', demi: true },
        { nom: 'frais_dossier', libelle: 'Frais de dossier (€)', type: 'euros', demi: true },
        { nom: 'frais_garantie', libelle: 'Frais de garantie (€)', type: 'euros', demi: true },
        { nom: 'garantie', libelle: 'Garantie (caution, hypothèque…)' },
        { nom: 'document_id', libelle: 'Document (rangé en « Banque »)', type: 'select', options: docs },
        { nom: 'notes', libelle: 'Notes (conditions, remboursement anticipé…)', type: 'textarea' },
      ],
      complement: '<p class="discret">Les champs laissés vides (mensualité, intérêts…) sont calculés à partir du montant, de la durée et du taux.</p>',
      enregistrer: x => (v.id ? db.modifier('prets', v.id, x) : db.ajouter('prets', x)),
      supprimer: v.id && (() => db.supprimer('prets', v.id)),
    });
  }

  const VUES = { bilan: vueBilan, postes: vuePostes, planning: vuePlanning, documents: vueDocuments, devis: vueDevis, factures: vueFactures, reste: vueReste, financement: vueFinancement, assurances: vueAssurances, electricite: vueElectricite };
  // Devis, factures, reste et financement s'ouvrent depuis le Bilan.
  const SOUS_BILAN = ['devis', 'factures', 'reste', 'financement', 'assurances', 'electricite'];

  // Le titre, ses boutons et les filtres qui le suivent restent en haut de
  // l'écran pendant le défilement, comme la barre d'une appli.
  function epinglerEntete() {
    const entete = $('#contenu > .entete');
    if (!entete) return;
    const tete = document.createElement('div');
    tete.className = 'tete';
    const retour = entete.previousElementSibling && entete.previousElementSibling.matches('.retour') ? entete.previousElementSibling : null;
    entete.before(tete);
    if (retour) tete.append(retour);
    tete.append(entete);
    while (tete.nextElementSibling && tete.nextElementSibling.matches('.puces, .choix-planning')) tete.append(tete.nextElementSibling);
    majTete();
  }
  // Ombre sous l'en-tête seulement quand le contenu passe dessous.
  function majTete() {
    const tete = $('#contenu > .tete');
    if (tete) tete.classList.toggle('colle', tete.getBoundingClientRect().top <= parseFloat(getComputedStyle(tete).top) + 0.5 && window.scrollY > 0);
  }
  window.addEventListener('scroll', majTete, { passive: true });

  function afficher() {
    const [vue, id] = (location.hash.slice(1) || 'bilan').split('/');
    const courante = vue === 'poste' ? 'postes' : VUES[vue] ? vue : 'bilan';
    $('#contenu').innerHTML = vue === 'poste' ? vuePoste(id) : VUES[courante](id);
    epinglerEntete();
    const menu = SOUS_BILAN.includes(courante) ? 'bilan' : courante;
    document.querySelectorAll('.barre nav a').forEach(a => a.classList.toggle('actif', a.dataset.vue === menu));
  }

  // ---------- Formulaires ----------

  function champHtml(c, v) {
    const id = 'f-' + c.nom;
    let saisie;
    if (c.type === 'select') {
      saisie = `<select id="${id}" name="${c.nom}"${c.requis ? ' required' : ''}>${c.requis ? '' : '<option value="">—</option>'}${Object.entries(c.options).map(([k, l]) =>
        `<option value="${esc(k)}"${String(v ?? '') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    } else if (c.type === 'textarea') {
      saisie = `<textarea id="${id}" name="${c.nom}" rows="3">${esc(v)}</textarea>`;
    } else if (c.type === 'fichier') {
      // Sur téléphone, le sélecteur propose aussi l'appareil photo.
      saisie = `<input id="${id}" name="${c.nom}" type="file" accept="application/pdf,image/*"${c.requis ? ' required' : ''}>`;
    } else if (c.type === 'euros') {
      saisie = `<input id="${id}" name="${c.nom}" inputmode="decimal" autocomplete="off" value="${v == null ? '' : String(v).replace('.', ',')}">`;
    } else {
      const liste = c.liste ? `<datalist id="${id}-l">${c.liste.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '';
      saisie = `<input id="${id}" name="${c.nom}" type="${c.type || 'text'}" value="${esc(v)}"${c.requis ? ' required' : ''}${c.liste ? ` list="${id}-l"` : ''}>${liste}`;
    }
    return `<div class="champ${c.demi ? ' demi' : ''}"><label for="${id}">${esc(c.libelle)}</label>${saisie}</div>`;
  }

  function lire(form, champs) {
    const o = {};
    for (const c of champs) {
      if (c.type === 'fichier') { o[c.nom] = form.elements[c.nom].files[0] || null; continue; }
      const brut = form.elements[c.nom].value.trim();
      if (brut === '') { o[c.nom] = null; continue; }
      if (c.type === 'euros' || c.type === 'number') {
        const n = Number(brut.replace(/[\s €]/g, '').replace(',', '.'));
        if (Number.isNaN(n)) throw new Error(`Nombre invalide : ${c.libelle}`);
        o[c.nom] = n;
      } else {
        o[c.nom] = brut;
      }
    }
    return o;
  }

  function ouvrirFormulaire({ titre, champs, valeurs = {}, enregistrer, supprimer, complement = '', bouton = 'Enregistrer' }) {
    const dlg = $('#dlg');
    dlg.innerHTML = `<form>
      <h2>${esc(titre)}</h2>
      <div class="champs">${champs.map(c => champHtml(c, valeurs[c.nom])).join('')}</div>
      ${complement}
      ${valeurs.id && valeurs.auteur ? `<p class="discret">Dernière modification par ${esc(valeurs.auteur)}</p>` : ''}
      <footer>
        ${supprimer ? '<button type="button" class="btn danger" data-role="supprimer">Supprimer</button>' : ''}
        <span class="espace"></span>
        <button type="button" class="btn" data-role="annuler">Annuler</button>
        <button type="submit" class="btn principal">${esc(bouton)}</button>
      </footer>
    </form>`;
    const form = dlg.querySelector('form');
    // Boutons bloqués pendant l'enregistrement (un envoi au Drive prend du temps).
    const agir = async (action, texte) => {
      const boutons = form.querySelectorAll('footer .btn');
      boutons.forEach(b => { b.disabled = true; });
      try {
        await action();
        dlg.close();
        await rafraichir();
        message(texte);
      } catch (e) {
        message(e.message, true);
        boutons.forEach(b => { b.disabled = false; });
      }
    };
    form.onsubmit = ev => { ev.preventDefault(); agir(() => enregistrer(lire(form, champs)), 'Enregistré'); };
    form.querySelector('[data-role=annuler]').onclick = () => dlg.close();
    const boutonSuppr = form.querySelector('[data-role=supprimer]');
    if (boutonSuppr) {
      boutonSuppr.onclick = () => {
        if (boutonSuppr.dataset.confirme) return agir(supprimer, 'Supprimé');
        boutonSuppr.dataset.confirme = '1';
        boutonSuppr.textContent = 'Confirmer la suppression';
      };
    }
    if (dlg.open) dlg.close();
    dlg.showModal();
    return form;
  }

  function formPoste(v) {
    ouvrirFormulaire({
      titre: v.id ? 'Modifier le poste' : 'Nouveau poste',
      valeurs: v,
      champs: [
        { nom: 'nom', libelle: 'Poste', requis: true },
        { nom: 'entreprise', libelle: 'Entreprise', liste: entreprises(), demi: true },
        { nom: 'statut', libelle: 'Statut', type: 'select', options: STATUTS_POSTE, requis: true, demi: true },
        { nom: 'contact', libelle: 'Contact', demi: true },
        { nom: 'telephone', libelle: 'Téléphone', type: 'tel', demi: true },
        { nom: 'email', libelle: 'E-mail', type: 'email', demi: true },
        { nom: 'ordre', libelle: 'N° du poste', type: 'number', demi: true },
        { nom: 'notes', libelle: 'Notes', type: 'textarea' },
      ],
      enregistrer: async x => {
        if (v.id) return db.modifier('postes', v.id, x);
        // Un nouveau poste arrive au planning avec son intervention, à dater.
        const [p] = await db.ajouter('postes', x);
        await db.ajouter('taches', { titre: p.nom, responsable: p.entreprise || NOUS, poste_id: p.id, statut: 'a_faire', ordre: prochainOrdre() });
      },
      supprimer: v.id && (async () => { await db.supprimer('postes', v.id); location.hash = '#postes'; }),
    });
  }

  // Dans la fiche d'un devis ou d'une facture : ses documents et « Joindre ».
  function docsLies(type, v) {
    const liste = D.documents.filter(x => x[`${type}_id`] === v.id);
    return `<div class="historique"><p>Documents : ${liste.map(x => `<button type="button" class="lien" data-action="ouvrir-document" data-id="${x.id}">${esc(x.nom)}</button>`).join(', ') || 'aucun'}
      · <button type="button" class="lien" data-action="nouveau-document" data-${type}="${v.id}" data-poste="${v.poste_id || ''}">Joindre</button></p></div>`;
  }

  function formDevis(v) {
    const historique = v.id ? D.devis_historique.filter(h => h.devis_id === v.id) : [];
    const libChamp = { montant_estimatif: 'estimatif', montant_valide: 'validé' };
    const complement = v.id ? `<div class="historique">
        <p>Montant initial : <strong>${euros(v.montant_initial)}</strong></p>
        ${historique.length ? `<ul>${historique.map(h => `<li>${date(h.modifie_le.slice(0, 10))} · ${libChamp[h.champ]} : ${euros(h.ancien)} → ${euros(h.nouveau)}${h.auteur ? ` · ${esc(h.auteur)}` : ''}</li>`).join('')}</ul>` : ''}
      </div>${docsLies('devis', v)}` : '';
    ouvrirFormulaire({
      titre: v.id ? `Devis ${v.numero || ''}` : 'Nouveau devis',
      valeurs: v,
      complement,
      champs: [
        { nom: 'poste_id', libelle: 'Poste', type: 'select', options: optionsPostes() },
        { nom: 'numero', libelle: 'Numéro', demi: true },
        { nom: 'entreprise', libelle: 'Entreprise', liste: entreprises(), demi: true },
        { nom: 'date_devis', libelle: 'Date du devis', type: 'date', demi: true },
        { nom: 'date_validite', libelle: 'Valable jusqu\'au', type: 'date', demi: true },
        { nom: 'statut', libelle: 'Statut', type: 'select', options: STATUTS_DEVIS, requis: true, demi: true },
        { nom: 'acompte_pct', libelle: 'Acompte demandé (%)', type: 'number', demi: true },
        { nom: 'montant_ht', libelle: 'Montant HT', type: 'euros', demi: true },
        { nom: 'montant_estimatif', libelle: 'Montant estimatif TTC', type: 'euros', demi: true },
        { nom: 'montant_valide', libelle: 'Montant validé TTC', type: 'euros', demi: true },
        { nom: 'date_validation', libelle: 'Date de validation', type: 'date', demi: true },
        { nom: 'notes', libelle: 'Notes', type: 'textarea' },
      ],
      enregistrer: x => {
        if (x.statut === 'valide') {
          x.montant_valide = x.montant_valide ?? x.montant_estimatif;
          x.date_validation = x.date_validation ?? aujourdhui();
        }
        return v.id ? db.modifier('devis', v.id, x) : db.ajouter('devis', x);
      },
      supprimer: v.id && (() => db.supprimer('devis', v.id)),
    });
  }

  function formFacture(v) {
    const optionsDevis = Object.fromEntries(D.devis.map(d => [d.id, `${d.numero || 'Sans numéro'} – ${d.entreprise || ''}`]));
    const form = ouvrirFormulaire({
      titre: v.id ? `Facture ${v.numero || ''}` : 'Nouvelle facture',
      valeurs: v,
      complement: v.id ? docsLies('facture', v) : '',
      champs: [
        { nom: 'numero', libelle: 'Numéro', demi: true },
        { nom: 'date_facture', libelle: 'Date', type: 'date', demi: true },
        { nom: 'devis_id', libelle: 'Devis lié', type: 'select', options: optionsDevis },
        { nom: 'poste_id', libelle: 'Poste', type: 'select', options: optionsPostes(), demi: true },
        { nom: 'entreprise', libelle: 'Entreprise', liste: entreprises(), demi: true },
        { nom: 'montant_ht', libelle: 'Montant HT', type: 'euros', demi: true },
        { nom: 'tva', libelle: 'TVA (€)', type: 'euros', demi: true },
        { nom: 'montant_ttc', libelle: 'Montant TTC', type: 'euros', demi: true },
        { nom: 'statut', libelle: 'Statut', type: 'select', options: STATUTS_FACTURE, requis: true, demi: true },
        { nom: 'source', libelle: 'Payé par', type: 'select', options: SOURCES, demi: true },
        { nom: 'date_reglement', libelle: 'Date du règlement', type: 'date', demi: true },
        { nom: 'montant_regle', libelle: 'Montant réglé', type: 'euros', demi: true },
        { nom: 'notes', libelle: 'Notes', type: 'textarea' },
      ],
      enregistrer: x => {
        const d = x.devis_id && trouve('devis', x.devis_id);
        if (d) {
          x.poste_id = x.poste_id ?? d.poste_id;
          x.entreprise = x.entreprise ?? d.entreprise;
        }
        if (x.montant_ttc == null && x.montant_ht != null) x.montant_ttc = arrondi(x.montant_ht + (x.tva || 0));
        if (x.montant_ttc == null) throw new Error('Indiquer le montant TTC (ou le HT et la TVA).');
        if (x.statut === 'paye') {
          x.montant_regle = x.montant_regle ?? x.montant_ttc;
          x.date_reglement = x.date_reglement ?? aujourdhui();
        }
        return v.id ? db.modifier('factures', v.id, x) : db.ajouter('factures', x);
      },
      supprimer: v.id && (() => db.supprimer('factures', v.id)),
    });
    // TTC = HT + TVA dès que les deux sont saisis.
    const lireEuros = n => Number(form.elements[n].value.replace(/[\s €]/g, '').replace(',', '.'));
    const calculer = () => {
      const ht = lireEuros('montant_ht'), tva = lireEuros('tva');
      if (form.elements.montant_ht.value && form.elements.tva.value && !Number.isNaN(ht + tva)) {
        form.elements.montant_ttc.value = String(arrondi(ht + tva)).replace('.', ',');
      }
    };
    form.elements.montant_ht.oninput = calculer;
    form.elements.tva.oninput = calculer;
  }

  function formTache(v) {
    ouvrirFormulaire({
      titre: v.id ? 'Modifier la tâche' : 'Nouvelle tâche',
      valeurs: v,
      champs: [
        { nom: 'titre', libelle: 'Tâche', requis: true },
        { nom: 'poste_id', libelle: 'Type (poste)', type: 'select', options: optionsPostes(), demi: true },
        { nom: 'responsable', libelle: 'Qui', liste: [...AUTEURS, NOUS, ...entreprises()], demi: true },
        { nom: 'debut', libelle: 'Prévu : début', type: 'date', demi: true },
        { nom: 'fin', libelle: 'Prévu : fin ou échéance', type: 'date', demi: true },
        { nom: 'statut', libelle: 'Statut', type: 'select', options: STATUTS_TACHE, requis: true },
        {
          nom: 'apres_id', libelle: 'Après la fin de',
          type: 'select', options: Object.fromEntries(D.taches.filter(t => t.id !== v.id).map(t => [t.id, `${t.titre} (${t.responsable || NOUS})`])),
        },
        { nom: 'notes', libelle: 'Commentaire', type: 'textarea' },
      ],
      enregistrer: x => {
        // Même règle que le bouton : les dates réelles ne bougent qu'au changement de statut.
        if (!v.id || x.statut !== v.statut) Object.assign(x, datesStatut(v, x.statut));
        return v.id ? db.modifier('taches', v.id, x) : db.ajouter('taches', x);
      },
      supprimer: v.id && (() => db.supprimer('taches', v.id)),
    });
  }

  function formRelance(v) {
    const p = trouve('postes', v.poste_id);
    ouvrirFormulaire({
      titre: `Relance · ${p ? p.nom : ''}`,
      valeurs: v,
      champs: [
        { nom: 'date_relance', libelle: 'Date', type: 'date', requis: true, demi: true },
        { nom: 'moyen', libelle: 'Moyen', type: 'select', options: MOYENS, demi: true },
        { nom: 'reponse', libelle: 'Réponse', type: 'textarea' },
      ],
      enregistrer: async x => {
        if (v.id) return db.modifier('relances', v.id, x);
        await db.ajouter('relances', { ...x, poste_id: v.poste_id });
        if (p && p.statut === 'a_contacter') await db.modifier('postes', p.id, { statut: 'relance' });
      },
      supprimer: v.id && (() => db.supprimer('relances', v.id)),
    });
  }

  // Sur PC, première ouverture : qui est devant l'écran ?
  function demanderAuteur(retenir) {
    const dlg = $('#dlg');
    dlg.innerHTML = `<form class="qui">
      <h2>Qui utilise ce PC ?</h2>
      <p class="discret">Vos modifications seront signées de ce prénom. Tu pourras changer en bas du menu.</p>
      <footer>${AUTEURS.map(n => `<button type="button" class="btn principal" data-qui="${n}">${n}</button>`).join('')}</footer>
    </form>`;
    dlg.querySelectorAll('[data-qui]').forEach(b => {
      b.onclick = () => { dlg.close(); retenir(b.dataset.qui); };
    });
    dlg.showModal();
  }

  async function precharger() {
    const S = window.DONNEES_INITIALES;
    const postes = await db.ajouter('postes', S.postes.map((p, i) => ({ statut: 'a_contacter', ...p, ordre: i + 1 })));
    const idDe = Object.fromEntries(postes.map(p => [p.code, p.id]));
    const lier = ({ poste, ...r }) => ({ ...r, poste_id: poste ? idDe[poste] : null });
    await db.ajouter('devis', S.devis.map(d => ({ statut: 'estimatif', ...lier(d) })));
    await db.ajouter('factures', S.factures.map(lier));
    await db.ajouter('taches', S.taches.map((t, i) => ({ responsable: NOUS, statut: 'a_faire', ordre: (i + 1) * 10, ...lier(t) })));
    await db.ajouter('taches', postes.map(p => ({ titre: p.nom, responsable: p.entreprise, poste_id: p.id, statut: 'a_faire', ordre: 1000 + p.ordre * 10 })));
  }

  const prochainOrdre = () => Math.max(0, ...D.taches.map(t => t.ordre)) + 10;

  // Nouvel ordre des tâches sans date, après un glisser-déposer.
  async function reordonner(ids) {
    try {
      for (const [k, id] of ids.entries()) {
        if (trouve('taches', id).ordre !== (k + 1) * 10) await db.modifier('taches', id, { ordre: (k + 1) * 10 });
      }
    } catch (e) {
      message(e.message, true);
    }
    await rafraichir();
  }

  // Les dates réelles ne se saisissent pas : seul le changement de statut les
  // écrit. En cours = début noté (caché), Réalisé = fin notée ce jour-là,
  // À faire = rien.
  const STATUT_SUIVANT = { a_faire: 'en_cours', en_cours: 'fait', fait: 'a_faire' };
  function datesStatut(t, statut) {
    const auj = aujourdhui();
    if (statut === 'en_cours') return { statut, debut_reel: t.debut_reel || auj, fin_reelle: null };
    if (statut === 'fait') return { statut, debut_reel: t.debut_reel || auj, fin_reelle: auj };
    return { statut, debut_reel: null, fin_reelle: null };
  }

  // ---------- Actions ----------

  const posteDe = b => trouve('postes', b.dataset.poste) || {};
  const ACTIONS = {
    precharger: async b => {
      b.disabled = true;
      try {
        await charger();
        if (!D.postes.length) await precharger();
        await rafraichir();
        message('Données du chantier chargées');
      } catch (e) {
        message(e.message, true);
        b.disabled = false;
      }
    },
    'nouveau-poste': () => formPoste({ statut: 'a_contacter', ordre: Math.max(0, ...D.postes.map(p => p.ordre)) + 1 }),
    'modifier-poste': b => formPoste(trouve('postes', b.dataset.id)),
    'nouveau-devis': b => formDevis({ statut: 'estimatif', poste_id: posteDe(b).id, entreprise: posteDe(b).entreprise }),
    devis: b => formDevis(trouve('devis', b.dataset.id)),
    'nouvelle-facture': b => formFacture({ statut: 'a_payer', date_facture: aujourdhui(), poste_id: posteDe(b).id, entreprise: posteDe(b).entreprise }),
    facture: b => formFacture(trouve('factures', b.dataset.id)),
    'nouvelle-tache': b => formTache({ statut: 'a_faire', responsable: posteDe(b).entreprise || NOUS, poste_id: posteDe(b).id, ordre: prochainOrdre() }),
    tache: b => formTache(trouve('taches', b.dataset.id)),
    'nouvelle-relance': b => formRelance({ poste_id: b.dataset.poste, date_relance: aujourdhui() }),
    relance: b => formRelance(trouve('relances', b.dataset.id)),
    etat: async b => {
      const t = trouve('taches', b.dataset.id);
      // Passer à « Réalisé » propose un commentaire (comment, quand, avec qui).
      if (STATUT_SUIVANT[t.statut] === 'fait') {
        const form = ouvrirFormulaire({
          titre: `Réalisé · ${t.titre}`,
          valeurs: t,
          champs: [{ nom: 'notes', libelle: 'Commentaire (facultatif)', type: 'textarea' }],
          bouton: 'Marquer réalisé',
          enregistrer: x => {
            carteTache.vient = t.id;
            vibrer(10);
            return db.modifier('taches', t.id, { ...datesStatut(t, 'fait'), notes: x.notes });
          },
        });
        const zone = form.querySelector('textarea');
        zone.placeholder = 'Ex. : prévenu par mail le 8 nov.';
        zone.focus();
        return;
      }
      b.disabled = true;
      try {
        const suite = datesStatut(t, STATUT_SUIVANT[t.statut]);
        await db.modifier('taches', t.id, suite);
        // Seul le bouton touché rebondit, une fois.
        carteTache.vient = t.id;
        vibrer(10);
        await rafraichir();
        carteTache.vient = null;
        message(`${t.titre} : ${STATUTS_TACHE[suite.statut]}`);
      } catch (e) {
        message(e.message, true);
        b.disabled = false;
      }
    },
    budget: () => formBudget(),
    'imprimer-plan': () => window.print(),
    'nouveau-document': b => formDocument({
      type: b.dataset.devis ? 'devis' : b.dataset.facture ? 'facture' : TYPES_DOC[filtres.documents] ? filtres.documents : 'autre',
      poste_id: b.dataset.poste || null, devis_id: b.dataset.devis || null, facture_id: b.dataset.facture || null,
    }),
    document: b => formDocument(trouve('documents', b.dataset.id)),
    'ouvrir-document': b => ouvrirDocument(b.dataset.id),
    'nouveau-pret': () => formPret({ statut: 'simulation', date_doc: aujourdhui() }),
    pret: b => formPret(trouve('prets', b.dataset.id)),
    'relier-drive': async b => {
      b.disabled = true;
      try {
        const { url } = await db.drive('connecter', { retour: location.origin + location.pathname });
        location.href = url;
      } catch (e) {
        message(e.message, true);
        b.disabled = false;
      }
    },
    sauvegarder: () => verifierDrive(true),
    'ouvrir-poste': b => { location.hash = `#poste/${b.dataset.id}`; },
    filtre: b => {
      if (b.dataset.groupe === 'factures') { location.hash = `#factures/${b.dataset.valeur}`; return; }
      filtres[b.dataset.groupe] = b.dataset.valeur;
      afficher();
    },
    deconnexion: async () => { await db.deconnexion(); location.hash = ''; location.reload(); },
  };

  // Blocs repliables (<details data-memo="clé">) : ouvert ou fermé, retenu sur l'appareil.
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (d?.dataset?.memo) try { localStorage.setItem(d.dataset.memo, d.open ? '1' : '0'); } catch {}
  }, true);

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-action]');
    if (!b || !ACTIONS[b.dataset.action]) return;
    e.preventDefault();
    ACTIONS[b.dataset.action](b);
  });
  // Changement d'écran : une courte entrée en fondu, comme dans une appli.
  window.addEventListener('hashchange', () => {
    afficher();
    window.scrollTo(0, 0);
    const c = $('#contenu');
    c.classList.remove('entree');
    void c.offsetWidth;
    c.classList.add('entree');
  });

  // Glisser-déposer des tâches sans date par leur poignée ⠿ (souris et doigt),
  // comme dans une appli : la carte suit le doigt, les autres s'écartent en
  // glissant, une petite vibration marque la prise et chaque changement de place.
  const vibrer = ms => { try { navigator.vibrate?.(ms); } catch (e) { /* non pris en charge */ } };
  document.addEventListener('pointerdown', e => {
    const poignee = e.target.closest('.poignee');
    if (!poignee) return;
    e.preventDefault();
    const ligne = poignee.closest('li.etape');
    const corps = ligne.parentElement;
    const prise = e.clientY - ligne.getBoundingClientRect().top;
    // Position de la ligne sans décalage, d'après sa place dans la liste.
    const hautNaturel = () => corps.getBoundingClientRect().top + ligne.offsetTop - corps.offsetTop;
    ligne.classList.add('glisse');
    vibrer(12);
    const suivre = y => { ligne.style.transform = `translateY(${y - prise - hautNaturel()}px)`; };
    const bouger = ev => {
      if (ev.clientY < 70) scrollBy(0, -10);
      else if (ev.clientY > innerHeight - 110) scrollBy(0, 10);
      suivre(ev.clientY);
      const sous = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('li.etape.sans-date');
      if (!sous || sous === ligne || sous.parentElement !== corps) return;
      const r = sous.getBoundingClientRect();
      const avant = ev.clientY < r.top + r.height / 2 ? sous : sous.nextSibling;
      if (avant === ligne || avant === ligne.nextSibling) return;
      const positions = new Map([...corps.children].map(el => [el, el.getBoundingClientRect().top]));
      corps.insertBefore(ligne, avant);
      suivre(ev.clientY);
      for (const [el, haut] of positions) {
        const dy = haut - el.getBoundingClientRect().top;
        if (el !== ligne && dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      vibrer(6);
    };
    const lacher = () => {
      removeEventListener('pointermove', bouger);
      removeEventListener('pointerup', lacher);
      removeEventListener('pointercancel', lacher);
      // La carte se pose à sa nouvelle place, puis l'ordre s'enregistre.
      ligne.classList.add('pose');
      ligne.style.transform = '';
      setTimeout(() => {
        ligne.classList.remove('glisse', 'pose');
        reordonner([...corps.querySelectorAll('li.etape.sans-date')].map(li => li.dataset.id));
      }, 180);
    };
    addEventListener('pointermove', bouger);
    addEventListener('pointerup', lacher);
    addEventListener('pointercancel', lacher);
  });

  // Infobulle des graphiques : au survol sur PC, au toucher sur téléphone.
  const bulle = $('#infobulle');
  document.addEventListener('pointermove', e => {
    const cible = e.target.closest('[data-info]');
    bulle.hidden = !cible;
    if (!cible) return;
    bulle.textContent = cible.dataset.info;
    const largeur = bulle.offsetWidth;
    bulle.style.left = `${Math.min(Math.max(8, e.clientX - largeur / 2), innerWidth - largeur - 8)}px`;
    bulle.style.top = `${e.clientY - bulle.offsetHeight - 12}px`;
  });
  document.addEventListener('pointerleave', () => { bulle.hidden = true; });

  // ---------- Démarrage ----------

  async function demarrer() {
    $('#bandeau-demo').hidden = !db.demo;
    const session = await db.session();
    if (!session) {
      $('#connexion').hidden = false;
      $('#app').hidden = true;
      return;
    }
    vueBilan.compte = session.user.email;
    document.querySelector('.compte-email').textContent = session.user.email;
    document.querySelector('.compte').hidden = db.demo;
    const choix = $('#choix-auteur');
    choix.closest('label').hidden = appareil() !== 'PC';
    choix.value = auteur() || '';
    const retenir = qui => {
      try { localStorage.setItem('chantier-auteur', qui); } catch (e) { /* stockage indisponible */ }
      choix.value = qui;
      afficher();
    };
    choix.onchange = () => retenir(choix.value);
    if (!auteur() && !db.demo) demanderAuteur(retenir);
    $('#connexion').hidden = true;
    $('#app').hidden = false;
    await rafraichir();
    verifierDrive();
  }

  $('#voir-mdp').onclick = () => {
    const champ = $('#c-mdp');
    const visible = champ.type === 'password';
    champ.type = visible ? 'text' : 'password';
    $('#voir-mdp').textContent = visible ? 'Masquer' : 'Afficher';
    $('#voir-mdp').setAttribute('aria-pressed', String(visible));
  };

  $('#form-connexion').onsubmit = async e => {
    $('#c-mdp').type = 'password';
    e.preventDefault();
    const f = e.target;
    const erreur = $('#erreur-connexion');
    erreur.textContent = '';
    try {
      await db.connexion(f.email.value.trim(), f.mdp.value);
      // La connexion ne change pas de page : on signale la réussite au navigateur
      // pour qu'il propose d'enregistrer le mot de passe (API sur Chrome/Edge,
      // changement d'adresse pour Safari).
      if (window.PasswordCredential) {
        navigator.credentials.store(new PasswordCredential({ id: f.email.value.trim(), password: f.mdp.value })).catch(() => {});
      }
      history.pushState(null, '', '#bilan');
      await demarrer();
    } catch (err) {
      erreur.textContent = /invalid login/i.test(err.message) ? 'Identifiant ou mot de passe incorrect.' : err.message;
    }
  };

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js');
  }

  demarrer().catch(e => message(e.message, true));
})();
