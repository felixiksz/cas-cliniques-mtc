"use strict";
/* La prise en main : une visite sur les vrais écrans. Chaque étape ouvre la page, met en lumière ce dont elle parle et
   l'explique ; la page reste utilisable. Où l'on en est se retient sur l'appareil. */
const Tuto = {
  get etat() { return (Store.db.tuto || {})[Store.moi] || { etape: 0, fini: false }; },
  noter(changement) { const db = Store.db; (db.tuto = db.tuto || {})[Store.moi] = { ...this.etat, ...changement }; Store.sauver(); },

  /* page : où se passe l'étape ; cible : ce qui est mis en lumière (le premier sélecteur qui trouve quelque chose) */
  etapes() {
    const essais = casVisibles().filter(estEssai), essai = essais.find(c => c.id === "essai-suivi-simple") || essais[0];
    const cas = essai ? `#/cas/${essai.id}` : "";
    /* sur un petit écran, le panneau épinglé ouvert cacherait la suite */
    const panneau = ouvert => () => { const d = $("#page .epingle"); if (d && innerWidth < 760) d.open = ouvert; else if (d && ouvert) d.open = true; };
    return [
      Coffre.aActiver && { page: "#/cas", cible: ["#page a[href='#/contact']"], titre: "Active le chiffrement",
        texte: "Les cas et les messages sont chiffrés. Touche ce lien et entre ton mot de passe une fois, puis reprends la visite." },
      { page: "#/cas", cible: ["#page .salons"], titre: "Les salons",
        texte: "Le salon ouvert reçoit les cas ouverts à tout le monde. Chacun de tes groupes a le sien, et « Mes cas » rassemble ce que tu as déposé." },
      !essai && { page: "#/cas", cible: ["#page .salons"], titre: "Les cas d'essai",
        texte: "Tu as supprimé les cas d'essai. Fais-les revenir pour la suite de la visite, ou continue sans eux.", revenir: true },
      essai && { page: "#/cas", cible: [`#page a.cas[href="${cas}"]`, "#page .salons"], titre: "Ouvre un cas",
        texte: "Voici un cas d'essai, inventé. Touche-le, ou « Suivant »." },
      essai && { page: cas, cible: ["#page .epingle"], avant: panneau(true), titre: "Informations épinglées",
        texte: "Le terrain et les champs épinglés restent ici pendant la lecture. Sur téléphone, touche le bandeau pour l'ouvrir ou le replier. Au-dessus, en jaune, la demande d'aide reste elle aussi sous les yeux." },
      essai && essai.contenu && essai.contenu.seances.length > 1 && { page: cas, cible: ["#page [aria-label='Affichage des séances']"], avant: panneau(false), titre: "Suivre l'évolution",
        texte: "« Évolution » met les séances côte à côte, champ par champ. « Séance par séance » les montre une à une." },
      essai && { page: cas, cible: ["#seances [data-cible]"], avant: panneau(false), titre: "Commenter et épingler un champ",
        texte: `À côté d'un champ, ${ico("commenter")} le commente et ${ico("epingler")} le garde dans les informations épinglées. Sur le cas d'une autre personne, ton choix ne change que ton affichage.` },
      essai && { page: cas, cible: ["#hypothese", "#page .propositions", "#commenter"], avant: panneau(false), titre: "Ton avis avant de voir le diagnostic",
        texte: "Écris ton avis, puis touche « Donner mon avis et voir » : le diagnostic et le traitement apparaissent, avec les propositions de diag. Sur un cas d'essai, « Masquer à nouveau » permet de recommencer." },
      essai && { page: cas, cible: ["#commenter"], titre: "Commentaires",
        texte: "Choisis le champ visé, ou le cas en général. Tu peux joindre une photo ou une note vocale ; le stockage réservé aux photos et notes vocales est limité." },
      essai && { page: cas, cible: ["#page .actions-cas"], avant: panneau(false), titre: "Les boutons du cas",
        texte: `Le statut (avis demandé, en suivi, clos), puis ${ico("lien")} copier le lien, ${ico("comparer")} comparer, ${ico("modifier")} modifier, ${ico("archiver")} archiver dans un fichier. « + Ajouter une séance », en bas du cas, avant les commentaires, sert à poursuivre le suivi.` },
      essai && { page: cas, cible: ["#supprimer"], avant: panneau(false), titre: "Supprimer un cas d'essai",
        texte: `${ico("supprimer")} le supprime pour toi seulement : les autres membres le gardent, et les nouveaux l'auront aussi. Rien ne t'oblige à le faire maintenant.` },
      { page: "#/cas", cible: ["#page a[href^='#/nouveau']"], titre: "Déposer un cas", texte: "Pour partager un de tes cas, touche ce bouton, ou « Suivant »." },
      { page: "#/nouveau", cible: ["#f > .carte", "#page .question"], titre: "La fiche",
        texte: "Obligatoire : un titre, le genre, la tranche d'âge et le motif. Sous « J'ai besoin de votre aide pour », tu peux dire sur quoi tu aimerais un avis." },
      { page: "#/nouveau", cible: ["#seance .carte", "#page .question"], titre: "Le formulaire de saisie",
        texte: "Choisis un formulaire, déplie les rubriques utiles. Il manque un champ ? « + Ajouter un champ ». Tout est facultatif." },
      { page: "#/nouveau", cible: ["#qui-voit", "#page .question"], titre: "Qui peut le voir",
        texte: "Tout le monde, ou seulement des groupes ou des personnes : il n'est pas nécessaire d'avoir un groupe. Un mot de passe est possible ; envoie-le à part." },
      { page: "#/nouveau", cible: ["#avant-publier", "#page .question"], titre: "Anonymat, puis publier",
        texte: "Jamais de nom, de date de naissance, de lieu ou de métier précis, ni de visage ; la personne soignée doit être d'accord. Coche la case, puis touche « Publier le cas » : la visite ne publie rien à ta place." },
      { page: "#/formulaires", cible: ["#page .carte"], titre: "Les formulaires",
        texte: "« Voir » montre un formulaire tel qu'il se présente à la saisie, sans rien enregistrer. Le crayon, quand il est là, permet de le modifier." },
      { page: "#/profil", cible: ["#passe", "#profil"], titre: "Ton mot de passe",
        texte: "Note-le en lieu sûr : s'il est perdu, tu perds aussi tes messages privés et les cas que personne d'autre ne pouvait ouvrir. Ton adresse e-mail n'est visible d'aucun membre." },
      { page: "#/profil", cible: ["#style"], titre: "Ton affichage",
        texte: "Couleurs, caractères, lecture bionique : ces réglages ne changent que ce que tu vois. Plus haut, tu peux changer ton prénom (sans nom de famille) et écrire quelques mots sur toi." },
      { page: "#/groupes", cible: ["#page .carte:not(#g)", "#g"], titre: "Les groupes",
        texte: "Facultatifs. On y entre sur invitation puis confirmation ; la personne qui a créé un groupe peut aussi y ajouter un membre. Le nom d'un groupe n'est visible que de ses membres." },
      { page: "#/membres", cible: ["#inviter"], titre: "Inviter quelqu'un",
        texte: "Un lien d'invitation, valable 30 jours, permet de créer un compte. Un membre confirme ensuite l'accès." },
      { page: "#/cas", cible: [".icones"], titre: "Toujours à portée",
        texte: `En bas à droite : la loupe cherche sur tout le site, ${ico("comparer")} compare deux cas, ${ico("ecrire")} ouvre les messages privés, le dé mène au jeu Connections MTC et la goutte sert à soutenir la développeuse.` }
    ].filter(Boolean);
  },

  /* ---------- la visite en cours ---------- */
  liste: null, n: 0, minuterie: null, dessine: "", place: false,
  adresse: () => /^#?\/?$/.test(location.hash) ? "#/cas" : location.hash,
  est(page) { const a = this.adresse(); return a === page || (page === "#/nouveau" && a.startsWith("#/nouveau/")); },
  lancer(n = this.etat.etape) {
    this.fermer();
    this.liste = this.etapes();
    this.bulle = document.createElement("div"); this.bulle.className = "visite carte"; this.bulle.setAttribute("role", "dialog"); this.bulle.setAttribute("aria-label", "Visite guidée");
    this.halo = document.createElement("div"); this.halo.className = "visite-halo"; this.halo.hidden = true;
    document.body.append(this.halo, this.bulle);
    document.body.classList.add("en-visite");
    this.dessine = location.hash;
    this.minuterie = setInterval(() => this.placer(), 120);
    this.aller(Math.min(Math.max(n, 0), this.liste.length - 1));
  },
  aller(n) {
    const e = this.liste[n];
    this.n = n; this.place = false;
    this.noter({ etape: n });
    this.halo.hidden = true;
    this.raconter();
    if (!this.est(e.page)) location.hash = e.page;
  },
  raconter() {
    const e = this.liste[this.n], dernier = this.n === this.liste.length - 1;
    this.bulle.innerHTML = `<p class="meta">Étape ${this.n + 1} sur ${this.liste.length}</p><h3>${esc(e.titre)}</h3><p>${e.texte}</p>` +
      `<p class="visite-ailleurs" hidden><button type="button" data-visite="retour">Revenir à l'écran de cette étape</button></p>` +
      (e.revenir ? `<p><button type="button" data-visite="revenir">Faire revenir les cas d'essai</button></p>` : "") +
      `<div class="rang entre"><button type="button" class="discret" data-visite="quitter">Quitter</button><span class="rang">${this.n ? `<button type="button" data-visite="avant">‹ Précédent</button>` : ""}<button type="button" class="principal" data-visite="suite">${dernier ? "Terminer" : "Suivant ›"}</button></span></div>`;
    $$("[data-visite]", this.bulle).forEach(b => b.onclick = async () => {
      const quoi = b.dataset.visite;
      if (quoi === "avant") this.aller(this.n - 1);
      else if (quoi === "retour") this.aller(this.n);
      else if (quoi === "quitter") this.fermer();
      else if (quoi === "revenir") { await Essais.revenir(); router(); this.lancer(this.n); }
      else if (dernier) { this.fermer(); this.noter({ etape: 0, fini: true }); location.hash = "#/cas"; toast("Visite terminée."); }
      else this.aller(this.n + 1);
    });
  },
  /* la lumière suit ce dont on parle, même quand la page bouge ou se redessine */
  placer() {
    if (!this.liste || this.dessine !== location.hash) return;
    const e = this.liste[this.n], ici = this.est(e.page);
    if (ici && !this.place && e.avant) e.avant();
    const cible = ici && e.cible.map(s => $$(s).find(x => x.getClientRects().length)).find(Boolean);
    $(".visite-ailleurs", this.bulle).hidden = !!cible;
    if (!cible) { this.halo.hidden = true; return; }
    if (!this.place) {
      this.place = true;
      /* ce dont on parle se place dans l'espace laissé libre au-dessus de la fiche ; la barre d'icônes, elle, ne bouge pas */
      const fixe = cible.matches(".icones");
      this.bulle.classList.toggle("en-haut", fixe);
      if (!fixe) {
        cible.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        const r = cible.getBoundingClientRect(), libre = innerHeight - this.bulle.offsetHeight - 20;
        /* sur téléphone, la zone épinglée d'un cas couvre le haut de l'écran */
        const zone = innerWidth < 760 && $("#page .dossier > aside"), haut = zone && !zone.contains(cible) ? zone.offsetHeight : 0;
        window.scrollBy({ top: r.top - haut - Math.max(14, (libre - haut - r.height) / 2), behavior: "instant" });
      }
    }
    const r = cible.getBoundingClientRect(), m = 6;
    Object.assign(this.halo.style, { top: `${r.top - m}px`, left: `${r.left - m}px`, width: `${r.width + 2 * m}px`, height: `${r.height + 2 * m}px` });
    this.halo.hidden = false;
  },
  /* la page a changé : si c'est celle de l'étape suivante, c'est que la personne a touché ce qu'on lui montrait */
  suivre() {
    if (!this.liste) return;
    if (!actif(Store.moi)) return this.fermer();
    this.dessine = location.hash;
    const e = this.liste[this.n], suite = this.liste[this.n + 1];
    if (!this.est(e.page) && suite && this.est(suite.page)) this.aller(this.n + 1);
    else this.place = false;
  },
  fermer() {
    if (!this.liste) return;
    clearInterval(this.minuterie);
    this.bulle.remove(); this.halo.remove();
    document.body.classList.remove("en-visite");
    this.liste = null;
  },

  /* sur la page des cas : proposée tant qu'elle n'est ni finie ni écartée */
  htmlInvite() {
    const e = this.etat;
    return e.fini || this.liste ? "" : `<div class="carte tuto-invite"><p><strong>${e.etape ? `Visite guidée : étape ${e.etape + 1}` : "Première fois ici ?"}</strong></p><div class="rang"><button type="button" class="principal" data-lancer="${e.etape}">${e.etape ? "Reprendre la visite" : "Suivre la visite guidée"}</button><button type="button" class="discret" id="tuto-ecarter">Masquer</button></div></div>`;
  },
  brancherInvite(refaire) {
    $$("#page [data-lancer]").forEach(b => b.onclick = () => this.lancer(+b.dataset.lancer));
    const b = $("#tuto-ecarter"); if (b) b.onclick = () => { this.noter({ fini: true }); refaire(); };
  }
};

