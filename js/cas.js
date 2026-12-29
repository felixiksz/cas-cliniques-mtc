"use strict";
/* ---------- droits et contenu ---------- */
const peutVoir = c => c.auteur === Store.moi || c.visibilite.tous || c.visibilite.membres.includes(Store.moi) ||
  c.visibilite.groupes.some(g => (Store.db.groupes.find(x => x.id === g) || { membres: [] }).membres.includes(Store.moi));
const casVisibles = () => Store.db.cas.filter(c => peutVoir(c) && (!c.signale || c.auteur === Store.moi) && !Essais.retire(c));
const contenuDe = c => c.protege ? (Secret.ouverts.get(c.id) || {}).contenu : c.contenu;
/* la clé des pièces : en ligne, celle du cas ; sur l'appareil, celle du mot de passe quand il y en a un */
const cleDe = c => c.enligne ? Partage.K(c) : c.protege ? Secret.ouverts.get(c.id).cle : null;
/* un cas d'essai se lit comme le cas d'un autre, même par qui l'a sous son nom, pour qu'on puisse y essayer le masquage */
const estEssai = c => c.essai || c.id === "exemple";
const revele = (c, t) => !t.masque || (c.auteur === Store.moi && !estEssai(c)) || !!t.hypotheses[Store.moi];
/* faux quand un cas en ligne n'a pas pu partir : il est alors revenu à ce qu'a la base */
async function sauverCas(c) {
  if (c.enligne) return Partage.enregistrer(c);
  if (c.protege) { const o = Secret.ouverts.get(c.id); c.chiffre = await Secret.chiffrer(o.cle, o.contenu); }
  Store.sauver();
  return true;
}
function activite(c) { c.activite = Date.now(); c.activitePar = Store.moi; c.vus[Store.moi] = c.activite; }
const toutesPieces = t => [...t.seances.flatMap(s => s.medias), ...t.commentaires.flatMap(m => m.medias || [])];
const blocsSeance = s => Modeles.blocs(Modeles.planDe(s), s.ajouts, s.champs);
/* ce qui reste caché tant que le lecteur n'a pas proposé son hypothèse */
const ciblesMasquees = t => new Set(t.seances.flatMap(s => blocsSeance(s).filter(b => b.masquable).flatMap(b => b.champs.map(k => `${s.id}.${k}`))));
/* derrière la demande d'avis, la place du diagnostic et du traitement : les noms des champs remplis, et sous chacun
   un faux texte flouté. Rien de ce qui est caché n'est écrit dans la page */
const FAUX_TEXTE = "monu seravi nacomer ue lisonna ruve camoniseur avo nermi salune comera ivo ";
function htmlVoile(t) {
  const champs = new Map();
  t.seances.forEach(s => blocsSeance(s).filter(b => b.masquable).forEach(b => b.champs.forEach(k => { if (s.champs[k] && !champs.has(k)) champs.set(k, String(s.champs[k]).length); })));
  if (!champs.size) return "";
  /* le diagnostic puis le traitement en tête, là où l'encadré les laisse voir */
  const rang = k => { const i = ["diagnostic", "principe", "points", "prescription"].indexOf(k); return i < 0 ? 9 : i; };
  const tries = [...champs].sort((a, b) => rang(a[0]) - rang(b[0]));
  /* assez de lignes pour dépasser de l'encadré, en haut comme en bas */
  let l = tries;
  while (l.length < 8) l = l.concat(tries);
  return `<div class="flou" aria-hidden="true">${l.map(([k, n]) => { const long = Math.min(Math.max(n, 45), 150); return `<p><strong>${esc(Modeles.def(k).nom)}</strong><span>${FAUX_TEXTE.repeat(3).slice(0, long)}</span></p>`; }).join("")}</div>`;
}
/* ni salon ouvert, ni groupe, ni personne : le cas n'est qu'à son auteur */
const estPrive = v => !v.tous && !v.membres.length && !v.groupes.length;
const badge = c => `<span class="badge ${c.statut}">${STATUTS[c.statut]}</span>`;

/* ce qu'on peut lire d'un cas, sous la forme [rubrique, texte] : la recherche ne voit rien de plus que la page */
function textesDe(c) {
  const t = contenuDe(c), l = [["Titre", c.titre], ["Fiche", [`${quiEst(c)}`, morpho(t), Store.nom(c.auteur)].filter(Boolean).join(", ")]];
  if (!t) return l;
  const ouvert = revele(c, t);
  const ajouter = (nom, texte) => { if (texte) l.push([nom, texte]); };
  ajouter("Motif de consultation", t.motif); ajouter("J'ai besoin de votre aide pour :", t.question); ajouter("Ce qu'on retient", t.synthese);
  Object.entries(t.terrain).forEach(([k, v]) => ajouter(Modeles.def(k).nom, v));
  seancesVues(c, t, ouvert).forEach(v => v.blocs.forEach(b => b.champs.forEach(k => ajouter(`Séance ${v.n} · ${Modeles.def(k).nom}`, v.s.champs[k]))));
  return l;
}
function commentairesVisibles(c) {
  const t = contenuDe(c);
  if (!t) return [];
  const masquees = revele(c, t) ? new Set() : ciblesMasquees(t);
  return t.commentaires.filter(m => !masquees.has(m.cible) && (!m.signale || m.auteur === Store.moi));
}

