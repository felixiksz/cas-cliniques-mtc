"use strict";
/* On entre par un lien d'invitation, puis un membre confirme l'accès. Tout membre peut inviter et confirmer, dans la
   communauté comme dans ses groupes, sans limite de nombre. Qui a invité qui n'est affiché nulle part.
   Un lien relie à un groupe, ou seulement à la communauté ; il expire et peut être désactivé. Tout cela vit dans la base. */
const actif = id => !!Store.membre(id) && !Store.membre(id).attente;
const membresActifs = () => Store.db.membres.filter(m => !m.attente);

const Invitations = {
  get ouvertes() { return Base.connecte; },
  tous() { return Store.db.invitations = Store.db.invitations || {}; },
  groupe(id) { return Store.db.groupes.find(g => g.id === id); },
  valide(i) { return !!i && !i.coupe && Date.now() < i.fin; },
  mien(groupe) { return Object.entries(this.tous()).find(([, i]) => i.par === Store.moi && (i.groupe || null) === groupe && this.valide(i)); },
  adresse: jeton => `${location.origin}${location.pathname}#/invitation/${jeton}`,
  /* le bloc « mon lien » ; groupe : identifiant, ou null pour la communauté */
  html(groupe) {
    if (!this.ouvertes) return `<p class="aide">Les invitations demandent un compte en ligne.</p>`;
    const l = this.mien(groupe), g = `data-groupe="${esc(groupe || "")}"`;
    if (!l) return `<div class="invitation"><button type="button" class="ajout" data-inviter="creer" ${g}>Créer un lien d'invitation</button></div>`;
    const [jeton, i] = l;
    return `<div class="invitation"><label>Lien d'invitation, valable jusqu'au ${new Date(i.fin).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ")}<input readonly value="${esc(this.adresse(jeton))}" onfocus="this.select()"></label>` +
      `<div class="rang"><button type="button" data-inviter="copier" data-jeton="${esc(jeton)}" ${g}>Copier</button><button type="button" class="danger" data-inviter="couper" data-jeton="${esc(jeton)}" ${g}>Désactiver</button></div></div>`;
  },
  brancher(zone, refaire) {
    $$("[data-inviter]", zone).forEach(b => b.onclick = async () => {
      const { inviter, jeton } = b.dataset;
      if (inviter === "copier") {
        try { await navigator.clipboard.writeText(this.adresse(jeton)); toast("Lien copié."); }
        catch (e) { await demander({ titre: "Lien d'invitation", texte: this.adresse(jeton) }); }
        return;
      }
      if (inviter === "couper" && !await demander({ titre: "Désactiver ce lien ?", texte: "Plus personne ne pourra s'en servir. Les comptes déjà créés restent.", ok: "Désactiver" })) return;
      b.disabled = true;
      if (await tenter(() => Base.faire(() => inviter === "creer" ? Base.rpc("creer_invitation", { g: b.dataset.groupe || null }) : Base.rpc("couper_invitation", { j: jeton })))) refaire();
      else b.disabled = false;
    });
  }
};

/* les demandes d'accès : à un compte, à un groupe, ou aux deux. La base ne montre que les miennes et celles que je peux confirmer. */
const Demandes = {
  toutes() { return Store.db.demandes = Store.db.demandes || []; },
  de(membre, groupe) { return this.toutes().find(d => d.membre === membre && d.groupe === groupe); },
  aConfirmer() { return Base.connecte && actif(Store.moi) ? this.toutes().filter(d => d.membre !== Store.moi && !!Store.membre(d.membre)) : []; },
  html() {
    const l = this.aConfirmer();
    if (!l.length) return "";
    return `<div class="carte question"><h3>Accès à confirmer</h3>${l.map(d => {
      const m = Store.membre(d.membre), g = d.groupe && Invitations.groupe(d.groupe);
      return `<div class="ligne-champ"><div class="rang entre"><span><strong>${esc(m.nom)}</strong> <small>${m.attente ? "nouveau compte" : "déjà membre"}${g ? ` · groupe ${esc(g.nom)}` : ""} · ${quand(d.date)}</small></span>` +
        `<span class="rang"><button type="button" class="oui" data-demande="${esc(d.id)}" data-oui>Confirmer</button><button type="button" class="danger" data-demande="${esc(d.id)}">Refuser</button></span></div>` +
        (m.presentation ? `<p>${paragraphe(m.presentation)}</p>` : "") + `</div>`;
    }).join("")}<p class="aide">Confirme seulement une personne que tu reconnais.</p></div>`;
  },
  brancher(zone, refaire) {
    $$("[data-demande]", zone).forEach(b => b.onclick = async () => {
      const d = this.toutes().find(x => x.id === b.dataset.demande), oui = "oui" in b.dataset;
      if (!d) return refaire();
      if (!oui && !await demander({ titre: "Refuser cet accès ?", texte: actif(d.membre) ? "La personne garde son compte." : "Le compte en attente sera supprimé.", ok: "Refuser" })) return;
      b.disabled = true;
      await tenter(() => Base.faire(() => Base.rpc(oui ? "confirmer" : "refuser", { d: d.id })));
      compterDemandes(); refaire();
    });
  }
};

