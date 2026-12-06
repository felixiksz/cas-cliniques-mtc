"use strict";
/* La loupe : cherche dans tout ce que ce membre a le droit de voir. La saisie et les filtres restent en mémoire, jamais dans l'adresse. */
const sansFiltre = () => ({ mode: "tous", sans: "", rubrique: "", types: [], statut: [], sexe: [], ageMin: "", ageMax: "", salon: "", auteur: "", depuis: "", modele: "", echanges: "", pieces: [] });
const Recherche = { q: "", ouvert: false, f: sansFiltre(), pour: null };

const TYPES_RESULTATS = ["Cas", "Commentaires", "Formulaires", "Champs partagés", "Groupes", "Membres"];
const MODES = { tous: "Tous les mots", un: "Au moins un des mots", exact: "L'expression exacte" };
const DEPUIS = { 7: "Depuis une semaine", 31: "Depuis un mois", 92: "Depuis trois mois", 366: "Depuis un an" };
const ECHANGES = { sans: "Sans aucun commentaire", miens: "Que j'ai commentés", neufs: "Avec du nouveau pour moi" };
const PIECES = { photo: "Photo", voix: "Note vocale" };

const plat = s => normaliser(s).replace(/\s+/g, " ").trim();
const rubriqueDe = nom => nom.replace(/^Séance \d+ · /, "");
const rubriques = () => [...new Set(casVisibles().flatMap(c => textesDe(c).map(x => rubriqueDe(x[0]))))].filter(n => n !== "Fiche");

/* les petits mots d'une demande ne sont pas surlignés, sauf s'il n'y a qu'eux */
const PETITS_MOTS = new Set(["de", "du", "des", "la", "le", "les", "un", "une", "et", "ou", "au", "aux", "en", "à", "a"]);
const motsUtiles = mots => { const l = mots.filter(m => m.length > 1 && !PETITS_MOTS.has(m)); return l.length ? l : mots.filter(Boolean); };

/* un texte découpé en morceaux [texte, trouvé ?] (la forme sans accents a la même longueur que le texte) */
function morceaux(texte, mots) {
  const bas = normaliser(texte), trouve = new Array(texte.length).fill(false), l = [];
  for (const m of mots) for (let i = bas.indexOf(m); m && i >= 0; i = bas.indexOf(m, i + m.length)) trouve.fill(true, i, i + m.length);
  for (let i = 0, j; i < texte.length; i = j) {
    for (j = i; j < texte.length && trouve[j] === trouve[i];) j++;
    l.push([texte.slice(i, j), trouve[i]]);
  }
  return l;
}

/* un passage autour du premier mot trouvé, coupé entre deux mots, les mots trouvés surlignés */
function extrait(texte, mots) {
  const t = String(texte).normalize("NFC"), n = normaliser(t), utiles = motsUtiles(mots);
  const trouves = utiles.map(m => n.indexOf(m)).filter(i => i >= 0), premier = trouves.length ? Math.min(...trouves) : 0;
  let debut = Math.max(0, premier - 70), fin = Math.min(t.length, debut + 190);
  if (debut) { const i = t.indexOf(" ", debut); if (i >= 0 && i < premier) debut = i + 1; }
  if (fin < t.length) { const i = t.lastIndexOf(" ", fin); if (i > premier + 20) fin = i; }
  return (debut ? "…" : "") + morceaux(t.slice(debut, fin), utiles).map(([bout, oui]) => oui ? `<mark>${esc(bout)}</mark>` : esc(bout)).join("") + (fin < t.length ? "…" : "");
}

/* La page ouverte depuis un résultat : les mots y sont surlignés et le passage choisi est amené sous les yeux. Cela tient
   tant qu'on reste sur cette page, même quand elle se redessine. */
