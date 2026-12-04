"use strict";
/* La loupe : cherche dans tout ce que ce membre a le droit de voir. La saisie et les filtres restent en mémoire, jamais dans l'adresse. */
const sansFiltre = () => ({ mode: "tous", sans: "", rubrique: "", types: [], statut: [], sexe: [], ageMin: "", ageMax: "", salon: "", auteur: "", depuis: "", modele: "", echanges: "", pieces: [], mouvements: [], syndromes: new Set() });
const Recherche = { q: "", ouvert: false, f: sansFiltre(), pour: null };

const TYPES_RESULTATS = ["Cas", "Commentaires", "Syndromes", "Idées de traitement", "Formulaires", "Champs partagés", "Groupes", "Membres"];
const MODES = { tous: "Tous les mots", un: "Au moins un des mots", exact: "L'expression exacte" };
const DEPUIS = { 7: "Depuis une semaine", 31: "Depuis un mois", 92: "Depuis trois mois", 366: "Depuis un an" };
const ECHANGES = { sans: "Sans aucun commentaire", miens: "Que j'ai commentés", neufs: "Avec du nouveau pour moi" };
const PIECES = { photo: "Photo", voix: "Note vocale" };

const plat = s => normaliser(s).replace(/\s+/g, " ").trim();
const rubriqueDe = nom => nom.replace(/^Séance \d+ · /, "");
const rubriques = () => [...new Set(casVisibles().flatMap(c => textesDe(c).map(x => rubriqueDe(x[0]))))].filter(n => n !== "Fiche");

/* un passage autour du premier mot trouvé, mots surlignés (la forme sans accents a la même longueur que le texte) */
function extrait(texte, mots) {
  const t = String(texte).normalize("NFC"), n = normaliser(t);
  const trouves = mots.map(m => n.indexOf(m)).filter(i => i >= 0), debut = trouves.length ? Math.max(0, Math.min(...trouves) - 45) : 0;
  const morceau = t.slice(debut, debut + 150), bas = normaliser(morceau), marques = new Array(morceau.length).fill(false);
  for (const m of mots) for (let i = bas.indexOf(m); i >= 0; i = bas.indexOf(m, i + m.length)) marques.fill(true, i, i + m.length);
  let sortie = "";
  for (let i = 0, j; i < morceau.length; i = j) {
    for (j = i; j < morceau.length && marques[j] === marques[i];) j++;
    const bout = esc(morceau.slice(i, j));
    sortie += marques[i] ? `<mark>${bout}</mark>` : bout;
  }
  return (debut ? "…" : "") + sortie + (debut + 150 < t.length ? "…" : "");
}

