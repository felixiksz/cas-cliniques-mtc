"use strict";
/* les groupes vivent dans la base ; sans compte en ligne, sur l'appareil */
const Groupes = {
  async creer(nom, repere) {
    if (Base.connecte) return Base.faire(() => Base.rpc("creer_groupe", { nom, repere: repere || null }));
    Store.db.groupes.push({ id: uid(), nom, createur: Store.moi, membres: [Store.moi] }); Store.sauver();
  },
  async renommer(g, nom) {
    if (Base.connecte) return Base.faire(() => Base.table(`groupes?id=eq.${encodeURIComponent(g.id)}`, "PATCH", { nom }));
    g.nom = nom; Store.sauver();
  },
  async supprimer(g) {
    if (Base.connecte) return Base.faire(() => Base.table(`groupes?id=eq.${encodeURIComponent(g.id)}`, "DELETE"));
    Store.db.groupes.splice(Store.db.groupes.indexOf(g), 1); Store.sauver();
  },
  /* réservé à la personne qui a créé le groupe */
  async ajouter(g, membre) {
    if (Base.connecte) {
      try { return await Base.faire(() => Base.rpc("ajouter_au_groupe", { g: g.id, m: Store.membre(membre).uid })); }
      catch (e) { if (e.status !== 404) throw e; return toast("L'ajout direct n'est pas encore activé : préviens la développeuse."); }
    }
    g.membres.push(membre); Store.sauver();
  },
  /* retirer quelqu'un, ou quitter le groupe */
  async retirer(g, membre) {
    if (Base.connecte) return Base.faire(() => Base.table(`appartenances?groupe=eq.${encodeURIComponent(g.id)}&membre=eq.${Store.membre(membre).uid}`, "DELETE"));
    g.membres = g.membres.filter(x => x !== membre); Store.sauver();
  }
};

/* ses groupes, parmi ceux que l'on voit : la base ne montre à chacun que les groupes dont il fait partie */
const groupesDe = id => Store.db.groupes.filter(g => g.membres.includes(id));
const htmlGroupesDe = id => groupesDe(id).map(g => `<a class="etiquette" href="#/groupes">${esc(g.nom)}</a>`).join("");
/* une personne dans une liste : son nom, de quoi lui écrire, au besoin ses groupes, et ce qu'elle dit d'elle */
const ligneMembre = (m, avecGroupes) => `<div class="ligne-champ"><div class="rang entre"><span class="rang groupes-de"><strong>${esc(m.nom)}</strong>${avecGroupes === true ? htmlGroupesDe(m.id) : ""}</span>${Base.connecte && m.id !== Store.moi ? lienIco("ecrire", `Écrire à ${m.nom}`, `#/contact/${encodeURIComponent(m.id)}`) : ""}</div>${m.presentation ? `<p>${paragraphe(m.presentation)}</p>` : ""}</div>`;
/* les membres d'un groupe, repliés derrière leur nombre */
function htmlMembresGroupe(g) {
  const l = g.membres.map(id => Store.membre(id)).filter(Boolean).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return `<details class="membres-groupe"><summary>${l.length} membre${l.length > 1 ? "s" : ""}</summary>${l.map(ligneMembre).join("")}</details>`;
}