/* après le routeur, une fois la nouvelle page dessinée */
window.addEventListener("hashchange", () => setTimeout(() => Tuto.suivre()));
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("dialog[open]")) Tuto.fermer(); });

/* le sommaire : commencer, reprendre, ou aller droit à une étape */
function pagePriseEnMain(page) {
  const l = Tuto.etapes(), e = Tuto.etat;
  page.innerHTML = `<p><a href="#/cas">‹ Cas</a></p><h2>Visite guidée ${bulle("Chaque étape ouvre le vrai écran et met en lumière le bouton dont elle parle. La page reste utilisable.")}</h2>` +
    `<div class="rang"><button type="button" class="principal" data-lancer="0">Commencer au début</button>${e.etape ? `<button type="button" data-lancer="${e.etape}">Reprendre à l'étape ${e.etape + 1}</button>` : ""}</div>` +
    (Essais.retires().length ? `<p><button type="button" id="revenir">Faire revenir les cas d'essai</button></p>` : "") +
    `<ol class="carte sommaire">${l.map((x, i) => `<li><button type="button" class="discret" data-lancer="${i}">${esc(x.titre)}</button></li>`).join("")}</ol>`;
  $$("[data-lancer]", page).forEach(b => b.onclick = () => Tuto.lancer(+b.dataset.lancer));
  if ($("#revenir")) $("#revenir").onclick = async () => { await Essais.revenir(); toast("Les cas d'essai sont revenus."); pagePriseEnMain(page); };
}