function compterDemandes() {
  const n = Demandes.aConfirmer().length, lien = $("nav > a[href='#/membres']"), dit = `${n} accès à confirmer`;
  lien.innerHTML = n ? `Membres <span class="attente" title="${dit}">✷ ${n}</span>` : "Membres";
  if (n) lien.setAttribute("aria-label", `Membres, ${dit}`); else lien.removeAttribute("aria-label");
}

const carteConnexion = () => `<form class="carte" id="connexion"><h3>Se connecter</h3><label>Adresse e-mail<input name="mail" type="email" autocomplete="username" required></label>` +
  `<label>Mot de passe<input name="passe" type="password" autocomplete="current-password" required></label><p class="erreur" aria-live="polite"></p><button class="principal">Se connecter</button></form>` +
  `<p><button type="button" class="discret" id="oublie" aria-expanded="false">Mot de passe oublié ?</button></p>` +
  `<form class="carte" id="oubli" novalidate hidden><h3>Mot de passe oublié</h3><p class="aide">La développeuse reçoit ta demande, puis t'envoie un mot de passe provisoire à l'adresse de ton compte. Ce n'est pas immédiat. Sans ton ancien mot de passe, tes messages privés seront perdus. Les cas se rouvriront quand un autre membre qui y a accès passera sur le site ; un cas que personne d'autre ne pouvait ouvrir sera perdu.</p>` +
  `<label>Adresse e-mail de ton compte<input name="mail" type="email" autocomplete="username"></label><p class="erreur" aria-live="polite"></p><button class="principal">Envoyer la demande</button></form>`;
function brancherConnexion(ensuite) {
  envoi($("#connexion"), async f => { await Base.connecter(f.mail.value.trim(), f.passe.value); ensuite(); });
  const bouton = $("#oublie"), form = $("#oubli");
  bouton.onclick = () => {
    form.hidden = !form.hidden; bouton.setAttribute("aria-expanded", !form.hidden);
    if (!form.hidden) { form.mail.value = form.mail.value || $("#connexion").mail.value.trim(); form.mail.focus(); }
  };
  envoi(form, async () => {
    const adresse = form.mail.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(adresse)) return "Indique une adresse e-mail valide.";
    try { await Base.rpc("demander_passe", { adresse }); }
    catch (e) { if (e.status === 404) return "Cette demande ne fonctionne pas encore : préviens la développeuse."; throw e; }
    form.innerHTML = `<p role="status">Demande envoyée. Si un compte existe à cette adresse, tu y recevras un mot de passe provisoire.</p>`;
  });
}
/* les messages privés sont chiffrés avec le mot de passe : à rappeler là où on le choisit et là où on le saisit */
const RAPPEL_PASSE = "Note bien ton mot de passe et garde-le en lieu sûr : s'il est perdu, tu perds aussi tes messages privés et les cas que personne d'autre ne pouvait ouvrir.";
/* les deux champs d'un nouveau mot de passe : aucun e-mail ne permet de le retrouver, on le saisit deux fois */
const champsNouveauPasse = () => `<p class="alerte">${RAPPEL_PASSE}</p><label>Mot de passe (8 caractères au moins)<input name="passe" type="password" autocomplete="new-password"></label><label>Le même, une seconde fois<input name="encore" type="password" autocomplete="new-password"></label>`;
const refusPasse = f => f.passe.value.length < 8 ? "Choisis un mot de passe d'au moins 8 caractères." : f.passe.value !== f.encore.value ? "Les deux mots de passe diffèrent." : "";

function pageConnexion(page) {
  page.innerHTML = `<h2>Connexion</h2><p>Les cas sont réservés aux membres. On entre par un lien d'invitation, puis un membre confirme l'accès.</p>` + carteConnexion();
  brancherConnexion(() => router());
}