/* les membres confirmés qui ne sont pas encore du groupe */
function htmlAjoutMembre(g) {
  const l = membresActifs().filter(m => !g.membres.includes(m.id)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return l.length ? `<form class="rang ajout-membre" data-ajouter="${esc(g.id)}"><select name="membre" aria-label="Ajouter un membre à ${esc(g.nom)}" required><option value="">Ajouter un membre…</option>${l.map(m => `<option value="${esc(m.id)}">${esc(m.nom)}</option>`).join("")}</select><button class="discret">Ajouter</button></form>` : "";
}

function pageGroupes(page, editer) {
  const moi = Store.moi, miens = Store.db.groupes.filter(g => g.membres.includes(moi) || g.createur === moi), g = miens.find(x => x.id === editer && x.createur === moi && !x.aCreer);
  const lies = x => Modeles.liste.filter(m => m.groupe === x.id), refaire = () => pageGroupes(page, editer);
  const carte = x => {
    const actions = x.aCreer ? "" : x.createur === moi ? lienIco("modifier", "Modifier le groupe", `#/groupes/${x.id}`) + (lies(x).length ? "" : boutonIco("supprimer", "Supprimer le groupe", `data-x="${esc(x.id)}"`, "danger"))
      : boutonIco("retirer", "Quitter le groupe", `data-quitter="${esc(x.id)}"`, "danger");
    return `<div class="carte"><div class="rang entre"><strong>${esc(x.nom)}</strong>${actions ? `<span class="rang">${actions}</span>` : ""}</div>${htmlMembresGroupe(x)}${x.createur === moi && !x.aCreer ? htmlAjoutMembre(x) : ""}` +
      (lies(x).length ? `<p class="meta">Formulaires du groupe : ${lies(x).map(m => `<a href="#/formulaires/${m.id}">${esc(Modeles.actuel(m).nom)}</a>`).join(", ")}</p>` : "") +
      (x.aCreer ? `<p class="aide">Ce groupe n'existe encore que sur cet appareil.</p><button type="button" class="ajout" data-en-ligne="${esc(x.id)}">Créer ce groupe en ligne</button>` : Invitations.html(x.id)) + `</div>`;
  };
  page.innerHTML = `<h2>Groupes ${bulle("Un groupe permet d'ouvrir un cas à plusieurs personnes d'un seul geste. On y entre par son lien d'invitation, puis un de ses membres confirme. La personne qui l'a créé peut aussi y ajouter directement un membre.")}</h2>` + Demandes.html() +
    (miens.map(carte).join("") || `<p class="aide">Tu ne fais encore partie d'aucun groupe.</p>`) +
    `<form class="carte" id="g"><h3>${g ? "Modifier le groupe" : "Nouveau groupe"}</h3><label>Nom<input name="nom" maxlength="80" value="${esc(g ? g.nom : "")}"></label>` +
    (g ? g.membres.filter(m => m !== moi).map(m => `<div class="rang entre"><span>${esc(Store.nom(m))}</span>${boutonIco("retirer", `Retirer ${Store.nom(m)} du groupe`, `data-retirer="${esc(m)}"`, "danger")}</div>`).join("") : "") +
    `<p class="erreur" aria-live="polite"></p><button class="principal">${g ? "Enregistrer" : "Créer le groupe"}</button></form>`;
  envoi($("#g"), async f => {
    const nom = f.nom.value.trim();
    if (!nom) return "Donne un nom au groupe.";
    if (g) { await Groupes.renommer(g, nom); location.hash = "#/groupes"; }
    else { await Groupes.creer(nom); pageGroupes(page); }
  });
  Invitations.brancher(page, refaire);
  Demandes.brancher(page, refaire);
  $$("[data-ajouter]", page).forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    const membre = f.membre.value, bouton = f.querySelector("button");
    if (!membre) return;
    bouton.disabled = true;
    await tenter(() => Groupes.ajouter(Invitations.groupe(f.dataset.ajouter), membre));
    refaire();
  });
  const agir = (attribut, action) => $$(`[${attribut}]`, page).forEach(b => b.onclick = async () => { await tenter(() => action(b.getAttribute(attribut))); refaire(); });
  agir("data-en-ligne", id => Groupes.creer(Invitations.groupe(id).nom, id));
  agir("data-x", async id => { if (await demander({ titre: "Supprimer ce groupe ?", texte: "Ses membres ne verront plus les cas qui leur étaient ouverts par ce groupe.", ok: "Supprimer" })) await Groupes.supprimer(Invitations.groupe(id)); });
  agir("data-quitter", async id => { if (await demander({ titre: "Quitter ce groupe ?", texte: "Il faudra une nouvelle invitation pour y revenir.", ok: "Quitter" })) await Groupes.retirer(Invitations.groupe(id), moi); });
  agir("data-retirer", async m => { if (await demander({ titre: `Retirer ${Store.nom(m)} du groupe ?`, ok: "Retirer" })) await Groupes.retirer(g, m); });
}

function pageMembres(page) {
  page.innerHTML = `<h2>Membres ${bulle("On entre sur invitation, puis un membre confirme l'accès. Chaque membre peut inviter, sans limite de nombre. Sous chaque nom : les groupes de cette personne dont tu fais aussi partie.")}</h2>` + Demandes.html() +
    `<div class="carte" id="inviter"><h3>Inviter quelqu'un ${bulle(`Un lien d'invitation permet de créer un compte. Pour inviter dans un groupe, passe par <a href="#/groupes">Groupes</a>.`)}</h3>${Invitations.html(null)}</div>` +
    Vues.barre("membres", ["detail", "compact", "mosaique"]) + `<div class="carte liste vue-${Vues.mode("membres", ["detail", "compact", "mosaique"])}">${membresActifs().map(m => ligneMembre(m, true)).join("")}</div>`;
  Vues.brancher(page, "membres", () => pageMembres(page));
  Invitations.brancher(page, () => pageMembres(page));
  Demandes.brancher(page, () => pageMembres(page));
}