const Surligne = {
  cible: null, veille: null,
  viser(adresse, mots, passage) { this.cible = mots.length ? { adresse, mots: motsUtiles(mots), passage: passage || "", defiler: true } : null; },
  /* appelé par le routeur une fois la page dessinée */
  suivre() {
    if (this.veille) this.veille.disconnect();
    if (!this.cible || location.hash !== this.cible.adresse) { this.cible = null; return; }
    const page = $("#page");
    this.veille = this.veille || new MutationObserver(() => this.marquer());
    this.marquer();
    if (this.cible.defiler) { this.cible.defiler = false; this.montrer(page); }
  },
  marquer() {
    const page = $("#page"), { mots, passage } = this.cible, voulu = this.serre(passage);
    /* le surlignage travaille sur le texte entier ; la lecture bionique repasse ensuite */
    this.veille.disconnect(); Bionique.pause(); Bionique.defaire();
    const lecteur = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), noeuds = [];
    while (lecteur.nextNode()) {
      const n = lecteur.currentNode, e = n.parentElement;
      if (e.closest("mark, button, select, textarea, svg, .aide, .flou")) continue;
      const aide = e.closest(".bulle");
      if (aide && !(voulu && this.serre(aide.textContent).includes(voulu))) continue;
      noeuds.push(n);
    }
    for (const n of noeuds) {
      const l = morceaux(n.nodeValue.normalize("NFC"), mots);
      if (!l.some(x => x[1])) continue;
      n.replaceWith(...l.map(([bout, oui]) => { if (!oui) return document.createTextNode(bout); const m = document.createElement("mark"); m.textContent = bout; return m; }));
    }
    /* dans un formulaire qu'on peut modifier, les mots sont dans des cases de saisie : la case est surlignée */
    $$("input:not([type]), textarea[name=quand]", page).forEach(c => c.classList.toggle("trouve", mots.some(m => normaliser(c.value).includes(m))));
    /* ce qui est replié s'ouvre, sauf le panneau épinglé : il ne s'ouvre que si le passage choisi est dedans (montrer) */
    $$("mark", page).forEach(m => { for (let d = m.closest("details:not([open]):not(.epingle)"); d; d = d.parentElement.closest("details:not([open]):not(.epingle)")) d.open = true; const b = m.closest(".bulle"); if (b) b.hidden = false; });
    Bionique.faire();
    this.veille.observe(page, { childList: true, subtree: true });
  },
  compact: t => normaliser(String(t || "").normalize("NFC")).replace(/\s+/g, ""),
  serre(t) { return this.compact(t).slice(0, 60); },
  montrer(page) {
    const voulu = this.serre(this.cible.passage), long = this.compact(this.cible.passage).length, marques = $$("mark", page);
    /* le premier mot surligné dont le bloc contient le passage choisi */
    const dans = m => { for (let e = m.parentElement; e && e !== page; e = e.parentElement) { const t = this.compact(e.textContent); if (t.includes(voulu)) return true; if (t.length > long + 120) return false; } return false; };
    /* un champ épinglé figure aussi dans le panneau : on préfère sa place dans la page */
    const ordre = [...marques].sort((a, b) => !!a.closest(".epingle") - !!b.closest(".epingle"));
    const ici = (voulu && ordre.find(dans)) || ordre[0] || $(".trouve", page);
    if (!ici) return;
    /* sur un téléphone le panneau ouvert recouvre la page : il se replie quand le passage est ailleurs. Le choix du lecteur
       pour les autres pages n'en est pas changé. */
    const panneau = $(".epingle", page), dedans = !!panneau && panneau.contains(ici);
    if (panneau && panneau.open !== dedans && (dedans || matchMedia("(max-width: 759px)").matches)) { panneau.dataset.recherche = "oui"; panneau.open = dedans; }
    ici.classList.add("ici");
    ici.scrollIntoView({ block: "center" });
  }
};

/* un critère sur les cas est-il posé ? Les résultats se limitent alors aux cas et à leurs commentaires */
const filtresCas = f => !!(f.rubrique || f.statut.length || f.sexe.length || f.ageMin || f.ageMax || f.salon || f.auteur || f.depuis || f.modele || f.echanges || f.pieces.length);

/* dans une même liste les choix s'additionnent, d'une liste à l'autre ils se combinent. Ce qu'on ne peut pas lire
   (cas protégé non ouvert, diagnostic encore masqué) ne répond à aucun critère qui porte dessus. */
