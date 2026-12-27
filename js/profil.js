"use strict";
/* « Mon profil » : quelques mots sur soi, et le style que chacun choisit pour son propre affichage. */
const Style = {
  DEFAUT: { palette: "23", polices: "b", inverse: true, bionique: false },
  /* le dernier style choisi dans ce navigateur, pour les écrans d'avant la connexion ; repère changé avec le style par défaut */
  CLE: "cas-cliniques-style-2",
  PALETTES: [["claires le jour, profondes la nuit", [["10", "Encre et mandarine"], ["20", "Anis, violet et orange"], ["21", "Rose, violet et orange"], ["22", "Bleu et rouille"], ["23", "Indigo et orange vif"], ["24", "Citron, violet et orange"], ["25", "Lilas, prune et vermillon"], ["26", "Ivoire, sapin et vermillon"], ["27", "Anis et bleu"], ["28", "Pervenche et prune"], ["29", "Parfum et sous-bois"]]],
    ["toujours sombres", [["40", "Prune, rose vif et jaune"], ["41", "Ardoise, ciel et brique"], ["42", "Bleu de Perse"], ["43", "Prune mûre et brume"]]]],
  POLICES: [["b", "Young Serif et Onest"], ["e", "Tomorrow et Onest"], ["a","Young Serif et Archivo"], ["c", "Young Serif et Source Sans"], ["d", "Young Serif et Chivo"]],
  actuel() {
    const m = Store.db && Store.membre(Store.moi);
    let choix = m && m.style;
    if (!m) try { choix = JSON.parse(localStorage.getItem(this.CLE)); } catch (e) {}
    const s = { ...this.DEFAUT, ...choix };
    /* une palette retirée depuis revient à celle par défaut */
    if (!this.PALETTES.some(([, l]) => l.some(([v]) => v === s.palette))) s.palette = this.DEFAUT.palette;
    return s;
  },
  habiller() {
    const s = this.actuel(), h = document.documentElement;
    h.dataset.palette = s.palette; h.dataset.polices = s.polices; h.setAttribute("data-theme", ""); h.toggleAttribute("data-inverse", !!s.inverse);
    /* seul un style choisi se retient : qui n'a rien choisi suit celui par défaut */
    if (Store.db) { if ((Store.membre(Store.moi) || {}).style) localStorage.setItem(this.CLE, JSON.stringify(s)); else localStorage.removeItem(this.CLE); }
  },
  choisir(quoi, v) { Store.membre(Store.moi).style = { ...this.actuel(), [quoi]: v }; Store.sauver(); this.habiller(); Bionique.suivre(); },
  /* la palette choisie auparavant dans la barre de la maquette suit la personne */
  reprendre() {
    const ancienne = localStorage.getItem("cas-cliniques-palette-v2"), m = Store.membre(Store.moi);
    if (ancienne && ancienne !== "0" && m && !m.style) { m.style = { ...this.DEFAUT, palette: ancienne }; Store.sauver(); }
    ["cas-cliniques-palette-v2", "cas-cliniques-palette", "cas-cliniques-polices"].forEach(k => localStorage.removeItem(k));
  }
};

/* Lecture « bionique » : le début de chaque mot est en gras, pour que l'œil s'y accroche. Elle touche le texte qu'on lit,
   pas les titres, les repères, les boutons ni les cases de saisie. */