/* Champs se range sous Formulaires, Groupes sous Membres */
const SOUS_MENUS = { formulaires: [["formulaires", "Formulaires de saisie"], ["champs", "Champs"]], membres: [["membres", "Membres"], ["groupes", "Groupes"], ["profil", "Mon profil et mon affichage", "profil"]] };
const RANGEMENT = { champs: "formulaires", groupes: "membres", profil: "membres", invitation: "membres" };
const SECTIONS = ["formulaires", "membres", "recherche", "comparer", "contact"];
function menus(page0) {
  const section = RANGEMENT[page0] || (SECTIONS.includes(page0) ? page0 : "cas");
  $$("nav > a, .icones a").forEach(a => a.classList.toggle("actif", a.getAttribute("href") === "#/" + section));
  const z = $("#sous-menu"), liens = actif(Store.moi) && page0 !== "invitation" ? SOUS_MENUS[section] : null;
  z.hidden = !liens;
  /* un troisième terme : l'entrée n'est qu'une icône, son nom reste lu et affiché au survol */
  z.innerHTML = (liens || []).map(([k, n, icone]) => {
    const classes = [icone && "rond", k === page0 && "actif"].filter(Boolean).join(" ");
    return `<a href="#/${k}"${classes ? ` class="${classes}"` : ""}${k === page0 ? ` aria-current="page"` : ""}${icone ? ` aria-label="${n}" title="${n}"` : ""}>${icone ? ico(icone) : n}</a>`;
  }).join("");
}