/* un critère sur les cas est-il posé ? Les résultats se limitent alors aux cas et à leurs commentaires */
const filtresCas = f => !!(f.rubrique || f.statut.length || f.sexe.length || f.ageMin || f.ageMax || f.salon || f.auteur || f.depuis || f.modele || f.echanges || f.pieces.length || f.mouvements.length || f.syndromes.size);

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
    const surContenu = f.modele || f.pieces.length || f.echanges === "miens", surDiagnostic = f.syndromes.size || f.mouvements.length;
    if (!surContenu && !surDiagnostic) return true;
    const t = contenuDe(c);
    if (!t || (surDiagnostic && !revele(c, t))) { illisibles++; return false; }
    const seances = seancesVues(c, t, revele(c, t)).filter(v => !v.cachee).map(v => v.s);
    if (f.modele && !seances.some(s => s.modele === f.modele)) return false;
    if (f.pieces.length && !seances.some(s => s.medias.some(m => f.pieces.includes(m.type)))) return false;
    if (f.echanges === "miens" && !commentairesVisibles(c).some(m => m.auteur === Store.moi)) return false;
    if (f.syndromes.size && !t.syndromes.some(i => f.syndromes.has(i))) return false;
    return !f.mouvements.length || t.syndromes.some(i => Mouvements.du(i).some(m => f.mouvements.includes(m)));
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
  const ou = textes => textes.find(x => mots.length ? x[0] !== "Titre" && mots.some(m => plat(x[1]).includes(m)) : x[0] === "Motif de consultation") || textes[0];
  const ligne = (href, titre, textes, avant = "") => { const [nom, texte] = ou(textes); return `<a class="carte resultat" href="${href}"><strong>${avant}${esc(titre)}</strong><span class="meta">${esc(nom)}</span><span>${extrait(texte, mots)}</span></a>`; };
  const { gardes: cas, illisibles } = filtrerCas(casVisibles().sort((a, b) => b.activite - a.activite), f);
  const sections = [];
  const ajouter = (nom, lignes, total = lignes.length) => { if (lignes.length) sections.push({ nom, lignes, total }); };

  if (voulu("Cas")) {
    const lus = cas.map(c => [c, textesDe(c).filter(x => !f.rubrique || rubriqueDe(x[0]) === f.rubrique)]);
    ajouter("Cas", lus.filter(([, textes]) => textes.length && tient(textes)).map(([c, textes]) => ligne(`#/cas/${c.id}`, c.titre, textes)));
  }
  if (voulu("Commentaires")) ajouter("Commentaires", cas.flatMap(c => commentairesVisibles(c).map(m => [c, m, [["Commentaire", m.texte], ["Auteur", Store.nom(m.auteur)]]])).filter(x => tient(x[2]))
    .map(([c, m, textes]) => ligne(`#/cas/${c.id}`, c.titre, [[`Commentaire de ${Store.nom(m.auteur)}`, m.texte], ...textes])));

  const ordinaire = f.mode === "tous" && !sans.length;
  if (voulu("Syndromes")) {
    const enTitre = x => mots.every(m => x.titre.includes(m));
    const l = Syndromes.liste.filter(x => contient(plat(x.tout))).sort((a, b) => enTitre(b) - enTitre(a));
    ajouter("Syndromes", l.slice(0, ordinaire && f.types.length !== 1 ? 12 : 40).map(x => ligne(`#/syndromes/${esc(x.id)}`, x.nom,
      [[`${DOMAINES[x.domaine]} · ${x.groupe}`, x.pinyin || x.nom], ...x.sections.map(s => [s.titre, s.texte || (s.items || []).join(" · ") || (s.lignes || []).flat().join(" · ")])], Mouvements.syndrome(x.id))), l.length);
  }
  if (voulu("Idées de traitement")) ajouter("Idées de traitement", Object.entries(Store.db.idees).flatMap(([id, l]) => l.filter(i => !i.signale || i.auteur === moi).map(i => [id, i]))
    .filter(([id, i]) => tient([["", Syndromes.nom(id)], ["", i.texte]])).map(([id, i]) => ligne(`#/syndromes/${esc(id)}`, Syndromes.nom(id), [[`Idée de ${Store.nom(i.auteur)}`, i.texte]], Mouvements.syndrome(id))));

  if (voulu("Formulaires")) {
    const formulaires = Modeles.disponibles().map(m => [m, [["Formulaire", m.quand || m.nom], ["Nom", m.nom], ["Rubriques et champs", m.blocs.flatMap(b => [b.nom, ...b.champs.map(k => Modeles.def(k).nom)]).join(" · ")]]]);
    ajouter("Formulaires", formulaires.filter(x => tient(x[1])).map(([m, textes]) => ligne(`#/formulaires/${m.id}`, m.nom, textes)));
  }
  if (voulu("Champs partagés")) ajouter("Champs partagés", champsPartages().map(c => [c, [["Champ", c.nom], ["Aide", c.aide], ["Choix", c.options.join(" · ")]]]).filter(x => tient(x[1])).map(([c, textes]) => ligne("#/champs", c.nom, textes)));
  if (voulu("Groupes")) ajouter("Groupes", Store.db.groupes.filter(g => (g.membres.includes(moi) || g.createur === moi) && tient([["", g.nom]])).map(g => ligne("#/groupes", g.nom, [["Groupe", g.nom]])));
  if (voulu("Membres")) ajouter("Membres", membresActifs().filter(m => tient([["", m.nom]])).map(m => ligne("#/membres", m.nom, [["Membre", m.nom]])));

  return { sections, ordinaire, illisibles, fermes: mots.length ? cas.filter(c => !contenuDe(c)).length : 0 };
}

