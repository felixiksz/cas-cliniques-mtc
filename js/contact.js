"use strict";
/* L'enveloppe : des messages privés entre membres, et avec la développeuse, sans qu'aucune adresse soit montrée. Ils
   vivent dans la base (supabase/005_messages.sql). */
const Contact = {
  developpeuse() { const m = Store.membre(Store.moi); return Base.connecte ? !!(m && m.developpeuse) : Store.moi === (Modeles.proprietaire || {}).id; },
  tous() { return Base.connecte ? Store.db.courrier || [] : []; },
  /* un compte en attente ne connaît pas encore les membres : ce qui ne vient d'aucun d'eux vient de la développeuse */
  avec(m) { const autre = m.de === Store.moi ? m.a : m.de; return Store.membre(autre) ? autre : "dev"; },
  nom(qui) {
    const m = Store.membre(qui);
    return !m ? (qui === "dev" ? "La développeuse" : "Membre parti") : m.developpeuse ? `${m.nom} (développeuse)` : m.nom;
  },
  /* à qui l'on peut écrire : la développeuse en tête ; avant d'être confirmé, elle seule */
  destinataires() {
    if (!actif(Store.moi)) return ["dev"];
    return membresActifs().filter(m => m.id !== Store.moi).sort((a, b) => !!b.developpeuse - !!a.developpeuse || a.nom.localeCompare(b.nom, "fr")).map(m => m.id);
  },
  nonLus() { return this.tous().filter(m => m.a === Store.moi && !m.lu).length + Oublis.tous().length; },
  compter() {
    const n = this.nonLus(), z = $(".icones .non-lus");
    z.textContent = n; z.hidden = !n;
    z.parentElement.setAttribute("aria-label", n ? `Messages, ${n} non lu${n > 1 ? "s" : ""}` : "Messages");
  }
};

/* « Mot de passe oublié ? » : les demandes arrivent à la développeuse seule. Elle remplace le mot de passe elle-même
   dans Supabase (le site n'en a pas le droit), puis écrit à la personne depuis sa messagerie. */
const Oublis = {
  EDITEUR: "https://supabase.com/dashboard/project/yfscarbdpvbeqadloqbt/sql/new",
  tous() { return Base.connecte && Contact.developpeuse() ? Store.db.oublis || [] : []; },
  /* le même tant que la demande est là : la commande et l'e-mail doivent concorder. Sans lettres ni chiffres qu'on confond. */
  provisoire(membre) {
    const p = Store.db.provisoires = Store.db.provisoires || {};
    if (!p[membre]) {
      const signes = "abcdefghjkmnpqrstuvwx23456789";
      p[membre] = [...crypto.getRandomValues(new Uint32Array(12))].map((n, i) => (i && !(i % 4) ? "-" : "") + signes[n % signes.length]).join("");
      Store.sauver();
    }
    return p[membre];
  },
  /* désigne le compte par son identifiant : rien de ce qu'une personne a saisi n'entre dans la commande */
  commande(membre) { return `update auth.users\nset encrypted_password = extensions.crypt('${this.provisoire(membre)}', extensions.gen_salt('bf')), updated_at = now()\nwhere id = '${membre.replace(/[^0-9a-f-]/gi, "")}'\nreturning email;`; },
  courriel(o) {
    const texte = `Bonjour ${o.prenom},\n\nVoici un mot de passe provisoire pour Cas cliniques : ${this.provisoire(o.membre)}\nAprès la connexion, change-le dans « Mon profil ».\n\n${location.origin}${location.pathname}`;
    return `mailto:${encodeURIComponent(o.adresse).replace("%40", "@")}?subject=${encodeURIComponent("Cas cliniques : mot de passe provisoire")}&body=${encodeURIComponent(texte)}`;
  },
  html() {
    const l = this.tous();
    if (!l.length) return "";
    return `<h3>Mots de passe oubliés ${bulle("N'envoie le mot de passe provisoire qu'à l'adresse affichée. Si une demande te paraît suspecte, retire-la sans rien faire.")}</h3>` +
      l.map(o => `<div class="carte question"><p class="meta"><strong>${esc(o.prenom)}</strong> · ${quand(o.date)}</p><p>${esc(o.adresse)}</p>` +
        `<ol class="etapes"><li><button type="button" data-copier="${esc(o.membre)}">Copier la commande</button><details><summary>Voir la commande</summary><textarea readonly rows="6" aria-label="Commande à coller dans Supabase">${esc(this.commande(o.membre))}</textarea></details></li>` +
        `<li><a class="bouton" href="${this.EDITEUR}" target="_blank" rel="noopener">Ouvrir le SQL Editor ↗</a><p class="aide">Colle la commande, clique sur « Run » : le résultat doit afficher cette adresse.</p></li>` +
        `<li><a class="bouton" href="${esc(this.courriel(o))}">Préparer l'e-mail</a></li>` +
        `<li><button type="button" data-retirer-oubli="${esc(o.membre)}">Retirer la demande</button></li></ol></div>`).join("");
  },
  brancher(zone, refaire) {
    $$("[data-copier]", zone).forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(this.commande(b.dataset.copier)); toast("Commande copiée."); }
      catch (e) { const d = b.parentElement.querySelector("details"); d.open = true; $("textarea", d).select(); }
    });
    $$("[data-retirer-oubli]", zone).forEach(b => b.onclick = async () => {
      if (!await demander({ titre: "Retirer cette demande ?", texte: "À faire une fois l'e-mail envoyé, ou pour écarter la demande.", ok: "Retirer" })) return;
      if (await tenter(() => Base.faire(() => Base.rpc("retirer_oubli", { m: b.dataset.retirerOubli })))) refaire();
    });
  }
};