function router() {
  /* des séances lues mais pas enregistrées : elles s'oublient dès qu'on quitte leur page */
  if (!/^#\/nouveau/.test(location.hash)) Import.lot = null;
  const page = $("#page"), p = location.hash.replace(/^#\/?/, "").split("/");
  /* une fois la base ouverte, on n'entre plus sans se connecter */
  const dehors = Base.ouverte && !Base.connecte;
  $$("dialog[open]").forEach(d => d.close());
  document.body.classList.remove("large");
  document.body.classList.toggle("dehors", dehors);
  $(".demo").hidden = Partage.actif;
  $(".demo").textContent = Base.connecte ? "Comptes et groupes sont partagés. Les cas restent pour l'instant sur cet appareil." : "Rien n'est encore partagé : ce que tu saisis reste sur cet appareil.";
  Style.habiller();
  menus(p[0]);
  compterDemandes();
  Contact.compter();
  Comparer.compter();
  if (p[0] === "invitation") pageInvitation(page, p[1]);
  else if (dehors) pageConnexion(page);
  else if (p[0] === "contact") pageContact(page, p[1] && decodeURIComponent(p[1]));
  else if (!actif(Store.moi)) pageAttente(page);
  else if (p[0] === "recherche") pageRecherche(page);
  else if (p[0] === "prise-en-main") pagePriseEnMain(page);
  else if (p[0] === "comparer") pageComparer(page);
  else if (p[0] === "profil") pageProfil(page);
  else if (p[0] === "formulaires") p[1] ? pageUnFormulaire(page, p[1], p[2] === "modifier") : pageFormulaires(page);
  else if (p[0] === "champs") pageChamps(page);
  else if (p[0] === "groupes") pageGroupes(page, p[1]);
  else if (p[0] === "membres") pageMembres(page);
  else if (p[0] === "importer") pageImporter(page, p[1], p[2]);
  else if (p[0] === "nouveau") pageFormulaire(page, undefined, p[1]);
  else if (p[0] === "cas" && p[1]) p[2] === "modifier" ? pageFormulaire(page, p[1]) : p[2] === "seance" ? pageSeance(page, p[1], p[3], p[4] === "copie") : pageDetail(page, p[1]);
  else {
    pageCas(page);
    if (Coffre.aActiver) page.insertAdjacentHTML("afterbegin", `<p class="carte question"><a href="#/contact">Activer le chiffrement sur cet appareil</a> pour lire ${Partage.actif ? "les cas et les messages" : "les messages"} : ton mot de passe te sera demandé une fois.</p>`);
  }
  window.scrollTo(0, 0);
  pageTouchee = false;
  Surligne.suivre();
  Bionique.suivre();
}

/* redessiner sous les doigts de quelqu'un ferait perdre ce qui s'écrit : dès qu'on s'est servi de la page, on la laisse */
let pageTouchee = false;
for (const type of ["click", "input", "change"]) document.addEventListener(type, e => { if (e.target.closest && e.target.closest("#page")) pageTouchee = true; }, true);
const saisieEnCours = () => pageTouchee || !!$("dialog[open]") || /^#\/(nouveau|importer|formulaires\/|cas\/[^/]+\/(seance|modifier))/.test(location.hash) ||
  $$("#page input:not([type=checkbox], [type=radio]), #page textarea").some(c => c.value !== c.defaultValue);
/* interroger la base sans faire attendre : la page n'est redessinée que si quelque chose a changé */
async function actualiser(demande) {
  const entree = () => `${Base.connecte} ${Base.ouverte}`, avant = entree(), vu = Base.empreinte(), connue = !Base.connecte || Base.connue;
  await demande();
  Style.reprendre();
  if (connue && avant === entree() && (vu === Base.empreinte() || saisieEnCours())) return;
  const hauteur = window.scrollY;
  router();
  window.scrollTo(0, hauteur);
}

/* avant le premier affichage : le dernier style utilisé dans ce navigateur */
Style.habiller();

(async () => {
  await Modeles.charger();
  Store.charger(Modeles.proprietaire || { id: "invite", nom: "Invité" });
  Store.completer(Modeles);
  Base.preparer();
  /* les cas en ligne déjà reçus s'ouvrent avant le premier affichage */
  if (Base.connecte) await Partage.reprendre().catch(e => console.error(e));
  if (!Base.ouverte) Essais.poser();
  Style.reprendre();
  window.addEventListener("hashchange", () => {
    router();
    /* en changeant de page, on redemande à la base ce qui a pu bouger ; plus volontiers du côté des messages */
    if (Base.connecte && Date.now() - Base.lu > (location.hash.startsWith("#/contact") ? 5000 : 30000)) actualiser(() => Base.rafraichir().catch(() => {}));
  });
  /* la page s'affiche tout de suite, sauf à la toute première connexion d'un appareil */
  if (!Base.connecte || Base.connue) router();
  await actualiser(() => Base.demarrer());
  Notifs.entretenir().catch(e => console.error(e));
})();

/* ---------- la goutte, en bas : une petite fenêtre, puis PayPal dans un nouvel onglet ; rien ne s'ouvre tout seul ---------- */
const SOUTIEN = "https://paypal.me/emesepap1";
function soutenir() {
  const d = $("#dlg");
  const montant = (texte, suite = "") => `<a class="bouton" href="${SOUTIEN}${suite}" target="_blank" rel="noopener">${texte}</a>`;
  d.innerHTML = `<h2>Soutenir la développeuse</h2><p>J'ai conçu ce site dans un esprit d'entraide. Toute contribution est bienvenue et me permettra de nourrir mon sang pendant le développement d'autres outils.</p>` +
    `<div class="rang montants">${[3, 5, 10].map(n => montant(`${n}&nbsp;€`, `/${n}EUR`)).join("")}${montant("Montant libre")}<button type="button" class="discret" data-non>Non, désolé</button></div>`;
  d.oncancel = null;
  $("[data-non]", d).onclick = () => d.close();
  $$("a", d).forEach(a => a.onclick = () => setTimeout(() => d.close()));
  d.showModal();
}
$(".icones .goutte").onclick = e => { e.preventDefault(); soutenir(); };

/* ---------- le numéro de version, en haut : celui de la première ligne de js/versions.js ; le toucher détaille les changements ---------- */
const VERSION_EN_COURS = VERSIONS[0];
$("#version").textContent = VERSION_EN_COURS.n;
$("#version").onclick = () => {
  const d = $("#dlg"), jour = s => new Date(s + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  d.innerHTML = `<h2>Ce qui a changé</h2><div class="defile">${VERSIONS.map(v => `<h3>Version ${esc(v.n)} <small>${jour(v.date)}</small></h3><ul>${v.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>`).join("")}</div>` +
    `<div class="rang fin"><button type="button" class="principal" data-non>Fermer</button></div>`;
  d.oncancel = null;
  $("[data-non]", d).onclick = () => d.close();
  d.showModal();
};
