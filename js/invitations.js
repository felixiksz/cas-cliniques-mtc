"use strict";
/* On entre par un lien d'invitation, puis un membre confirme l'accès. Tout membre peut inviter et confirmer, dans la
   communauté comme dans ses groupes, sans limite de nombre. Qui a invité qui n'est affiché nulle part.
   Un lien relie à un groupe, ou seulement à la communauté ; il expire et peut être désactivé. */
const actif = id => !!Store.membre(id) && !Store.membre(id).attente;
const membresActifs = () => Store.db.membres.filter(m => !m.attente);

const Invitations = {
  /* à rouvrir avec la base en ligne : sans elle, un lien ne vaudrait que sur l'appareil qui l'a créé */
  ouvertes: false,
  JOURS: 30,
  tous() { return Store.db.invitations = Store.db.invitations || {}; },
  groupe(id) { return Store.db.groupes.find(g => g.id === id); },
  fin(i) { return i.date + this.JOURS * 864e5; },
  valide(i) { return !!i && !i.coupe && Date.now() < this.fin(i) && actif(i.par) && (!i.groupe || !!this.groupe(i.groupe)); },
  mien(groupe) { return Object.entries(this.tous()).find(([, i]) => i.par === Store.moi && i.groupe === groupe && this.valide(i)); },
  creer(groupe) { this.tous()[uid()] = { par: Store.moi, groupe, date: Date.now() }; Store.sauver(); },
  couper(jeton) { this.tous()[jeton].coupe = true; Store.sauver(); },
  adresse: jeton => `${location.origin}${location.pathname}#/invitation/${jeton}`,
  /* le bloc « mon lien » ; groupe : identifiant, ou null pour la communauté */
  html(groupe) {
    if (!this.ouvertes) return `<p class="aide">Les invitations seront actives avec la base en ligne.</p>`;
    const l = this.mien(groupe), g = `data-groupe="${esc(groupe || "")}"`;
    if (!l) return `<div class="invitation"><button type="button" class="ajout" data-inviter="creer" ${g}>Créer un lien d'invitation</button></div>`;
    const [jeton, i] = l;
    return `<div class="invitation"><label>Lien d'invitation, valable jusqu'au ${new Date(this.fin(i)).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}<input readonly value="${esc(this.adresse(jeton))}" onfocus="this.select()"></label>` +
      `<div class="rang"><button type="button" data-inviter="copier" data-jeton="${jeton}" ${g}>Copier</button><a class="bouton" href="#/invitation/${jeton}">Voir la page reçue</a><button type="button" class="danger" data-inviter="couper" data-jeton="${jeton}" ${g}>Désactiver</button></div></div>`;
  },
  brancher(zone, refaire) {
    $$("[data-inviter]", zone).forEach(b => b.onclick = async () => {
      const { inviter, jeton } = b.dataset;
      if (inviter === "creer") this.creer(b.dataset.groupe || null);
      else if (inviter === "copier") {
        try { await navigator.clipboard.writeText(this.adresse(jeton)); toast("Lien copié."); }
        catch (e) { await demander({ titre: "Lien d'invitation", texte: this.adresse(jeton) }); }
        return;
      } else {
        if (!await demander({ titre: "Désactiver ce lien ?", texte: "Plus personne ne pourra s'en servir. Les comptes déjà créés restent.", ok: "Désactiver" })) return;
        this.couper(jeton);
      }
      refaire();
    });
  }
};