/* les critères posés, chacun avec la façon de le retirer */
function criteresPoses(f) {
  const l = [];
  const seul = (k, texte, vide = "") => { if (f[k] !== vide) l.push([texte(f[k]), () => { f[k] = vide; }]); };
  const liste = (k, texte) => f[k].forEach(v => l.push([texte(v), () => { f[k] = f[k].filter(x => x !== v); }]));
  seul("mode", v => MODES[v], "tous");
  seul("sans", v => `Sans : ${v}`);
  seul("rubrique", v => `Dans : ${v}`);
  liste("types", v => v);
  seul("salon", v => (salons().find(s => s.id === v) || { nom: v }).nom);
  seul("auteur", v => `Par ${Store.nom(v)}`);
  seul("ageMin", v => `Âge : dès ${v}`);
  seul("ageMax", v => `Âge : jusqu'à ${v}`);
  seul("depuis", v => DEPUIS[v]);
  seul("modele", v => Modeles.get(v).nom);
  seul("echanges", v => ECHANGES[v]);
  liste("statut", v => STATUTS[v]);
  liste("sexe", v => v);
  liste("pieces", v => PIECES[v]);
  liste("mouvements", v => Mouvements.NOMS[v]);
  f.syndromes.forEach(id => l.push([Syndromes.nom(id), () => f.syndromes.delete(id)]));
  return l;
}