function filtrerCas(cas, f) {
  let illisibles = 0;
  const salon = f.salon && salons().find(s => s.id === f.salon);
  const rangs = [f.ageMin, f.ageMax].map(a => AGES.indexOf(a));
  if (rangs[0] >= 0 && rangs[1] >= 0) rangs.sort((a, b) => a - b);
  const gardes = cas.filter(c => {
    const age = AGES.indexOf(c.age);
    if ((salon && !salon.tient(c)) || (f.auteur && c.auteur !== f.auteur) || (f.depuis && Date.now() - c.date > f.depuis * 864e5)) return false;
    if ((f.statut.length && !f.statut.includes(c.statut)) || (f.sexe.length && !f.sexe.includes(c.sexe))) return false;
    if ((rangs[0] >= 0 && age < rangs[0]) || (rangs[1] >= 0 && (age < 0 || age > rangs[1]))) return false;
    if ((f.echanges === "sans" && c.nb) || (f.echanges === "neufs" && !nouveau(c))) return false;
    if (!f.modele && !f.pieces.length && f.echanges !== "miens") return true;
    const t = contenuDe(c);
    if (!t) { illisibles++; return false; }
    const seances = seancesVues(c, t, revele(c, t)).filter(v => !v.cachee).map(v => v.s);
    if (f.modele && !seances.some(s => s.modele === f.modele)) return false;
    if (f.pieces.length && !seances.some(s => s.medias.some(m => f.pieces.includes(m.type)))) return false;
    return f.echanges !== "miens" || commentairesVisibles(c).some(m => m.auteur === Store.moi);
  });
  return { gardes, illisibles };
}

function resultats(q) {
  const f = Recherche.f, moi = Store.moi, surCas = filtresCas(f);
  const mots = q.length < 2 ? [] : f.mode === "exact" ? [plat(q)] : plat(q).split(" ");
  const sans = plat(f.sans).split(" ").filter(Boolean);
  const contient = tout => (!mots.length || (f.mode === "un" ? mots.some(m => tout.includes(m)) : mots.every(m => tout.includes(m)))) && !sans.some(m => tout.includes(m));
  const tient = textes => contient(plat(textes.map(x => x[1]).join(" ")));
  const voulu = nom => {
    if (f.types.length && !f.types.includes(nom)) return false;
    if (surCas && !(nom === "Cas" || (nom === "Commentaires" && !f.rubrique))) return false;
    return mots.length > 0 || (surCas && (nom === "Cas" || f.types.includes(nom)));
  };
  /* sous chaque titre, les passages où les mots se trouvent ; chacun mène à son endroit */
  Recherche.mots = mots; Recherche.passages = [];
  const noter = texte => Recherche.passages.push(texte) - 1;
  const ligne = (href, titre, textes) => {
    let l = textes.filter(x => x[0] !== "Titre" && motsUtiles(mots).some(m => plat(x[1]).includes(m)));
    if (!l.length) l = [textes.find(x => x[0] === "Motif de consultation") || textes[0]];
    return `<div class="carte resultat"><a class="titre" href="${href}" data-p="${noter(mots.length ? titre : "")}"><strong>${extrait(titre, mots)}</strong></a>` +
      l.slice(0, 3).map(([nom, texte]) => `<a class="passage" href="${href}" data-p="${noter(texte)}"><span class="meta">${esc(nom)}</span><span>${extrait(texte, mots)}</span></a>`).join("") +
      (l.length > 3 ? `<p class="meta">${l.length - 3} autre${l.length > 4 ? "s" : ""} passage${l.length > 4 ? "s" : ""} dans la page.</p>` : "") + `</div>`;
  };
  const { gardes: cas, illisibles } = filtrerCas(casVisibles().sort((a, b) => b.activite - a.activite), f);
  const sections = [];
  const ajouter = (nom, lignes) => { if (lignes.length) sections.push({ nom, lignes }); };

  if (voulu("Cas")) {
    const lus = cas.map(c => [c, textesDe(c).filter(x => !f.rubrique || rubriqueDe(x[0]) === f.rubrique)]);
    ajouter("Cas", lus.filter(([, textes]) => textes.length && tient(textes)).map(([c, textes]) => ligne(`#/cas/${c.id}`, c.titre, textes)));
  }
  if (voulu("Commentaires")) ajouter("Commentaires", cas.flatMap(c => commentairesVisibles(c).map(m => [c, m, [["Commentaire", m.texte], ["Auteur", Store.nom(m.auteur)]]])).filter(x => tient(x[2]))
    .map(([c, m]) => ligne(`#/cas/${c.id}`, c.titre, [[`Commentaire ${de(Store.nom(m.auteur))}`, m.texte], ["Auteur", Store.nom(m.auteur)]])));

  if (voulu("Formulaires")) {
    const formulaires = Modeles.disponibles().map(m => [m, [["Formulaire", m.quand || m.nom], ["Nom", m.nom], ["Rubriques et champs", m.blocs.flatMap(b => [b.nom, ...b.champs.map(k => Modeles.def(k).nom)]).join(" · ")]]]);
    ajouter("Formulaires", formulaires.filter(x => tient(x[1])).map(([m, textes]) => ligne(`#/formulaires/${m.id}`, m.nom, textes)));
  }
  if (voulu("Champs partagés")) ajouter("Champs partagés", [...champsDesFormulaires(), ...champsPartages()].map(c => [c, [["Champ", c.nom], ["Aide", c.aide], ["Choix", c.options.join(" · ")]]]).filter(x => tient(x[1])).map(([c, textes]) => ligne("#/champs", c.nom, textes)));
  if (voulu("Groupes")) ajouter("Groupes", Store.db.groupes.filter(g => (g.membres.includes(moi) || g.createur === moi) && tient([["", g.nom]])).map(g => ligne("#/groupes", g.nom, [["Groupe", g.nom]])));
  if (voulu("Membres")) ajouter("Membres", membresActifs().filter(m => tient([["", m.nom]])).map(m => ligne("#/membres", m.nom, [["Membre", m.nom]])));

  return { sections, illisibles, fermes: mots.length ? cas.filter(c => !contenuDe(c)).length : 0 };
}