/* les demandes d'accès : à un compte, à un groupe, ou aux deux */
const Demandes = {
  toutes() { return Store.db.demandes = Store.db.demandes || []; },
  de(membre, groupe) { return this.toutes().find(d => d.membre === membre && d.groupe === groupe); },
  ajouter(membre, groupe) { if (!this.de(membre, groupe)) this.toutes().push({ id: uid(), membre, groupe, date: Date.now() }); Store.sauver(); },
  peutConfirmer(d) {
    if (!actif(Store.moi) || d.membre === Store.moi || !Store.membre(d.membre)) return false;
    const g = d.groupe && Invitations.groupe(d.groupe);
    return !d.groupe || !!g && (g.createur === Store.moi || g.membres.includes(Store.moi));
  },
  aConfirmer() { return this.toutes().filter(d => this.peutConfirmer(d)); },
  oter(d) { this.toutes().splice(this.toutes().indexOf(d), 1); },
  confirmer(d) {
    delete Store.membre(d.membre).attente;
    const g = d.groupe && Invitations.groupe(d.groupe);
    if (g && !g.membres.includes(d.membre)) g.membres.push(d.membre);
    this.oter(d); Store.sauver();
  },
  refuser(d) {
    this.oter(d);
    if (!actif(d.membre) && !this.toutes().some(x => x.membre === d.membre)) Store.db.membres.splice(Store.db.membres.indexOf(Store.membre(d.membre)), 1);
    Store.sauver();
  },
  html() {
    const l = this.aConfirmer();
    if (!l.length) return "";
    return `<div class="carte question"><h3>Accès à confirmer</h3>${l.map(d => {
      const m = Store.membre(d.membre), g = d.groupe && Invitations.groupe(d.groupe);
      return `<div class="ligne-champ"><div class="rang entre"><span><strong>${esc(m.nom)}</strong> <small>${m.attente ? "nouveau compte" : "déjà membre"}${g ? ` · groupe ${esc(g.nom)}` : ""} · ${quand(d.date)}</small></span>` +
        `<span class="rang"><button type="button" class="oui" data-demande="${d.id}" data-oui>Confirmer</button><button type="button" class="danger" data-demande="${d.id}">Refuser</button></span></div>` +
        (m.presentation ? `<p>${paragraphe(m.presentation)}</p>` : "") + `</div>`;
    }).join("")}<p class="aide">Confirme seulement une personne que tu reconnais.</p></div>`;
  },
  brancher(zone, refaire) {
    $$("[data-demande]", zone).forEach(b => b.onclick = async () => {
      const d = this.toutes().find(x => x.id === b.dataset.demande);
      if ("oui" in b.dataset) this.confirmer(d);
      else { if (!await demander({ titre: "Refuser cet accès ?", texte: actif(d.membre) ? "La personne garde son compte." : "Le compte en attente sera supprimé.", ok: "Refuser" })) return; this.refuser(d); }
      compterDemandes(); refaire();
    });
  }
};

function compterDemandes() {
  const n = Demandes.aConfirmer().length;
  $("nav > a[href='#/membres']").textContent = n ? `Membres (${n})` : "Membres";
}

function pageInvitation(page, jeton) {
  if (!Invitations.ouvertes) { page.innerHTML = `<h2>Invitation</h2><p>Les invitations ne sont pas encore actives.</p><p><a href="#/cas">Retour aux cas</a></p>`; return; }
  const i = Invitations.tous()[jeton];
  if (!Invitations.valide(i)) { page.innerHTML = `<h2>Invitation</h2><p>Ce lien n'est plus valable. Demandes-en un nouveau à la personne qui te l'a envoyé.</p><p><a href="#/cas">Retour aux cas</a></p>`; return; }
  const g = i.groupe ? Invitations.groupe(i.groupe) : null, moi = Store.moi;
  const dedans = g && (g.membres.includes(moi) || g.createur === moi);
  const compte = !g || !actif(moi) ? "" : `<div class="carte"><h3>Déjà un compte</h3>${dedans ? `<p class="aide">${esc(Store.nom(moi))} fait déjà partie de ce groupe.</p>` :
    Demandes.de(moi, g.id) ? `<p class="aide">La demande de ${esc(Store.nom(moi))} attend la confirmation d'un membre du groupe.</p>` : `<button type="button" id="rejoindre">Demander à rejoindre avec le compte de ${esc(Store.nom(moi))}</button>`}</div>`;
  page.innerHTML = `<h2>Invitation</h2><p>Invitation à rejoindre ${g ? `le groupe <strong>${esc(g.nom)}</strong>` : "la communauté"}. Un membre confirmera ensuite ton accès.</p>` +
    `<form class="carte" id="compte"><h3>Créer un compte ${bulle("Maquette : indique ton prénom et une adresse. Aucun mot de passe n'est demandé, rien n'est envoyé et l'adresse n'est pas conservée. Le prénom se change ensuite dans ton profil.")}</h3>${champPseudo("")}<label>Adresse e-mail<input name="mail" type="email" autocomplete="off"></label>${champPresentation("")}<p class="erreur"></p><button class="principal">Créer mon compte</button></form>` + compte;
  surveillerPrenom($("#compte"));
  $("#compte").onsubmit = e => {
    e.preventDefault();
    if (!verifierPrenom(e.target)) return;
    const nom = e.target.pseudo.value.trim(), refus = /^\S+@\S+\.\S+$/.test(e.target.mail.value.trim()) ? "" : "Indique une adresse e-mail valide.";
    if (refus) { $("#compte .erreur").textContent = refus; return; }
    const id = uid();
    Store.db.membres.push({ id, nom, attente: true, invitePar: i.par, presentation: e.target.presentation.value.trim() }); Store.db.moi = id;
    Demandes.ajouter(id, i.groupe);
    Secret.ouverts.clear(); location.hash = "#/cas";
  };
  const rejoindre = $("#rejoindre");
  if (rejoindre) rejoindre.onclick = () => { Demandes.ajouter(moi, g.id); pageInvitation(page, jeton); };
}

function pageAttente(page) {
  page.innerHTML = `<h2>Compte créé</h2><div class="carte question"><p>Un membre doit confirmer ton accès avant que tu puisses voir les cas.</p></div>`;
}
