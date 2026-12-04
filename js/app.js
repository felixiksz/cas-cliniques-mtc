"use strict";
function pageGroupes(page, editer) {
  const moi = Store.moi, miens = Store.db.groupes.filter(g => g.membres.includes(moi) || g.createur === moi), g = miens.find(x => x.id === editer && x.createur === moi);
  page.innerHTML = `<h2>Groupes ${bulle("Un groupe permet d'ouvrir un cas à plusieurs personnes d'un seul geste. Chaque membre d'un groupe peut y inviter et confirmer un accès.")}</h2>` +
    (miens.map(x => `<div class="carte"><div class="rang entre"><strong>${esc(x.nom)}</strong>${x.createur === moi ? `<span class="rang"><a class="bouton" href="#/groupes/${x.id}">Modifier</a>${Modeles.liste.some(m => m.groupe === x.id) ? "" : `<button class="danger" data-x="${x.id}">Supprimer</button>`}</span>` : ""}</div><p class="meta">${x.membres.map(m => esc(Store.nom(m))).join(", ")}</p>${Modeles.liste.some(m => m.groupe === x.id) ? `<p class="meta">Formulaires du groupe : ${Modeles.liste.filter(m => m.groupe === x.id).map(m => `<a href="#/formulaires/${m.id}">${esc(Modeles.actuel(m).nom)}</a>`).join(", ")}</p>` : ""}${Invitations.html(x.id)}</div>`).join("") || `<p class="aide">Aucun groupe pour toi.</p>`) +
    `<form class="carte" id="g"><h3>${g ? "Modifier le groupe" : "Nouveau groupe"}</h3><label>Nom<input name="nom" value="${esc(g ? g.nom : "")}"></label>` +
    membresActifs().map(m => `<label class="case"><input type="checkbox" name="m" value="${m.id}"${(g ? g.membres.includes(m.id) : m.id === moi) ? " checked" : ""}> ${esc(m.nom)}</label>`).join("") +
    `<p class="erreur"></p><button class="principal">${g ? "Enregistrer" : "Créer le groupe"}</button></form>`;
  $("#g").onsubmit = e => {
    e.preventDefault();
    const nom = e.target.nom.value.trim(), membres = $$("[name=m]:checked", e.target).map(x => x.value);
    if (!nom || !membres.length) { $("#g .erreur").textContent = "Donne un nom et choisis au moins une personne."; return; }
    if (g) Object.assign(g, { nom, membres }); else Store.db.groupes.push({ id: uid(), nom, createur: moi, membres });
    Store.sauver();
    if (g) location.hash = "#/groupes"; else pageGroupes(page);
  };
  Invitations.brancher(page, () => pageGroupes(page, editer));
  $$("[data-x]", page).forEach(b => b.onclick = async () => {
    if (!await demander({ titre: "Supprimer ce groupe ?", texte: "Les cas ouverts à ce groupe ne le seront plus pour ses membres.", ok: "Supprimer" })) return;
    Store.db.groupes = Store.db.groupes.filter(x => x.id !== b.dataset.x); Store.sauver(); pageGroupes(page);
  });
}

function pageMembres(page) {
  page.innerHTML = `<h2>Membres ${bulle("On entre sur invitation, puis un membre confirme l'accès. Chaque membre peut inviter, sans limite de nombre.")}</h2>` + Demandes.html() +
    `<div class="carte"><h3>Inviter quelqu'un ${bulle(`Ce lien permet de créer un compte. Pour inviter dans un groupe, passe par <a href="#/groupes">Groupes</a>.`)}</h3>${Invitations.html(null)}</div>` +
    `<div class="carte">${membresActifs().map(m => `<div class="ligne-champ"><strong>${esc(m.nom)}</strong>${m.presentation ? `<p>${paragraphe(m.presentation)}</p>` : ""}</div>`).join("")}</div>`;
  Invitations.brancher(page, () => pageMembres(page));
  Demandes.brancher(page, () => pageMembres(page));
}

/* Champs se range sous Formulaires, Groupes sous Membres */
const SOUS_MENUS = { formulaires: [["formulaires", "Formulaires de saisie"], ["champs", "Champs partagés"]], membres: [["membres", "Membres"], ["groupes", "Groupes"], ["profil", "Mon profil et mon style"]] };
const RANGEMENT = { champs: "formulaires", groupes: "membres", profil: "membres", invitation: "membres" };
const SECTIONS = ["syndromes", "formulaires", "membres", "recherche", "comparer", "contact"];
function menus(page0) {
  const section = RANGEMENT[page0] || (SECTIONS.includes(page0) ? page0 : "cas");
  $$("nav > a, .icones a").forEach(a => a.classList.toggle("actif", a.getAttribute("href") === "#/" + section));
  const z = $("#sous-menu"), liens = actif(Store.moi) && page0 !== "invitation" ? SOUS_MENUS[section] : null;
  z.hidden = !liens;
  z.innerHTML = (liens || []).map(([k, n]) => `<a href="#/${k}"${k === page0 ? ` class="actif" aria-current="page"` : ""}>${n}</a>`).join("");
}

function router() {
  const page = $("#page"), p = location.hash.replace(/^#\/?/, "").split("/");
  $$("dialog[open]").forEach(d => d.close());
  document.body.classList.remove("large");
  Style.habiller();
  menus(p[0]);
  compterDemandes();
  Contact.compter();
  Comparer.compter();
  if (p[0] === "contact") pageContact(page);
  else if (!actif(Store.moi) && p[0] !== "invitation") pageAttente(page);
  else if (p[0] === "recherche") pageRecherche(page);
  else if (p[0] === "comparer") pageComparer(page);
  else if (p[0] === "profil") pageProfil(page);
  else if (p[0] === "syndromes") p[1] ? Syndromes.pageFiche(page, p.slice(1).join("/")) : Syndromes.pageListe(page);
  else if (p[0] === "formulaires") p[1] ? pageUnFormulaire(page, p[1]) : pageFormulaires(page);
  else if (p[0] === "champs") pageChamps(page);
  else if (p[0] === "groupes") pageGroupes(page, p[1]);
  else if (p[0] === "membres") pageMembres(page);
  else if (p[0] === "invitation") pageInvitation(page, p[1]);
  else if (p[0] === "nouveau") pageFormulaire(page, undefined, p[1]);
  else if (p[0] === "cas" && p[1]) p[2] === "modifier" ? pageFormulaire(page, p[1]) : p[2] === "seance" ? pageSeance(page, p[1], p[3]) : pageDetail(page, p[1]);
  else pageCas(page);
  window.scrollTo(0, 0);
}

function remplirPersonnes() {
  $("#moi").innerHTML = Store.db.membres.map(m => `<option value="${m.id}"${m.id === Store.moi ? " selected" : ""}>${esc(m.nom)}${m.attente ? " (en attente)" : ""}</option>`).join("");
}

/* avant le premier affichage : le dernier style utilisé dans ce navigateur */
Style.habiller();

(async () => {
  Store.charger();
  await Promise.all([Syndromes.charger(), Modeles.charger()]);
  Store.completer(Modeles);
  Style.reprendre();
  remplirPersonnes();
  $("#moi").onchange = e => { Store.db.moi = e.target.value; Store.sauver(); Secret.ouverts.clear(); router(); };
  $("#raz").onclick = async () => { if (await demander({ titre: "Réinitialiser le prototype ?", texte: "Tout ce que tu as saisi dans ce prototype sera effacé.", ok: "Réinitialiser" })) Store.raz(); };
  window.addEventListener("hashchange", router);
  router();
})();