/* les critères posés, chacun avec la façon de le retirer */
function criteresPoses(f) {
  const l = [];
  const seul = (k, texte, vide = "") => { if (f[k] !== vide) l.push([texte(f[k]), () => { f[k] = vide; }]); };
  const liste = (k, texte) => f[k].forEach(v => l.push([texte(v), () => { f[k] = f[k].filter(x => x !== v); }]));
  seul("mode", v => MODES[v], "tous");
  seul("sans", v => `Sans : ${v}`);
  seul("rubrique", v => `Dans : ${v.replace(/\s*:$/, "")}`);
  liste("types", v => v);
  seul("salon", v => (salons().find(s => s.id === v) || { nom: v }).nom);
  seul("auteur", v => `Par ${Store.nom(v)}`);
  seul("ageMin", v => `Âge : à partir de ${v}`);
  seul("ageMax", v => `Âge : jusqu'à ${v}`);
  seul("depuis", v => DEPUIS[v]);
  seul("modele", v => Modeles.get(v).nom);
  seul("echanges", v => ECHANGES[v]);
  liste("statut", v => STATUTS[v]);
  liste("sexe", v => v);
  liste("pieces", v => PIECES[v]);
  return l;
}

function voletFiltres(f) {
  const choix = (nom, titre, paires, vide) => `<label>${titre}<select name="${nom}">${vide === undefined ? "" : `<option value="">${vide}</option>`}${paires.map(([k, n]) => `<option value="${esc(k)}"${f[nom] === String(k) ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
  const cases = (nom, titre, paires) => `<p class="titre-champ">${titre}</p><div class="cochables">${paires.map(([k, n]) => `<label class="case"><input type="checkbox" name="${nom}" value="${esc(k)}"${f[nom].includes(k) ? " checked" : ""}> <span>${esc(n)}</span></label>`).join("")}</div>`;
  const cas = casVisibles();
  const auteurs = [...new Set(cas.map(c => c.auteur))].map(id => [id, Store.nom(id)]);
  const employes = new Set(cas.flatMap(c => (contenuDe(c) || { seances: [] }).seances.map(s => s.modele)));
  const formulaires = [...employes].filter(id => Modeles.origine(id)).map(id => [id, Modeles.get(id).nom]);
  const memes = l => l.map(v => [v, v]);
  return `<p class="partie">Les mots</p><div class="grille">${choix("mode", "Correspondance", Object.entries(MODES))}` +
    `<label>Sans ces mots<input name="sans" autocomplete="off" value="${esc(f.sans)}"></label>${choix("rubrique", "Dans un champ des cas", memes(rubriques()), "Toutes")}</div>` +
    cases("types", "Montrer seulement", memes(TYPES_RESULTATS)) +
    `<p class="partie">Les cas ${bulle("Plusieurs choix dans une même liste élargissent la recherche ; des choix dans des listes différentes la resserrent. Un cas protégé non ouvert ne répond pas aux critères qui portent sur son contenu.")}</p>` +
    `<div class="grille">${choix("salon", "Salon", salons().map(s => [s.id, s.nom]), "Tous")}${choix("auteur", "Déposé par", auteurs, "Tout le monde")}${choix("depuis", "Date de dépôt", Object.entries(DEPUIS), "Peu importe")}` +
    `${choix("ageMin", "Âge à partir de", memes(AGES), "Peu importe")}${choix("ageMax", "Âge jusqu'à", memes(AGES), "Peu importe")}${choix("modele", "Formulaire utilisé", formulaires, "Peu importe")}${choix("echanges", "Commentaires", Object.entries(ECHANGES), "Peu importe")}</div>` +
    cases("statut", "Statut", Object.entries(STATUTS)) + cases("sexe", "Genre", memes(SEXES)) + cases("pieces", "Pièces jointes aux séances", Object.entries(PIECES));
}

function pageRecherche(page, sansCurseur) {
  if (Recherche.pour !== Store.moi) { Recherche.f = sansFiltre(); Recherche.pour = Store.moi; }
  const f = Recherche.f;
  page.innerHTML = `<h2>Rechercher ${bulle("Cas, commentaires, formulaires, champs, groupes et membres. La recherche ne montre rien de plus que ce que tu peux lire.")}</h2><input type="search" id="q" placeholder="Un motif, un signe, un point, un nom de membre" aria-label="Rechercher sur tout le site" value="${esc(Recherche.q)}">` +
    `<details class="carte avance"${Recherche.ouvert ? " open" : ""}><summary>Filtres avancés <span class="nb"></span></summary><div id="criteres">${voletFiltres(f)}</div><div class="rang fin"><button type="button" class="principal" id="voir"></button></div></details><div class="rang puces" id="actifs"></div><div id="res"></div>`;
  const rendre = () => {
    const poses = criteresPoses(f);
    $(".avance .nb", page).textContent = poses.length || "";
    $("#actifs").innerHTML = poses.map(([texte], i) => `<button type="button" data-oter="${i}" aria-label="Retirer le filtre : ${esc(texte)}">${esc(texte)} ×</button>`).join("") +
      (poses.length ? `<button type="button" class="discret" data-vider>Tout effacer</button>` : "");
    const q = Recherche.q.trim(), surCas = filtresCas(f);
    $("#voir").textContent = "Voir les résultats";
    if (q.length < 2 && !surCas) { $("#res").innerHTML = `<p class="aide">Tape au moins deux lettres, ou choisis un filtre dans « Les cas ».</p>`; return; }
    const r = resultats(q), pluriel = n => n > 1 ? "s" : "", total = r.sections.reduce((n, s) => n + s.lignes.length, 0);
    $("#voir").textContent = total ? `Voir ${total > 1 ? `les ${total} résultats` : "le résultat"}` : "Aucun résultat";
    $("#res").innerHTML = (surCas ? `<p class="aide">Avec des critères sur les cas, la recherche se limite ${f.rubrique ? "aux cas" : "aux cas et à leurs commentaires"}.</p>` : "") +
      (r.sections.map(s => `<h3>${s.nom} <small>${s.lignes.length}</small></h3>${s.lignes.join("")}`).join("") || `<p class="aide">Rien ne correspond.</p>`) +
      (r.illisibles ? `<p class="aide">${r.illisibles} cas protégé${pluriel(r.illisibles)} écarté${pluriel(r.illisibles)} : non ouvert${pluriel(r.illisibles)}, ${r.illisibles > 1 ? "ils ne peuvent" : "il ne peut"} pas répondre à ces critères.</p>` : "") +
      (r.fermes ? `<p class="aide">${r.fermes} cas protégé${pluriel(r.fermes)} non ouvert${pluriel(r.fermes)} : la recherche n'y porte que sur le titre, le genre, l'âge et le nom de la personne qui a déposé le cas.</p>` : "");
  };
  const lire = e => {
    const c = e.target;
    if (!c.name) return;
    if (c.type === "checkbox") f[c.name] = $$(`#criteres [name="${c.name}"]:checked`).map(x => x.value);
    else f[c.name] = c.name === "sans" ? c.value.trim() : c.value;
    rendre();
  };
  $("#q").oninput = e => { Recherche.q = e.target.value; rendre(); };
  $("#criteres").oninput = lire;
  $("#criteres").onchange = lire;
  $(".avance", page).ontoggle = e => { Recherche.ouvert = e.target.open; };
  $("#voir").onclick = () => { $(".avance", page).open = false; $("#actifs").scrollIntoView({ block: "center" }); };
  $("#actifs").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.oter) criteresPoses(f)[b.dataset.oter][1](); else Recherche.f = sansFiltre();
    pageRecherche(page, true);
  };
  $("#res").onclick = e => { const a = e.target.closest("a[data-p]"); if (a) Surligne.viser(a.getAttribute("href"), Recherche.mots, Recherche.passages[a.dataset.p]); };
  rendre();
  if (!sansCurseur) $("#q").focus();
}