function voletFiltres(f) {
  const choix = (nom, titre, paires, vide) => `<label>${titre}<select name="${nom}">${vide === undefined ? "" : `<option value="">${vide}</option>`}${paires.map(([k, n]) => `<option value="${esc(k)}"${f[nom] === String(k) ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
  const cases = (nom, titre, paires) => `<p class="titre-champ">${titre}</p><div class="cochables">${paires.map(([k, n, avant = ""]) => `<label class="case"><input type="checkbox" name="${nom}" value="${esc(k)}"${f[nom].includes(k) ? " checked" : ""}> <span>${avant}${esc(n)}</span></label>`).join("")}</div>`;
  const cas = casVisibles();
  const auteurs = [...new Set(cas.map(c => c.auteur))].map(id => [id, Store.nom(id)]);
  const employes = new Set(cas.flatMap(c => (contenuDe(c) || { seances: [] }).seances.map(s => s.modele)));
  const formulaires = [...employes].filter(id => Modeles.origine(id)).map(id => [id, Modeles.get(id).nom]);
  const memes = l => l.map(v => [v, v]);
  return `<p class="partie">Les mots</p><div class="grille">${choix("mode", "Correspondance", Object.entries(MODES))}` +
    `<label>Sans ces mots<input name="sans" autocomplete="off" value="${esc(f.sans)}"></label>${choix("rubrique", "Dans une rubrique des cas", memes(rubriques()), "Toutes")}</div>` +
    cases("types", "Montrer seulement", memes(TYPES_RESULTATS)) +
    `<p class="partie">Les cas ${bulle("Dans une même liste, les choix s'additionnent ; d'une liste à l'autre, ils se combinent. Un cas protégé non ouvert, ou un diagnostic encore masqué pour toi, ne répond pas aux critères qui portent dessus.")}</p>` +
    `<div class="grille">${choix("salon", "Salon", salons().map(s => [s.id, s.nom]), "Tous")}${choix("auteur", "Déposé par", auteurs, "Tout le monde")}${choix("depuis", "Date de dépôt", Object.entries(DEPUIS), "Peu importe")}` +
    `${choix("ageMin", "Âge à partir de", memes(AGES), "Peu importe")}${choix("ageMax", "Âge jusqu'à", memes(AGES), "Peu importe")}${choix("modele", "Formulaire utilisé", formulaires, "Peu importe")}${choix("echanges", "Commentaires", Object.entries(ECHANGES), "Peu importe")}</div>` +
    cases("statut", "Statut", Object.entries(STATUTS)) + cases("sexe", "Genre", memes(SEXES)) + cases("pieces", "Pièces jointes aux séances", Object.entries(PIECES)) +
    cases("mouvements", "Mouvement du diagnostic", Object.entries(Mouvements.NOMS).map(([k, n]) => [k, n, Mouvements.pastille(k)])) +
    `<p class="titre-champ">Syndrome retenu</p><div id="rsynd"></div>`;
}

function pageRecherche(page, sansCurseur) {
  if (Recherche.pour !== Store.moi) { Recherche.f = sansFiltre(); Recherche.pour = Store.moi; }
  const f = Recherche.f;
  page.innerHTML = `<h2>Rechercher ${bulle("Cas, commentaires, syndromes, idées de traitement, formulaires, champs, groupes et membres. La recherche ne montre rien de plus que ce que tu peux lire.")}</h2><input type="search" id="q" placeholder="Un motif, un signe, un syndrome, un point, un nom de membre" aria-label="Rechercher sur tout le site" value="${esc(Recherche.q)}">` +
    `<details class="carte avance"${Recherche.ouvert ? " open" : ""}><summary>Filtres avancés <span class="nb"></span></summary><div id="criteres">${voletFiltres(f)}</div><div class="rang fin"><button type="button" class="principal" id="voir"></button></div></details><div class="rang puces" id="actifs"></div><div id="res"></div>`;
  const rendre = () => {
    const poses = criteresPoses(f);
    $(".avance .nb", page).textContent = poses.length || "";
    $("#actifs").innerHTML = poses.map(([texte], i) => `<button type="button" data-oter="${i}" aria-label="Retirer ${esc(texte)}">${esc(texte)} ×</button>`).join("") +
      (poses.length ? `<button type="button" class="discret" data-vider>tout effacer</button>` : "");
    const q = Recherche.q.trim(), surCas = filtresCas(f);
    $("#voir").textContent = "Voir les résultats";
    if (q.length < 2 && !surCas) { $("#res").innerHTML = `<p class="aide">Deux lettres au moins, ou un critère sur les cas.</p>`; return; }
    const r = resultats(q), pluriel = n => n > 1 ? "s" : "", total = r.sections.reduce((n, s) => n + s.total, 0);
    $("#voir").textContent = total ? `Voir ${total > 1 ? `les ${total} résultats` : "le résultat"}` : "Aucun résultat";
    $("#res").innerHTML = (surCas ? `<p class="aide">Avec des critères sur les cas, la recherche se limite ${f.rubrique ? "aux cas" : "aux cas et à leurs commentaires"}.</p>` : "") +
      (r.sections.map(s => `<h3>${s.nom} <small>${s.total}</small></h3>${s.lignes.join("")}` +
        (s.total > s.lignes.length ? (r.ordinaire && !surCas ? `<p><a href="#/syndromes" data-tous>Voir les ${s.total} syndromes</a></p>` : `<p class="aide">Précise la recherche pour voir les ${s.total - s.lignes.length} autres.</p>`) : "")).join("") || `<p class="aide">Rien ne correspond.</p>`) +
      (r.illisibles ? `<p class="aide">${r.illisibles} cas protégé${pluriel(r.illisibles)} ou à diagnostic masqué écarté${pluriel(r.illisibles)} : ces critères ne peuvent pas ${r.illisibles > 1 ? "les" : "le"} lire.</p>` : "") +
      (r.fermes ? `<p class="aide">${r.fermes} cas protégé${pluriel(r.fermes)} non ouvert${pluriel(r.fermes)} : seuls le titre et la fiche sont cherchés.</p>` : "");
    const tous = $("[data-tous]", page);
    if (tous) tous.onclick = () => { Syndromes.filtre = { q, coches: {} }; };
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
  Syndromes.choix($("#rsynd"), f.syndromes, 8, rendre);
  rendre();
  if (!sansCurseur) $("#q").focus();
}