/* ---------- les salons ---------- */
const filtreCas = { salon: "ouvert", q: "", statut: "" };
/* le salon ouvert reçoit les cas ouverts à tout le monde ; chaque groupe a le sien */
function salons() {
  const moi = Store.moi;
  return [
    { id: "ouvert", nom: "Salon ouvert", aide: "Les cas ouverts à tout le monde.", tient: c => c.visibilite.tous },
    ...Store.db.groupes.filter(g => g.membres.includes(moi) || g.createur === moi).map(g => ({ id: g.id, groupe: g.id, nom: g.nom, aide: "Les cas réservés à ce groupe.", tient: c => !c.visibilite.tous && c.visibilite.groupes.includes(g.id) })),
    { id: "partages", nom: "Partagés avec moi", aide: "Les cas ouverts à toi en particulier.", discret: true, tient: c => !c.visibilite.tous && c.auteur !== moi && c.visibilite.membres.includes(moi) },
    { id: "miens", nom: "Mes cas", aide: "Les cas que tu as déposés.", tient: c => c.auteur === moi }
  ];
}
const nouveau = c => c.activitePar !== Store.moi && c.activite > (c.vus[Store.moi] || 0);
function pageCas(page) {
  const liste = salons().filter(s => !s.discret || casVisibles().some(s.tient)), salon = liste.find(s => s.id === filtreCas.salon) || liste[0];
  page.innerHTML = Demandes.html() + Place.htmlAlerte() + Annonce.html() + Tuto.htmlInvite() +
    `<div class="rang puces salons" role="group" aria-label="Salons">${liste.map(s => { const n = casVisibles().filter(c => s.tient(c) && nouveau(c)).length; return `<button type="button" data-salon="${esc(s.id)}" class="${s === salon ? "actif" : ""}" aria-pressed="${s === salon}">${esc(s.nom)}${n ? ` · ${n}` : ""}</button>`; }).join("")}</div>` +
    `<div class="rang entre"><h2>${esc(salon.nom)} ${bulle(esc(salon.aide))}</h2><a class="bouton principal" href="#/nouveau${salon.groupe ? "/" + salon.groupe : ""}">+ Déposer un cas</a></div>` + (salon.groupe ? htmlMembresGroupe(Invitations.groupe(salon.groupe)) : "") +
    (Partage.attente && !Coffre.aActiver ? `<p class="aide">${Partage.attente > 1 ? `${Partage.attente} cas ne peuvent pas encore s'ouvrir ici : ils s'ouvriront` : "Un cas ne peut pas encore s'ouvrir ici : il s'ouvrira"} dès qu'un membre qui y a déjà accès sera passé sur le site.${Partage.attenteMiennes ? " Exception : un cas à toi que personne d'autre ne pouvait ouvrir restera fermé." : ""}</p>` : "") +
    `<input type="search" id="q" placeholder="Chercher un motif, un signe, un point" aria-label="Chercher" value="${esc(filtreCas.q)}">` +
    `<div class="rang puces">${[["", "Tous"], ...Object.entries(STATUTS)].map(([k, n]) => `<button type="button" data-s="${k}" class="${k ? "f-" + k : ""}${filtreCas.statut === k ? " actif" : ""}">${n}</button>`).join("")}</div><div id="res"></div><p class="tuto-lien"><a href="#/prise-en-main">Visite guidée</a></p>${Appli.html()}`;
  Appli.brancher(page);
  Demandes.brancher(page, () => pageCas(page));
  Tuto.brancherInvite(() => pageCas(page));
  Annonce.brancher(() => pageCas(page));
  $$("[data-salon]", page).forEach(b => b.onclick = () => { filtreCas.salon = b.dataset.salon; pageCas(page); });
  const trouves = new Map();
  let mots = [];
  const rendre = () => {
    mots = normaliser(filtreCas.q).split(/\s+/).filter(Boolean);
    const l = casVisibles().filter(c => salon.tient(c) && (!filtreCas.statut || c.statut === filtreCas.statut) && (!mots.length || mots.every(m => normaliser(textesDe(c).map(x => x[1]).join(" ")).includes(m))))
      .sort((a, b) => b.activite - a.activite);
    trouves.clear();
    $("#res").innerHTML = l.length ? l.map(c => {
      const t = contenuDe(c), neuf = nouveau(c);
      const passage = mots.length ? textesDe(c).find(x => x[0] !== "Titre" && motsUtiles(mots).some(m => normaliser(x[1]).includes(m))) : null;
      if (mots.length) trouves.set(`#/cas/${c.id}`, passage ? passage[1] : c.titre);
      return `<a class="carte cas s-${c.statut}" href="#/cas/${c.id}"><div class="rang entre titre-cas"><strong>${mots.length ? extrait(c.titre, mots) : esc(c.titre)}</strong>${badge(c)}</div>` +
        `<p class="meta">${esc(quiEst(c))} · par ${esc(Store.nom(c.auteur))} · ${quand(c.date)}</p>` +
        (passage ? `<p><span class="meta">${esc(passage[0].replace(/\s*:$/, ""))} : </span>${extrait(passage[1], mots)}</p>` : t ? `<p>${esc(t.motif)}</p>` : "") +
        `<div class="rang">${c.auteur === Store.moi && estPrive(c.visibilite) ? `<span class="etiquette">Privé</span>` : ""}${c.protege ? `<span class="etiquette">Protégé par mot de passe</span>` : ""}${Partage.actif && !c.enligne ? `<span class="etiquette">${estEssai(c) ? "Cas d'essai" : "Sur cet appareil"}</span>` : ""}` +
        `<span class="meta pousse">${c.nb} commentaire${c.nb > 1 ? "s" : ""}${neuf ? ` · <strong class="neuf">du nouveau</strong>` : ""}${c.signale ? " · signalé" : ""}</span></div></a>`;
    }).join("") : `<p class="aide">${mots.length || filtreCas.statut ? "Aucun cas ne correspond." : "Pas encore de cas dans ce salon."}</p>`;
  };
  $("#q").oninput = e => { filtreCas.q = e.target.value; rendre(); };
  $$("[data-s]", page).forEach(b => b.onclick = () => { filtreCas.statut = b.dataset.s; $$("[data-s]", page).forEach(x => x.classList.toggle("actif", x === b)); rendre(); });
  $("#res").onclick = e => { const a = e.target.closest("a.cas"); if (a) Surligne.viser(a.getAttribute("href"), mots, trouves.get(a.getAttribute("href"))); };
  rendre();
}