async function pageInvitation(page, jeton) {
  const adresse = location.hash, parti = () => location.hash !== adresse;
  const fin = html => { page.innerHTML = `<h2>Invitation</h2>${html}<p><a href="#/cas">Retour aux cas</a></p>`; };
  page.innerHTML = `<h2>Invitation</h2><p class="aide">Vérification du lien…</p>`;
  let i;
  try { i = await Base.rpc("invitation", { j: jeton || "" }); }
  catch (e) { if (!parti()) fin(`<p>${e.status === 404 ? "Les invitations ne sont pas encore actives." : esc(Base.message(e))}</p>`); return; }
  if (parti()) return;
  const refaire = () => { if (!parti()) pageInvitation(page, jeton); };

  if (Base.connecte) {
    const moi = Store.moi, g = i.valable && i.groupe;
    if (!i.valable) return fin(`<p>Ce lien n'est plus valable.</p>`);
    if (!g) return fin(`<p>Tu as déjà un compte : ce lien sert à une personne qui n'en a pas.</p>`);
    const groupe = Invitations.groupe(g);
    if (groupe && groupe.membres.includes(moi)) return fin(`<p>Tu fais déjà partie du groupe <strong>${esc(i.nom)}</strong>.</p>`);
    if (Demandes.de(moi, g)) return fin(`<p>Ta demande pour le groupe <strong>${esc(i.nom)}</strong> attend la confirmation d'un de ses membres.</p>`);
    page.innerHTML = `<h2>Invitation</h2><p>Invitation à rejoindre le groupe <strong>${esc(i.nom)}</strong>. Un de ses membres confirmera ensuite.</p><div class="carte"><button type="button" class="principal" id="rejoindre">Demander à rejoindre avec le compte ${esc(de(Store.nom(moi)))}</button></div>`;
    $("#rejoindre").onclick = async () => { if (await tenter(() => Base.faire(() => Base.rpc("demander_groupe", { j: jeton })))) refaire(); };
    return;
  }

  if (!i.valable) {
    page.innerHTML = `<h2>Invitation</h2><p>Ce lien n'est plus valable. Demandes-en un nouveau à la personne qui te l'a envoyé.</p>` + carteConnexion();
    return brancherConnexion(() => { location.hash = "#/cas"; });
  }
  page.innerHTML = `<h2>Invitation</h2><p>${i.fondation ? "Création du premier compte, celui de la développeuse." : `Invitation à rejoindre ${i.groupe ? `le groupe <strong>${esc(i.nom)}</strong>` : "la communauté"}. Un membre confirmera ensuite ton accès.`}</p>` +
    `<form class="carte" id="compte" novalidate><h3>Créer un compte ${bulle("Ton adresse sert seulement à te connecter : les autres membres ne la voient pas, et aucun e-mail automatique n'est envoyé. Le prénom se change ensuite dans ton profil.")}</h3>${champPseudo("")}` +
    `<label>Adresse e-mail<input name="mail" type="email" autocomplete="username"></label>${champsNouveauPasse()}${champPresentation("")}<p class="aide">Place des photos et notes vocales ${bulle(Place.REGLE)}</p><p class="erreur" aria-live="polite"></p><button class="principal">Créer mon compte</button></form>` +
    (i.fondation ? "" : `<p class="aide">Tu as déjà un compte ? Connecte-toi : tu reviendras sur cette invitation.</p>` + carteConnexion());
  const form = $("#compte");
  surveillerFormat(form);
  envoi(form, async f => {
    const nom = prenomNet(f.pseudo.value), mail = f.mail.value.trim();
    if (!montrerRefus(f, refusFormat(nom))) return;
    if (!/^\S+@\S+\.\S+$/.test(mail)) return "Indique une adresse e-mail valide.";
    const refus = refusPasse(f);
    if (refus) return refus;
    const libre = await Base.rpc("prenom_propose", { p: nom, j: jeton });
    if (!montrerRefus(f, libre === nom ? null : { texte: `« ${nom} » est déjà pris.`, propose: libre })) return;
    await Base.creerCompte(mail, f.passe.value, { jeton, prenom: nom, presentation: f.presentation.value.trim() });
    location.hash = "#/cas";
  });
  if (!i.fondation) brancherConnexion(refaire);
}

function pageAttente(page) {
  page.innerHTML = `<h2>Compte créé</h2><div class="carte question"><p>Un membre doit confirmer ton accès avant que tu puisses voir les cas. Préviens la personne qui t'a envoyé le lien.</p>` +
    `<div class="rang"><button type="button" class="principal" id="verifier">Vérifier à nouveau</button><button type="button" id="sortir">Se déconnecter</button></div></div>` +
    (Store.db.courrierActif ? `<p><a href="#/contact/dev">Écrire à la développeuse</a></p>` : "");
  $("#verifier").onclick = async () => { if (await tenter(() => Base.rafraichir())) { router(); if (!actif(Store.moi)) toast("Pas encore confirmé."); } };
  $("#sortir").onclick = async () => { await Base.deconnecter(); router(); };
}