const aideMessages = () => bulle("Messages chiffrés de bout en bout : seuls toi et la personne à qui tu écris pouvez les lire. Si tu oublies ton mot de passe, les anciens sont perdus. Pas de notification : les nouveaux apparaissent quand tu ouvres le site. N'écris rien sur les personnes soignées.");

/* ce qu'on peut montrer d'un message une fois déchiffré */
const clairDe = m => { const c = Coffre.clairs.get(m.id) || {}; return c.perdu ? "Illisible : ce message date d'avant ta réinitialisation." : c.texte || "…"; };
const dAvant = m => (Coffre.clairs.get(m.id) || {}).avant;

/* l'appareil n'a pas encore la clé : le mot de passe, une fois */
function pageActivation(page, refaire) {
  page.innerHTML = `<h2>${Partage.actif ? "Cas et messages" : "Messages"} ${aideMessages()}</h2>${Oublis.html()}<form class="carte question" id="activer" novalidate><h3>Activer sur cet appareil</h3><p>${Partage.actif ? "Les cas et les messages sont chiffrés" : "Les messages sont chiffrés"}. Pour les lire et en écrire ici, entre ton mot de passe une fois.</p><p class="alerte">${RAPPEL_PASSE}</p>` +
    `<label>Ton mot de passe<input name="passe" type="password" autocomplete="current-password"></label>` +
    `<div id="perdu" hidden><label>Ancien mot de passe, si tu t'en souviens<input name="ancien" type="password" autocomplete="off"></label><p><button type="button" class="danger" id="repartir">Repartir sans les anciens messages</button></p></div>` +
    `<p class="erreur" aria-live="polite"></p><button class="principal">Activer</button></form>`;
  const form = $("#activer");
  envoi(form, async f => {
    const passe = f.passe.value, ancien = f.ancien.value;
    if (!passe) return "Indique ton mot de passe.";
    await Base.verifier(passe);
    if (await (ancien ? Coffre.retrouver(ancien, passe) : Coffre.ouvrir(passe)) === "ouvert") { await Base.rafraichir().catch(() => {}); return refaire(); }
    $("#perdu").hidden = false;
    return ancien ? "Cet ancien mot de passe n'ouvre pas tes messages." : "Tes messages sont protégés par un autre mot de passe, sans doute ton ancien. Saisis-le ci-dessus, ou repars sans les anciens messages.";
  });
  $("#repartir").onclick = async () => {
    const passe = form.passe.value;
    if (!passe) { $(".erreur", form).textContent = "Indique ton mot de passe actuel."; return; }
    if (!await demander({ titre: "Repartir à neuf ?", texte: "Les messages reçus et envoyés jusqu'ici ne seront plus lisibles pour toi. Les cas se rouvriront quand un autre membre qui y a accès passera sur le site ; un cas que personne d'autre ne pouvait ouvrir sera perdu.", ok: "Réinitialiser" })) return;
    if (await tenter(async () => { await Base.verifier(passe); await Coffre.creer(passe); await Base.rafraichir(); })) refaire();
  };
  Oublis.brancher(page, refaire);
}