const Bionique = {
  veille: null,
  HORS: "bio-t, h1, h2, h3, h4, strong, b, button, .bouton, label, legend, summary, select, textarea, svg, small, .meta, .badge, .num, .etiquette, .puces, .flou",
  get actif() { return !!Style.actuel().bionique; },
  /* combien de lettres en gras au début d'un mot */
  tete: n => n < 4 ? 1 : Math.ceil(n * .45),
  /* appelé par le routeur une fois la page dessinée, et quand le réglage change */
  suivre() { this.pause(); if (this.actif) this.faire(); else this.defaire(); },
  pause() { if (this.veille) this.veille.disconnect(); },
  faire() {
    this.pause();
    if (!this.actif) return;
    const page = $("#page"), lecteur = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), noeuds = [];
    while (lecteur.nextNode()) { const n = lecteur.currentNode; if (/\p{L}/u.test(n.nodeValue) && !n.parentElement.closest(this.HORS)) noeuds.push(n); }
    for (const n of noeuds) {
      /* un seul élément à la place du texte : dans une rangée, les mots ne doivent pas se disperser */
      const tout = document.createElement("bio-t");
      n.nodeValue.normalize("NFC").split(/(\p{L}+)/u).forEach((bout, i) => {
        if (!(i % 2)) return tout.append(bout);
        const gras = document.createElement("b"), k = this.tete(bout.length);
        gras.textContent = bout.slice(0, k); tout.append(gras, bout.slice(k));
      });
      n.replaceWith(tout);
    }
    /* quand la page se redessine ; pendant un surlignage, c'est lui qui rappelle */
    this.veille = this.veille || new MutationObserver(() => { if (!Surligne.cible) this.faire(); });
    this.veille.observe(page, { childList: true, subtree: true });
  },
  defaire() { $$("#page bio-t").forEach(e => { const parent = e.parentNode; e.replaceWith(e.textContent); parent.normalize(); }); }
};

/* le nom sous lequel chacun apparaît : le prénom seul, et jamais deux fois le même */
const champPseudo = v => `<p class="alerte">Ton prénom uniquement : pour des raisons de sécurité, on ne dévoile pas les noms de famille. N'écris pas le tien.</p><label>Prénom<input name="pseudo" maxlength="30" autocomplete="off" value="${esc(v)}"></label><p class="refus-prenom" aria-live="polite"></p>`;
const prenomPris = (nom, moi) => Store.db.membres.some(m => m.id !== moi && normaliser(m.nom).trim() === normaliser(nom).trim());
/* le même prénom, ou le premier de « Prénom 2 », « Prénom 3 »… qui soit libre */
function prenomLibre(nom, moi) {
  if (!prenomPris(nom, moi)) return nom;
  const base = (nom[0].toUpperCase() + nom.slice(1)).replace(/\s+\d+$/, "");
  let n = 2;
  while (prenomPris(`${base} ${n}`, moi)) n++;
  return `${base} ${n}`;
}
const prenomNet = v => v.trim().replace(/\s+/g, " ");
/* ce qui se voit sans connaître les autres : vide, ou un nom de famille */
function refusFormat(nom) {
  if (!nom) return { texte: "Indique ton prénom." };
  const [premier, ...suite] = nom.split(/\s+/);
  return suite.some(m => !/^\d+$/.test(m)) ? { texte: "Il semble y avoir un nom de famille, que l'on ne dévoile pas pour des raisons de sécurité. Garde seulement ton prénom (un prénom composé s'écrit avec un trait d'union).", propose: premier } : null;
}
function refusPrenom(nom, moi) {
  const forme = refusFormat(nom);
  if (forme) return forme.propose ? { ...forme, propose: prenomLibre(forme.propose, moi) } : forme;
  return prenomPris(nom, moi) ? { texte: `« ${nom} » est déjà pris.`, propose: prenomLibre(nom, moi) } : null;
}
/* affiche le refus sous le champ, avec le prénom proposé à la place ; vrai si le prénom convient */
function montrerRefus(form, refus) {
  const zone = $(".refus-prenom", form);
  zone.innerHTML = !refus ? "" : esc(refus.texte) + (refus.propose ? ` <button type="button" data-propose="${esc(refus.propose)}">Prendre « ${esc(refus.propose)} »</button>` : "");
  const b = $("button", zone);
  if (b) b.onclick = () => { form.pseudo.value = b.dataset.propose; zone.innerHTML = ""; form.pseudo.focus(); };
  return !refus;
}
const verifierPrenom = (form, moi) => montrerRefus(form, refusPrenom(prenomNet(form.pseudo.value), moi));
const surveillerPrenom = (form, moi) => { form.pseudo.oninput = () => { if (form.pseudo.value.trim()) verifierPrenom(form, moi); else montrerRefus(form, null); }; };
/* à l'inscription, la liste des membres n'est pas connue : on ne signale en cours de frappe que le nom de famille */
const surveillerFormat = form => { form.pseudo.oninput = () => montrerRefus(form, form.pseudo.value.trim() ? refusFormat(prenomNet(form.pseudo.value)) : null); };