/* ---------- un cas ---------- */
/* sur un téléphone, le panneau épinglé commence replié : il ne prend qu'une ligne */
let epingleOuvert = matchMedia("(min-width: 760px)").matches, coteACote = true;
function pageDetail(page, id) {
  const c = Store.cas(id), moi = Store.moi;
  if (!c || !casVisibles().includes(c)) {
    const attend = !c && (Store.db.distant || {})[id];
    page.innerHTML = `<p>${attend ? (Coffre.aActiver ? `Ce cas est chiffré : <a href="#/contact">active d'abord le chiffrement sur cet appareil</a>.` : `Ce cas ne peut pas encore s'ouvrir ici : il s'ouvrira dès qu'un membre qui y a déjà accès sera passé sur le site.${attend.auteur === (Base.session || {}).uid ? " Si personne d'autre ne pouvait l'ouvrir, il restera fermé." : ""}`) : c && c.signale && peutVoir(c) ? "Ce cas a été signalé : il est masqué jusqu'à sa correction." : "Ce cas n'existe pas ou ne t'est pas ouvert."}</p><p><a href="#/cas">Retour aux cas</a></p>`;
    return;
  }
  const auteur = c.auteur === moi, t = contenuDe(c);
  const tete = `<p><a href="#/cas">‹ Cas</a></p><div class="rang entre titre-cas"><h2>${esc(c.titre)}</h2>${badge(c)}</div><p class="meta">${esc(quiEst(c))}${morpho(t) ? ` · ${esc(morpho(t))}` : ""} · par ${esc(Store.nom(c.auteur))} · ${quand(c.date)}</p>` +
    (c.signale ? `<p class="alerte">Signalé : ${esc(c.signale.motif)}. Personne d'autre ne le voit tant que tu ne l'as pas corrigé, avec « Modifier le cas » ou « Modifier la séance ».</p>` : "");
  if (!t) {
    page.innerHTML = tete + `<form class="carte" id="deverrouiller"><p>Ce cas est protégé. Demande le mot de passe à ${esc(Store.nom(c.auteur))}.</p><div class="rang"><input type="password" name="m" aria-label="Mot de passe"><button class="principal">Ouvrir</button></div><p class="erreur"></p></form>`;
    $("#deverrouiller").onsubmit = async e => {
      e.preventDefault();
      try {
        const cle = await Secret.cle(e.target.m.value, c.protege.sel);
        if (c.enligne) await Partage.deverrouiller(c, cle); else Secret.ouverts.set(c.id, { cle, contenu: await Secret.dechiffrer(cle, c.chiffre) });
        pageDetail(page, id);
      }
      catch (err) { $("#deverrouiller .erreur").textContent = "Mot de passe incorrect."; }
    };
    return;
  }
  /* la dernière fois qu'on a ouvert ce cas : les commentaires venus depuis sont nouveaux */
  const avant = c.vus[moi] || 0;
  c.vus[moi] = Date.now(); Store.sauver();
  document.body.classList.add("large");
  const ouvert = revele(c, t);
  let vues = seancesVues(c, t, ouvert);

  /* les rubriques qu'on peut viser par un commentaire */
  const lesCibles = () => [["", "Le cas en général"],
    ...Modeles.champsTerrain(t.ajoutsTerrain, t.terrain).filter(k => t.terrain[k]).map(k => [`terrain.${k}`, Modeles.def(k).nom]),
    ...vues.flatMap(v => v.blocs.flatMap(b => b.champs.map(k => [`${v.s.id}.${k}`, `Séance ${v.n} : ${Modeles.def(k).nom}`])))];
  let cibles = lesCibles();
  const nomCible = k => (cibles.find(x => x[0] === k) || [])[1];
  const surCible = k => commentairesVisibles(c).filter(m => m.cible === k);
  /* l'icône reste pâle tant qu'un champ n'a pas de commentaire, et porte leur nombre dès qu'il en a */
  const boutonCommenter = cible => {
    const nb = surCible(cible).length;
    return boutonIco("commenter", nb ? `${nb} commentaire${nb > 1 ? "s" : ""} : ${nomCible(cible)}` : `Commenter : ${nomCible(cible)}`, `data-cible="${esc(cible)}"`, nb ? "com-plein" : "com-vide", nb ? `<span class="n">${nb}</span>` : "");
  };
  const boutonSeance = s => auteur ? `<span class="gestes">${lienIco("dupliquer", "Dupliquer la séance", `#/cas/${c.id}/seance/${s.id}/copie`)}${lienIco("modifier", "Modifier toute la séance", `#/cas/${c.id}/seance/${s.id}`)}</span>` : boutonIco("signaler", "Signaler la séance", `data-signaler-seance="${s.id}"`);
  const uneParUne = () => vues.map(v => {
    if (v.cachee) return `<div class="carte aide">Séance ${v.n} signalée, en attente de correction.</div>`;
    const s = v.s, blocs = v.blocs.map(b => `<h4 class="rubrique">${esc(b.nom)}</h4><dl class="fiche">${b.champs.map(k => { const d = Modeles.def(k); return `<div><dt><span>${Mouvements.champ(k)}${esc(d.nom)}</span><span class="actions">${boutonCommenter(`${s.id}.${k}`)}${Epingles.bouton(c, t, k, d.nom)}</span></dt><dd>${Champ.afficher(d, s.champs[k], (s.marques || {})[k])}</dd></div>`; }).join("")}</dl>`).join("");
    return `<section class="carte"><div class="rang entre"><h3>Séance ${v.n}${s.delai ? ` <small>${esc(s.delai)}</small>` : ""}</h3>${boutonSeance(s)}</div>${v.n > 1 && Bilan.nom(s) ? `<p><span class="bilan${Bilan.classe(s)}">${Bilan.nom(s)}</span> <small>par rapport à la séance précédente</small></p>` : ""}` +
      `<p class="meta">Formulaire : ${esc(Modeles.nomDe(s))}</p>` +
      (s.signale ? `<p class="alerte">Séance signalée : ${esc(s.signale.motif)}. Modifie-la pour qu'elle redevienne visible.</p>` : "") + blocs + htmlPieces(s.medias) + `</section>`;
  }).join("");
  const masquees = ciblesMasquees(t);
  const commentaires = t.commentaires.filter(m => ouvert || !masquees.has(m.cible)).map(m =>
    m.signale && m.auteur !== moi ? `<div class="com aide">Commentaire signalé, en attente de correction.</div>` :
      `<div class="com${avant && m.auteur !== moi && m.date > avant ? " nouveau-com" : ""}"${m.cible && nomCible(m.cible) ? ` data-vers="${esc(m.cible)}"` : ""}><p class="meta"><strong>${esc(Store.nom(m.auteur))}</strong> · ${quand(m.date)}${avant && m.auteur !== moi && m.date > avant ? ` · <strong class="neuf">nouveau</strong>` : ""}${m.cible && nomCible(m.cible) ? ` <button type="button" class="etiquette vers" title="Voir ce champ">${esc(nomCible(m.cible))} ↑</button>` : ""}</p>` +
      (m.signale ? `<p class="alerte">Signalé : ${esc(m.signale.motif)}. Corrige-le pour qu'il redevienne visible.</p>` : "") + `<p>${paragraphe(m.texte)}</p>${htmlPieces(m.medias)}` +
      `<div class="rang fin">${m.auteur === moi ? boutonIco("modifier", "Modifier mon commentaire", `data-com="corriger" data-m="${m.id}"`) + boutonIco("supprimer", "Supprimer mon commentaire", `data-com="effacer" data-m="${m.id}"`) : boutonIco("signaler", "Signaler ce commentaire", `data-com="signaler" data-m="${m.id}"`)}</div></div>`).join("");

  page.innerHTML = tete +
    (Partage.actif && !c.enligne && auteur && !estEssai(c) ? `<div class="carte question"><p>Ce cas n'existe que sur cet appareil : les autres ne le voient pas.</p><button type="button" class="principal" id="mettre-en-ligne">Mettre en ligne</button></div>` : "") +
    `<div class="dossier"><aside>${t.question ? `<div class="aide-demandee"><div class="aide-texte"><h3>J'ai besoin de votre aide pour&nbsp;:</h3><p>${paragraphe(t.question)}</p></div></div>` : ""}<details class="carte epingle"${epingleOuvert ? " open" : ""}><summary>${esc(quiEst(c))} <small>informations épinglées</small>${morpho(t) ? `<small class="morpho">${esc(morpho(t))}</small>` : ""}</summary><div id="panneau"></div></details></aside><div class="suite">` +
    `<div class="rang actions-cas">${auteur ? `<label class="rang">Statut <select id="statut" class="s-${c.statut}">${Object.entries(STATUTS).map(([k, n]) => `<option value="${k}"${c.statut === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>` : ""}<span class="rang pousse">${boutonIco("lien", "Copier le lien", `id="lien"`)}${boutonIco("comparer", "Comparer", `id="comparer"`)}${auteur ? lienIco("modifier", "Modifier le cas", `#/cas/${c.id}/modifier`) + boutonIco("archiver", "Archiver le cas dans un fichier", `id="archiver"`) + boutonIco("supprimer", "Supprimer le cas", `id="supprimer"`, "danger") : estEssai(c) ? boutonIco("supprimer", "Supprimer ce cas d'essai", `id="supprimer"`, "danger") : boutonIco("signaler", "Signaler ce cas", `id="signaler"`)}${bulle(`${ico("lien")} copier le lien · ${ico("comparer")} comparer${auteur ? ` · ${ico("modifier")} modifier · ${ico("archiver")} archiver dans un fichier · ${ico("supprimer")} supprimer<br>Sur une séance : ${ico("dupliquer")} la dupliquer pour en faire une nouvelle · ${ico("modifier")} la modifier` : estEssai(c) ? ` · ${ico("supprimer")} supprimer ce cas d'essai` : ` · ${ico("signaler")} signaler`}`)}</span></div>` + Place.htmlCas(c) + Archive.note(t) +
    (t.synthese ? `<div class="carte retenir"><h3>Ce qu'on retient</h3><p>${paragraphe(t.synthese)}</p></div>` : "") +
    `<div class="carte"><h3>Motif de consultation</h3><p>${paragraphe(t.motif)}</p></div><div id="detache"></div>` +
    (vues.length > 1 ? `<div class="rang puces" role="group" aria-label="Affichage des séances"><button type="button" data-vue="cote">Évolution</button><button type="button" data-vue="une">Séance par séance</button></div>` : "") +
    `<div id="seances"></div>` +
    (!ouvert ? `<div class="voile">${htmlVoile(t)}<form class="carte question" id="hypothese"><h3>Ton avis avant de voir le diagnostic</h3><p class="aide">Écris d'abord ton diagnostic et ton traitement. Tu verras ensuite ${estEssai(c) ? "ceux prévus pour ce cas d'essai" : `ceux ${esc(de(Store.nom(c.auteur)))}`}, pour comparer.</p><textarea name="t" rows="4" placeholder="Ton diagnostic, ton raisonnement, ton traitement" aria-label="Ton avis"></textarea><p class="erreur"></p><button class="principal">Donner mon avis et voir</button></form></div>` :
      Object.keys(t.hypotheses).length ? `<div class="carte propositions"><h3>Propositions de diag</h3>${Object.entries(t.hypotheses).map(([qui, h]) => `<p><strong>${esc(Store.nom(qui))}</strong> : ${paragraphe(h.texte)}</p>`).join("")}` +
        (estEssai(c) && t.hypotheses[moi] ? `<button type="button" id="remasquer">Masquer à nouveau</button>` : "") + `</div>` : "") +
    /* après tout ce qui se lit d'une séance, diagnostic et traitement compris */
    (auteur ? `<p><a class="bouton ajout" href="#/cas/${c.id}/seance">+ Ajouter une séance</a>${estEssai(c) ? "" : ` <a class="bouton ajout" href="#/importer/cas/${c.id}">Importer d'Itiaki (PDF)</a>`}</p>` : "") +
    `<h3>Commentaires</h3>${commentaires || `<p class="aide">Pas encore de commentaire.</p>`}` +
    `<form class="carte" id="commenter"><select name="cible" aria-label="Champ visé">${cibles.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join("")}</select><textarea name="t" rows="3" placeholder="Ton commentaire" aria-label="Ton commentaire"></textarea><div id="cpieces"></div><p class="erreur"></p><button class="principal">Publier</button></form></div></div>`;

  /* épingler ou changer d'affichage ne recharge pas la page : un commentaire en cours n'est pas perdu */
  const rendreEpingles = () => {
    $("#panneau").innerHTML = htmlPanneau(c, t, ouvert, boutonCommenter);
    $("#detache").innerHTML = htmlTerrainDetache(c, t, boutonCommenter);
    $$("#seances [data-epingle]").forEach(b => { b.outerHTML = Epingles.bouton(c, t, b.dataset.epingle, Modeles.def(b.dataset.epingle).nom); });
  };
  /* venu d'une recherche, on voit tout : le passage trouvé est peut-être dans un champ mis de côté */
  let toutVoir = !!Surligne.cible && Surligne.cible.adresse === location.hash;
  const rendreSeances = () => {
    const cote = coteACote && vues.length > 1, zone = $("#seances");
    zone.innerHTML = cote ? htmlCoteACote(c, t, vues, { boutonCommenter, boutonSeance, ouvert, auteur, caches: toutVoir ? new Set() : Caches.de(c), replis: toutVoir ? new Set() : Replis.de(c) }) : uneParUne();
    suivreEvolution(zone);
    $$("[data-vue]", page).forEach(b => { const actif = (b.dataset.vue === "cote") === cote; b.classList.toggle("actif", actif); b.setAttribute("aria-pressed", actif); });
    afficherPieces(zone, cleDe(c));
  };
  rendreSeances();
  rendreEpingles();

  const refaire = () => pageDetail(page, id);
  $$(".com", page).forEach(z => afficherPieces(z, cleDe(c)));
  /* on arrive sur le premier commentaire nouveau, sauf si l'on vient d'une recherche : elle montre déjà son passage */
  const premier = $(".nouveau-com", page);
  if (premier && !toutVoir) setTimeout(() => premier.isConnected && premier.scrollIntoView({ block: "center" }), 150);
  const bloc = $(".epingle", page);
  /* ouvert ou replié par la recherche : le choix du lecteur ne change pas */
  bloc.ontoggle = () => { if (bloc.dataset.recherche) delete bloc.dataset.recherche; else epingleOuvert = bloc.open; };
  $$("[data-vue]", page).forEach(b => b.onclick = () => { if (!Case.libre()) return; coteACote = b.dataset.vue === "cote"; rendreSeances(); });
  /* redessiner le tableau sans qu'il bouge */
  const surPlace = dessiner => {
    const x = ($(".evo-corps", page) || {}).scrollLeft || 0, y = scrollY;
    dessiner();
    const corps = $(".evo-corps", page);
    if (corps) corps.scrollLeft = x;
    window.scrollTo(0, y);
  };
  const cacher = ids => { if (!Case.libre()) return; Caches.fixer(c, new Set([...(toutVoir ? [] : Caches.de(c)), ...ids])); toutVoir = false; surPlace(rendreSeances); };
  /* replier ou rouvrir : le nom touché reste sous le doigt */
  const replier = cle => {
    if (!Case.libre()) return;
    const l = toutVoir ? new Set() : Replis.de(c), trouver = () => $$("[data-replier]", page).find(b => b.dataset.replier === cle);
    if (l.has(cle)) l.delete(cle); else l.add(cle);
    Replis.fixer(c, l);
    toutVoir = false;
    const y = trouver().getBoundingClientRect().top;
    surPlace(rendreSeances);
    const b = trouver();
    if (b) { window.scrollBy(0, b.getBoundingClientRect().top - y); b.focus({ preventScroll: true }); }
  };
  /* corriger une case : le tableau se redessine sur place, sans bouger, et un commentaire en cours n'est pas perdu */
  const viser = cle => { const [sid, ...reste] = cle.split("."), k = reste.join("."); return { k, seance: () => t.seances.find(x => x.id === sid) }; };
  /* change la séance, enregistre et redessine ; en cas d'échec elle revient à ce qu'elle était. Rend le motif d'un refus. */
  const changer = async (bouton, attribut, seance, faire) => {
    const s = seance();
    if (!s) return "Cette séance n'existe plus : recharge la page.";
    const avant = JSON.stringify([s.champs, s.ajouts, s.signale, s.marques, s.bilan]), cle = bouton.getAttribute(attribut), refus = faire(s);
    if (refus) return refus;
    activite(c);
    let garde = false;
    try { garde = await sauverCas(c); } catch (e) { console.error(e); }
    if (!garde) {
      const x = seance();
      if (x) { const [champs, ajouts, signale, marques, bilan] = JSON.parse(avant); Object.assign(x, { champs, ajouts: ajouts || [] }); if (signale) x.signale = signale; if (marques) x.marques = marques; else delete x.marques; if (bilan === null) delete x.bilan; else x.bilan = bilan; }
      return "Non enregistré : réessaie.";
    }
    if (!page.contains(bouton) && !$(".evo-corps", page)) return "";
    const choix = $("#commenter").cible, choisi = choix.value;
    Case.ouverte = null;
    vues = seancesVues(c, t, ouvert); cibles = lesCibles();
    choix.innerHTML = cibles.map(([q, n]) => `<option value="${esc(q)}">${esc(n)}</option>`).join(""); choix.value = choisi; if (choix.selectedIndex < 0) choix.selectedIndex = 0;
    surPlace(() => { rendreSeances(); rendreEpingles(); });
    const b = $$(`[${attribut}]`, page).find(z => z.getAttribute(attribut) === cle);
    if (b) { b.closest(".evo-val, .evo-seance").classList.add("vise"); b.focus({ preventScroll: true }); }
    toast("Enregistré.");
    return "";
  };
  const editer = bouton => {
    const { k, seance } = viser(bouton.dataset.editer);
    Case.ouvrir(bouton.closest(".evo-val"), Modeles.def(k), seance().champs[k] || "", v => changer(bouton, "data-editer", seance, s => {
      if (!v && !s.medias.length && Object.keys(s.champs).every(x => x === k)) return "C'est la seule réponse de la séance : elle ne peut pas rester vide.";
      ecrireCase(t, s, k, v);
      delete s.signale; delete c.signale;
    }));
  };
  const juger = async bouton => {
    if (!Case.libre()) return;
    const id = bouton.dataset.bilan, seance = () => t.seances.find(x => x.id === id), s = seance(), niveau = await Bilan.demander(s, t.seances.indexOf(s) + 1);
    if (niveau === undefined || niveau === (s.bilan ?? null)) return;
    const refus = await changer(bouton, "data-bilan", seance, x => { if (niveau === null) delete x.bilan; else x.bilan = niveau; });
    if (refus) toast(refus);
  };
  const surligner = bouton => {
    const { k, seance } = viser(bouton.dataset.surligner), s = seance();
    Case.surligner(bouton.closest(".evo-val"), Modeles.def(k), s.champs[k], (s.marques || {})[k] || [], v => changer(bouton, "data-surligner", seance, x => { Marques.poser(x, k, JSON.parse(v)); }));
  };
  $(".dossier", page).onclick = async e => {
    const epingle = e.target.closest("[data-epingle]"), cible = e.target.closest("[data-cible]"), seance = e.target.closest("[data-signaler-seance]");
    const crayon = e.target.closest("[data-editer]");
    const masquer = e.target.closest("[data-cacher]");
    const feutre = e.target.closest("[data-surligner]");
    if (crayon) editer(crayon);
    else if (feutre) surligner(feutre);
    else if (e.target.closest("[data-bilan]")) await juger(e.target.closest("[data-bilan]"));
    else if (e.target.closest("[data-replier]")) replier(e.target.closest("[data-replier]").dataset.replier);
    else if (e.target.closest("[data-tout-replier]")) {
      if (!Case.libre()) return;
      const l = e.target.closest("[data-tout-replier]").dataset.toutReplier;
      Replis.fixer(c, l ? new Set([...(toutVoir ? [] : Replis.de(c)), ...l.split("|")]) : []);
      toutVoir = false; surPlace(rendreSeances);
    }
    else if (masquer) cacher(masquer.dataset.cacher.split("|"));
    else if (e.target.closest("[data-tout-montrer]")) { if (Case.libre()) { Caches.fixer(c, []); surPlace(rendreSeances); } }
    else if (e.target.closest("[data-choisir-champs]")) { if (Case.libre() && await Caches.choisir(c, vues)) { toutVoir = false; surPlace(rendreSeances); } }
    else if (epingle) { await Epingles.basculer(c, t, epingle.dataset.epingle); rendreEpingles(); }
    else if (e.target.closest("[data-avis]")) { const f = $("#hypothese"); f.scrollIntoView({ behavior: "smooth", block: "center" }); f.t.focus({ preventScroll: true }); }
    else if (cible) {
      const k = cible.dataset.cible, deja = surCible(k);
      if (deja.length) {
        const reponse = demander({ titre: nomCible(k), html: deja.map(m => `<div class="com"><p class="meta"><strong>${esc(Store.nom(m.auteur))}</strong> · ${quand(m.date)}</p><p>${paragraphe(m.texte)}</p>${htmlPieces(m.medias)}</div>`).join(""), ok: "Commenter", non: "Fermer" });
        afficherPieces($("#dlg"), cleDe(c));
        if (!await reponse) return;
      }
      const f = $("#commenter"); f.cible.value = k; f.scrollIntoView({ behavior: "smooth", block: "center" }); f.t.focus({ preventScroll: true });
    }
    else if (seance) { const s = await signalement(); if (s) { t.seances.find(x => x.id === seance.dataset.signalerSeance).signale = s; await sauverCas(c); refaire(); } }
    else {
      /* toucher un commentaire mène au champ dont il parle ; ses boutons, photos et vocaux gardent leur rôle */
      const com = e.target.closest(".com[data-vers]");
      if (com && (e.target.closest(".vers") || (!e.target.closest("button, a, audio, img") && !String(getSelection())))) allerAuChamp(com.dataset.vers);
    }
  };
  const allerAuChamp = k => {
    /* un commentaire sur un champ mis de côté ou replié le fait revenir */
    const id = k.slice(k.indexOf(".") + 1), caches = Caches.de(c), replis = Replis.de(c), rub = "#" + (lignesCommunes(vues).find(b => b.champs.includes(id)) || {}).id;
    if (!toutVoir && coteACote && !k.startsWith("terrain.") && (caches.has(id) || replis.has(id) || replis.has(rub)) && Case.libre()) {
      caches.delete(id); replis.delete(id); replis.delete(rub);
      Caches.fixer(c, caches); Replis.fixer(c, replis); surPlace(rendreSeances);
    }
    /* sa place dans le cas ; à défaut, dans les informations épinglées */
    const reperes = $$("[data-cible]", page).filter(b => b.dataset.cible === k);
    const repere = reperes.find(b => !b.closest(".epingle")) || reperes[0];
    if (!repere) return toast("Ce champ n'est pas affiché ici.");
    const champ = repere.closest(".evo-val, .fiche > div, .champ-terrain, .epingle-champ"), panneau = $(".epingle", page);
    if (champ.closest(".epingle")) panneau.open = true;
    else if (innerWidth < 760) panneau.open = false;
    /* le panneau replié ou déplié change la hauteur de la page : on vise ensuite */
    setTimeout(() => {
      champ.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      champ.classList.remove("vise"); void champ.offsetWidth; champ.classList.add("vise");
    }, 60);
  };
  const pieces = zonePieces($("#cpieces"));
  if ($("#mettre-en-ligne")) $("#mettre-en-ligne").onclick = async e => {
    const bouton = e.target;
    bouton.disabled = true;
    const neuf = await Partage.publier(c);
    if (neuf) { toast("Cas mis en ligne."); Rappel.proposer(); location.hash = "#/cas/" + neuf; } else bouton.disabled = false;
  };
  $("#comparer").onclick = () => { Comparer.ajouter(c.id); location.hash = "#/comparer"; };
  $("#lien").onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); toast(c.protege ? "Lien copié. Envoie le mot de passe à part." : "Lien copié."); }
    catch (e) { await demander({ titre: "Lien du cas", texte: location.href }); }
  };
  if (auteur) {
    $("#archiver").onclick = async () => { if (await Archive.lancer(c, t)) refaire(); };
    $("#statut").onchange = async e => {
      c.statut = e.target.value;
      if (c.statut === "clos") { const s = await demander({ titre: "Ce qu'on retient", texte: "Cette synthèse restera épinglée en haut du cas.", champ: "zone", valeur: t.synthese, ok: "Clore le cas", non: t.synthese ? "Clore sans la modifier" : "Clore sans synthèse" }); if (s) t.synthese = s; }
      activite(c); await sauverCas(c); refaire();
    };
    $("#supprimer").onclick = async () => {
      if (!await demander({ titre: "Supprimer ce cas ?", texte: "Le cas, ses photos, ses notes vocales et ses commentaires seront effacés définitivement.", ok: "Supprimer" })) return;
      if (c.enligne) { if (!await tenter(() => Partage.effacer(c))) return; }
      else {
        for (const p of toutesPieces(t)) await Medias.supprimer(p.id);
        Store.db.cas.splice(Store.db.cas.indexOf(c), 1); Store.sauver();
      }
      location.hash = "#/cas";
    };
  } else if (!estEssai(c)) $("#signaler").onclick = async () => { const s = await signalement(); if (s) { c.signale = s; if (await sauverCas(c)) { location.hash = "#/cas"; toast("Cas signalé et masqué."); } else refaire(); } };
  /* un cas d'essai n'est supprimé que pour qui le demande : il reste là pour les autres, et pour les nouveaux */
  if (estEssai(c)) $("#supprimer").onclick = async () => {
    if (!await demander({ titre: "Supprimer ce cas d'essai ?", texte: "Il disparaît pour toi seulement : les autres membres le gardent, et les nouveaux l'auront aussi. La visite guidée permet de le faire revenir.", ok: "Supprimer" })) return;
    Essais.retirer(c.id);
    location.hash = "#/cas";
  };
  $$("[data-com]", page).forEach(b => b.onclick = async () => {
    const m = t.commentaires.find(x => x.id === b.dataset.m);
    if (b.dataset.com === "corriger") { const v = await demander({ titre: "Modifier le commentaire", champ: "zone", valeur: m.texte }); if (!v) return; m.texte = v; delete m.signale; }
    if (b.dataset.com === "effacer") { if (!await demander({ titre: "Supprimer ce commentaire ?", ok: "Supprimer" })) return; for (const p of m.medias || []) await Medias.supprimer(p.id); t.commentaires.splice(t.commentaires.indexOf(m), 1); c.nb = t.commentaires.length; }
    if (b.dataset.com === "signaler") { const s = await signalement(); if (!s) return; m.signale = s; }
    await sauverCas(c); refaire();
  });
  let publication = false;
  $("#commenter").onsubmit = async e => {
    e.preventDefault();
    if (publication) return;
    const f = e.target, texte = f.t.value.trim();
    const trouves = identifiants([texte]);
    if (trouves.length) { $("#commenter .erreur").textContent = "À retirer avant de publier : " + trouves.join(", "); return; }
    publication = true;
    await pieces.arreter();
    const medias = await pieces.enregistrer(cleDe(c));
    if (!texte && !medias.length) { publication = false; $("#commenter .erreur").textContent = "Écris un commentaire, ou joins une photo ou une note vocale."; return; }
    t.commentaires.push({ id: uid(), auteur: moi, date: Date.now(), cible: f.cible.value, texte, medias });
    c.nb = t.commentaires.length; activite(c);
    if (!await sauverCas(c)) { publication = false; $("#commenter .erreur").textContent = "Non publié : réessaie."; return; }
    Rappel.proposer();
    refaire();
  };
  if (!ouvert) {
    $("#hypothese").onsubmit = async e => {
      e.preventDefault();
      const texte = e.target.t.value.trim();
      if (!texte) { $("#hypothese .erreur").textContent = "Écris ton avis d'abord."; return; }
      t.hypotheses[moi] = { texte, date: Date.now() };
      activite(c);
      if (!await sauverCas(c)) { $("#hypothese .erreur").textContent = "Non enregistré : réessaie."; return; }
      refaire();
    };
  }
  if ($("#remasquer")) $("#remasquer").onclick = async () => { delete t.hypotheses[moi]; await sauverCas(c); refaire(); };
}

/* ---------- formulaires ---------- */
/* l'identifiant d'un encadré ne doit reprendre le nom d'aucune case : « f.accord » ne désignerait plus la case seule */
const htmlAccord = `<fieldset class="carte" id="avant-publier"><legend>Avant de publier</legend><label class="case"><input type="checkbox" name="accord"> Ni nom, ni date de naissance, ni lieu ou métier précis, ni visage ; la personne soignée est d'accord.</label><label class="case" data-faux hidden><input type="checkbox" name="faux"> Ce qui est repéré ci-dessous n'identifie personne.</label></fieldset>`;
function controler(f, textes) {
  const erreur = $(".erreur.fin", f);
  if (!f.accord.checked) { erreur.textContent = "Coche d'abord la case sur l'anonymat."; return false; }
  const trouves = identifiants(textes);
  if (trouves.length && !f.faux.checked) { $("[data-faux]", f).hidden = false; erreur.textContent = "Ceci pourrait identifier quelqu'un : " + trouves.join(", "); return false; }
  erreur.textContent = "";
  return true;
}

function pageFormulaire(page, id, groupe) {
  const c = id ? Store.cas(id) : null, t = c ? contenuDe(c) : null;
  if (id && (!c || c.auteur !== Store.moi || !t)) { location.hash = "#/cas/" + id; return; }
  if (!c && Partage.actif && Coffre.aActiver) { page.innerHTML = `<h2>Déposer un cas</h2><p class="carte question">Les cas sont chiffrés : <a href="#/contact">active d'abord le chiffrement sur cet appareil</a>, avec ton mot de passe.</p>`; return; }
  /* les séances lues dans des PDF : elles remplissent la page, à relire avant de publier */
  const lot = c ? null : Import.lot, versImport = "#/importer" + (groupe ? "/groupe/" + groupe : "");
  const v = c ? c.visibilite : { tous: !groupe, membres: [], groupes: groupe ? [groupe] : [] };
  const coche = b => b ? " checked" : "";
  const choisir = (liste, v0) => [...new Set([...liste, ...(v0 ? [v0] : [])])].map(x => `<option${x === v0 ? " selected" : ""}>${esc(x)}</option>`).join("");
  page.innerHTML = `<p><a href="#/${c ? "cas/" + c.id : "cas"}">‹ Retour</a></p><h2>${c ? "Modifier le cas" : "Déposer un cas"}</h2>${lot ? Import.resume(lot) : c ? "" : `<p><a class="bouton ajout" href="${versImport}">Importer d'Itiaki (PDF)</a></p>`}<form id="f" novalidate>` +
    `<div class="carte"><label>Titre ${bulle("Il reste visible même si le cas est protégé.")}<input name="titre" value="${esc(c ? c.titre : "")}"></label>` +
    `<div class="rang"><label>Genre<select name="sexe"><option value="">Choisir</option>${choisir(SEXES, c && c.sexe)}</select></label><label>Tranche d'âge<select name="age"><option value="">Choisir</option>${choisir(AGES, c && c.age)}</select></label></div>` +
    `<div class="rang"><label>Taille, à peu près (facultatif)<select name="taille"><option value="">Non précisée</option>${choisir(TAILLES, t && t.taille)}</select></label><label>Poids, à peu près (facultatif)<select name="poids"><option value="">Non précisé</option>${choisir(POIDS, t && t.poids)}</select></label></div>` +
    `<label>Motif de consultation<textarea name="motif" rows="2">${esc(t ? t.motif : lot ? lot.motif : "")}</textarea></label>` +
    `<label>J'ai besoin de votre aide pour&nbsp;: (facultatif)<textarea name="question" rows="2">${esc(t ? t.question : "")}</textarea></label></div>` + `<div id="terrain"></div>` +
    (c ? "" : lot ? `<h3>Séances</h3><div id="seances-import"></div>` : `<h3>Première séance ${bulle("Tout est facultatif : ouvre seulement les rubriques utiles.")}</h3><div id="seance"></div><div class="carte"><div id="pieces"></div></div>`) +
    `<div class="carte"><label class="case"><input type="checkbox" name="masque"${coche(t && t.masque)}> <span>Masquer diagnostic et traitement ${bulle("Chaque personne ne les voit qu'après avoir donné son avis.")}</span></label></div>` +
    `<fieldset class="carte" id="qui-voit"><legend>Qui peut voir ce cas</legend><label class="case"><input type="radio" name="portee" value="tous"${coche(v.tous)}> Tout le monde, dans le salon ouvert</label><label class="case"><input type="radio" name="portee" value="choix"${coche(!v.tous && !(c && estPrive(v)))}> Seulement des groupes ou des personnes</label><label class="case"><input type="radio" name="portee" value="moi"${coche(!!c && estPrive(v))}> Moi seulement</label>` +
    `<div id="choix"${v.tous || (c && estPrive(v)) ? " hidden" : ""}><p class="aide">Groupes</p>${Store.db.groupes.filter(g => (g.membres.includes(Store.moi) || g.createur === Store.moi) && !(g.aCreer && (c ? c.enligne : Partage.actif))).map(g => `<label class="case"><input type="checkbox" name="groupe" value="${g.id}"${coche(v.groupes.includes(g.id))}> ${esc(g.nom)} <small>${g.membres.length} personne${g.membres.length > 1 ? "s" : ""}</small></label>`).join("") || `<p class="aide">Aucun groupe.</p>`}` +
    `<p class="aide">Personnes</p>${membresActifs().filter(m => m.id !== Store.moi).map(m => `<label class="case"><input type="checkbox" name="membre" value="${m.id}"${coche(v.membres.includes(m.id))}> ${esc(m.nom)}</label>`).join("")}</div>` +
    `<label class="case"><input type="checkbox" name="protege"${coche(c && c.protege)}> Protéger par un mot de passe</label><div id="mdp"${c && c.protege ? "" : " hidden"}><label>${c && c.protege ? "Nouveau mot de passe (vide : inchangé)" : "Mot de passe (8 caractères au moins)"}<input type="password" name="motdepasse" autocomplete="new-password"></label><p class="aide">Un mot de passe oublié ne se retrouve pas : le contenu serait perdu.</p></div></fieldset>` +
    htmlAccord + `<p class="erreur fin"></p><button class="principal">${c ? "Enregistrer" : "Publier le cas"}</button></form>`;
  const f = $("#f");
  const pieces = c || lot ? null : zonePieces($("#pieces"));
  const zTerrain = zoneChamps($("#terrain"), { terrain: true, ouvert: true, valeurs: t ? t.terrain : lot ? Itiaki.epingler({}, lot.seances, 1) : {}, ajouts: t ? t.ajoutsTerrain || [] : [] });
  const zSeance = c || lot ? null : zoneChamps($("#seance")), zLot = lot ? Import.zone($("#seances-import"), lot) : null;
  $$("[name=portee]", f).forEach(r => r.onchange = () => { $("#choix").hidden = f.portee.value !== "choix"; });
  f.protege.onchange = () => { $("#mdp").hidden = !f.protege.checked; };
  let enCours = false;
  f.onsubmit = async e => {
    e.preventDefault();
    if (enCours) return;
    const erreur = $(".erreur.fin", f), titre = f.titre.value.trim(), motif = f.motif.value.trim(), question = f.question.value.trim(), mdp = f.motdepasse.value;
    if (!titre || !f.sexe.value || !f.age.value || !motif) { erreur.textContent = "Il manque le titre, le genre, la tranche d'âge ou le motif."; return; }
    const visibilite = f.portee.value !== "choix" ? { tous: f.portee.value === "tous", membres: [], groupes: [] } : { tous: false, membres: $$("[name=membre]:checked", f).map(x => x.value), groupes: $$("[name=groupe]:checked", f).map(x => x.value) };
    if (f.portee.value === "choix" && estPrive(visibilite)) { erreur.textContent = "Choisis au moins un groupe ou une personne."; return; }
    if (f.protege.checked && !(c && c.protege && !mdp) && mdp.length < 8) { erreur.textContent = "Le mot de passe doit compter au moins 8 caractères."; return; }
    const importees = lot ? zLot.lire() : null, seance = c || lot ? null : zSeance.lire(), epingle = zTerrain.lire(), terrain = epingle.champs;
    if (lot && !importees.length) { erreur.textContent = "Aucune séance à importer."; return; }
    if (!controler(f, [titre, motif, question, ...Object.values(terrain), ...Object.values(seance ? seance.champs : {}), ...(importees || []).flatMap(s => [s.delai, ...Object.values(s.champs)])])) return;
    enCours = true;
    const contenu = t || { motif: "", question: "", masque: false, seances: [], commentaires: [], hypotheses: {}, synthese: "" };
    Object.assign(contenu, { motif, question, terrain, ajoutsTerrain: epingle.ajouts, masque: f.masque.checked, taille: f.taille.value, poids: f.poids.value });
    const cas = c || { id: uid(), auteur: Store.moi, date: Date.now(), statut: question ? "avis" : "suivi", nb: 0, vus: {}, protege: null, ...(Partage.actif ? { enligne: true } : {}) };
    if (!c && cas.enligne) await Partage.nouveau(cas);
    const ancienne = c && c.protege ? Secret.ouverts.get(c.id).cle : null;
    let passe = ancienne, protege = cas.protege;
    if (!f.protege.checked) { passe = null; protege = null; }
    else if (mdp) {
      protege = { sel: Secret.sel() }; passe = await Secret.cle(mdp, protege.sel);
      if (cas.enligne) protege.boite = await Secret.chiffrer(passe, Partage.etats.get(cas.id).k);
    }
    /* en ligne, les pièces gardent la clé du cas : le mot de passe ne protège que celle-ci */
    const cle = cas.enligne ? Partage.K(cas) : passe;
    if (c && !cas.enligne && passe !== ancienne) for (const p of toutesPieces(contenu)) { const b = await Medias.lire(p.id, ancienne); if (b) await Medias.ecrire(p.id, b, passe); }
    if (lot) contenu.seances.push(...importees);
    else if (!c) { await pieces.arreter(); contenu.seances.push({ id: uid(), delai: "", ...seance, medias: await pieces.enregistrer(cle) }); }
    Object.assign(cas, { titre, sexe: f.sexe.value, age: f.age.value, visibilite, protege });
    delete cas.signale;
    if (protege) { delete cas.contenu; Secret.ouverts.set(cas.id, { cle: passe, contenu }); }
    else { cas.contenu = contenu; delete cas.chiffre; Secret.ouverts.delete(cas.id); }
    activite(cas);
    if (!c) Store.db.cas.push(cas);
    if (!await sauverCas(cas)) { enCours = false; erreur.textContent = "Non enregistré : réessaie."; return; }
    Import.lot = null;
    if (!c) Rappel.proposer();
    location.hash = "#/cas/" + cas.id;
  };
}

function pageSeance(page, id, sid, copie = false) {
  const c = Store.cas(id), t = c ? contenuDe(c) : null;
  if (!t || c.auteur !== Store.moi) { location.hash = "#/cas/" + id; return; }
  const visee = sid ? t.seances.find(x => x.id === sid) : null;
  /* dupliquer : une nouvelle séance remplie comme celle-là, à corriger ; ses photos et vocaux restent à leur date */
  const s = copie ? null : visee, modele0 = copie ? visee : null;
  const n = s ? t.seances.indexOf(s) + 1 : t.seances.length + 1;
  page.innerHTML = `<p><a href="#/cas/${c.id}">‹ ${esc(c.titre)}</a></p><h2>${s ? "Modifier la séance" : "Nouvelle séance"} ${n}</h2>` +
    (modele0 ? `<p class="aide">Reprise de la séance ${t.seances.indexOf(modele0) + 1} : corrige ou complète ce qui a changé. Les photos et notes vocales ne sont pas reprises.</p>` : "") + `<form id="f" novalidate>` +
    (n > 1 ? `<div class="carte"><label>Délai depuis la séance précédente<input name="delai" placeholder="une semaine après" value="${esc(s ? s.delai : "")}"></label></div>` : `<input type="hidden" name="delai">`) +
    `<div id="terrain"></div><div id="seance"></div><div class="carte"><div id="pieces"></div></div>` + htmlAccord + `<p class="erreur fin"></p><button class="principal">Enregistrer la séance</button></form>`;
  const f = $("#f"), pieces = zonePieces($("#pieces"), s ? s.medias : []);
  /* une nouvelle séance reprend le formulaire et les champs ajoutés de la précédente */
  const base = s || modele0 || t.seances[t.seances.length - 1] || {}, remplie = s || modele0;
  const zTerrain = zoneChamps($("#terrain"), { terrain: true, valeurs: t.terrain, ajouts: t.ajoutsTerrain || [] });
  const zSeance = zoneChamps($("#seance"), { modele: base.modele, plan: remplie ? Modeles.planDe(remplie) : null, valeurs: remplie ? { ...remplie.champs } : {}, ajouts: base.ajouts || [] });
  let enCours = false;
  f.onsubmit = async e => {
    e.preventDefault();
    if (enCours) return;
    const { modele, plan, champs, ajouts } = zSeance.lire(), epingle = zTerrain.lire(), terrain = epingle.champs, delai = f.delai.value.trim();
    if (!controler(f, [delai, ...Object.values(terrain), ...Object.values(champs)])) return;
    enCours = true;
    await pieces.arreter();
    const medias = await pieces.enregistrer(cleDe(c));
    const trie = o => JSON.stringify(Object.entries(o).sort());
    const terrainChange = trie(terrain) !== trie(t.terrain);
    if (!Object.keys(champs).length && !medias.length && !terrainChange) { enCours = false; $(".erreur.fin", f).textContent = "La séance est vide."; return; }
    t.terrain = terrain; t.ajoutsTerrain = epingle.ajouts;
    const reprise = s && t.seances.find(x => x.id === s.id);
    if (reprise) { Object.assign(reprise, { delai, modele, plan, champs, ajouts, medias }); delete reprise.signale; } else if (Object.keys(champs).length || medias.length) t.seances.push({ id: uid(), delai, modele, plan, champs, ajouts, medias });
    delete c.signale; activite(c);
    if (!await sauverCas(c)) { enCours = false; $(".erreur.fin", f).textContent = "Non enregistré : réessaie."; return; }
    location.hash = "#/cas/" + c.id;
  };
}