async function pageContact(page, qui) {
  if (!Base.connecte) { page.innerHTML = `<h2>Messages</h2><p class="aide">Les messages demandent un compte en ligne.</p>`; return; }
  const adresse = location.hash, parti = () => location.hash !== adresse;
  const refaire = () => { Contact.compter(); pageContact(page, qui); };
  const actifs = Store.db.courrierActif !== false && Store.db.chiffrement !== false;
  if (actifs) {
    const pret = await Coffre.pret();
    if (parti()) return;
    if (!pret) return pageActivation(page, refaire);
    await Coffre.lire(Contact.tous());
    await Coffre.chiffrerAnciens(Contact.tous());
    if (parti()) return;
  }
  if (!actifs) {
    page.innerHTML = `<h2>Messages</h2>${Oublis.html()}<p class="aide">Les messages ne sont pas encore activés.</p>`;
  } else if (qui) return pageConversation(page, qui, refaire);
  else {
    const fils = new Map();
    for (const m of Contact.tous()) { const k = Contact.avec(m); fils.set(k, [...(fils.get(k) || []), m]); }
    const liste = [...fils].sort(([, a], [, b]) => b[b.length - 1].date - a[a.length - 1].date).map(([k, l]) => {
      const dernier = l[l.length - 1], neufs = l.filter(m => m.a === Store.moi && !m.lu).length;
      return `<a class="carte fil${neufs ? " question" : ""}" href="#/contact/${encodeURIComponent(k)}"><span class="rang entre"><strong>${esc(Contact.nom(k))}</strong>${neufs ? `<span class="badge type">${neufs} non lu${neufs > 1 ? "s" : ""}</span>` : ""}</span>` +
        `<span class="extrait">${dernier.de === Store.moi ? "Moi : " : ""}${esc(clairDe(dernier).length > 90 ? clairDe(dernier).slice(0, 90) + "…" : clairDe(dernier))}</span><small>${quand(dernier.date)}</small></a>`;
    }).join("");
    const dest = Contact.destinataires();
    page.innerHTML = `<h2>Messages ${aideMessages()}</h2>` + Oublis.html() +
      (dest.length ? `<div class="carte"><label>Écrire à<select id="a-qui"><option value="">Choisir une personne</option>${dest.map(k => `<option value="${esc(k)}">${esc(Contact.nom(k))}</option>`).join("")}</select></label></div>` : "") +
      (liste || `<p class="aide">Aucun message.</p>`) + (Notifs.possible && !Notifs.choix ? `<p><a href="#/profil">Recevoir une notification pour un nouveau message</a></p>` : "") + `<p class="aide">${RAPPEL_PASSE}</p>`;
    if ($("#a-qui")) $("#a-qui").onchange = e => { if (e.target.value) location.hash = "#/contact/" + encodeURIComponent(e.target.value); };
  }
  Oublis.brancher(page, refaire);
}

function pageConversation(page, qui, refaire) {
  const fil = Contact.tous().filter(m => Contact.avec(m) === qui), peut = Contact.destinataires().includes(qui);
  if (!fil.length && !peut) { location.hash = "#/contact"; return; }
  page.innerHTML = `<p><a href="#/contact">‹ Messages</a></p><h2>${esc(Contact.nom(qui))} ${aideMessages()}</h2>` +
    fil.map(m => `<div class="com${m.de === Store.moi ? " mien" : ""}"><p class="meta"><strong>${m.de === Store.moi ? "Moi" : esc(Contact.nom(qui))}</strong> · ${quand(m.date)}${m.a === Store.moi && !m.lu ? " · nouveau" : ""}${dAvant(m) ? " · envoyé avant le chiffrement" : ""}</p><p>${paragraphe(clairDe(m))}</p>` +
      `<div class="rang fin">${boutonIco("supprimer", "Supprimer ce message de mon côté", `data-effacer="${esc(m.id)}"`, "danger")}</div></div>`).join("") +
    (peut ? `<form class="carte" id="message"><textarea name="t" rows="4" maxlength="2000" placeholder="Ton message" aria-label="Ton message"></textarea><p class="erreur" aria-live="polite"></p><button class="principal">Envoyer</button></form>` : `<p class="aide">On ne peut plus écrire à cette personne.</p>`);
  if (peut) envoi($("#message"), async f => {
    const message = f.t.value.trim();
    if (!message) return "Écris ton message d'abord.";
    const membre = Store.membre(qui), cle = await Coffre.cleDe(qui);
    if (!cle) return "Cette personne ne peut pas encore recevoir de message : elle doit d'abord ouvrir « Messages » et activer le chiffrement.";
    const scelle = await Coffre.sceller(cle, message);
    await Base.faire(() => Base.rpc("ecrire", { destinataire: membre ? membre.uid : null, message: scelle }));
    toast("Message envoyé."); refaire();
  });
  $$("[data-effacer]", page).forEach(b => b.onclick = async () => {
    if (!await demander({ titre: "Supprimer ce message ?", texte: "Il disparaît de ton côté ; l'autre personne le garde.", ok: "Supprimer" })) return;
    if (await tenter(() => Base.faire(() => Base.rpc("effacer_message", { m: b.dataset.effacer })))) refaire();
  });
  /* ouvrir la conversation, c'est la lire */
  const neuf = fil.find(m => m.a === Store.moi && !m.lu);
  if (neuf) Base.rpc("lire_messages", { de_qui: (Store.membre(neuf.de) || {}).uid || neuf.de })
    .then(() => { fil.forEach(m => { if (m.a === Store.moi) m.lu = true; }); Store.sauver(); Contact.compter(); }, () => {});
}