/* deux ou trois mots sur soi, lus par les autres membres */
const champPresentation = v => `<label>Quelques mots sur toi (facultatif)<textarea name="presentation" rows="3" maxlength="400" placeholder="Ton parcours, ton cabinet, ta ville…">${esc(v)}</textarea></label>`;

function pageProfil(page) {
  const moi = Store.membre(Store.moi), s = Style.actuel();
  const rond = (nom, v) => `<input type="radio" name="${nom}" value="${v}"${s[nom] === v ? " checked" : ""}>`;
  page.innerHTML = `<h2>Mon profil ${bulle("Un nouveau prénom s'affiche partout, y compris sur tes anciens cas et commentaires.")}</h2><form class="carte" id="profil">${champPseudo(moi.nom)}${champPresentation(moi.presentation || "")}<p class="erreur" aria-live="polite"></p><button class="principal">Enregistrer</button></form>` +
    (Base.connecte ? `<form class="carte" id="passe"><h3>Mon mot de passe</h3><label>Mot de passe actuel<input name="actuel" type="password" autocomplete="current-password"></label>${champsNouveauPasse()}<p class="erreur" aria-live="polite"></p><button class="principal">Changer le mot de passe</button></form><p><button type="button" id="sortir">Se déconnecter</button></p>` : "") + Notifs.carte() + Place.htmlJauge() +
    `<h3>Affichage ${bulle("Ces réglages ne changent que ce que tu vois. Le choix s'applique tout de suite.")}</h3><form id="style"><label class="case"><input type="checkbox" name="inverse"${s.inverse ? " checked" : ""}> <span>Inverser les couleurs (le fond prend la couleur vive)</span></label>` +
    Style.PALETTES.map(([titre, l]) => `<fieldset class="carte"><legend>Couleurs : ${titre.toLowerCase()}</legend><div class="choix-liste">${l.map(([v, n]) =>
      `<label class="choix" data-palette="${v}"${s.inverse ? " data-inverse" : ""}>${rond("palette", v)}<span class="echantillon" aria-hidden="true"></span><span>${n}</span></label>`).join("")}</div></fieldset>`).join("") +
    `<fieldset class="carte"><legend>Caractères</legend><label class="case"><input type="checkbox" name="bionique"${s.bionique ? " checked" : ""}> <span>Lecture bionique (le début de chaque mot en gras)</span></label>` +
    `<p>Langue pâle avec des empreintes de dents ; ballonnements après les repas et soupirs fréquents.</p><div class="choix-liste">${Style.POLICES.map(([v, n]) =>
      `<label class="choix police" data-polices="${v}">${rond("polices", v)}<span><span class="specimen-titre">Insomnie à 3 h</span><span class="specimen">Langue rouge, pouls fin. Wèi qì.</span><small>${n}</small></span></label>`).join("")}</div></fieldset></form>`;
  Place.brancher(page, () => pageProfil(page));
  Notifs.brancher(page);
  surveillerPrenom($("#profil"), moi.id);
  envoi($("#profil"), async f => {
    if (!verifierPrenom(f, moi.id)) return;
    const nom = prenomNet(f.pseudo.value), presentation = f.presentation.value.trim();
    if (Base.connecte) await Base.faire(() => Base.table(`membres?id=eq.${moi.uid}`, "PATCH", { prenom: nom, presentation }));
    else { moi.nom = nom; moi.presentation = presentation; Store.sauver(); }
    toast("Profil enregistré.");
    pageProfil(page);
  });
  if (Base.connecte) {
    envoi($("#passe"), async f => {
      if (!f.actuel.value) return "Indique ton mot de passe actuel.";
      const refus = refusPasse(f);
      if (refus) return refus;
      await Coffre.changerPasse(f.actuel.value, f.passe.value);
      f.reset(); toast("Mot de passe changé.");
    });
    $("#sortir").onclick = async () => { await Base.deconnecter(); location.hash = "#/cas"; };
  }
  $("#style").onchange = e => {
    const inverser = e.target.name === "inverse";
    Style.choisir(e.target.name, e.target.type === "checkbox" ? e.target.checked : e.target.value);
    if (inverser) $$("#style .choix[data-palette]").forEach(l => l.toggleAttribute("data-inverse", e.target.checked));
  };
}
