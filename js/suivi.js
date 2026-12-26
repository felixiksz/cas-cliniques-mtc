"use strict";
/* Ce qui reste sous les yeux : le panneau épinglé, et les séances côte à côte pour suivre l'évolution. */

/* L'auteur épingle pour tous ceux qui ouvrent le cas ; un lecteur n'épingle que pour lui.
   Clés : « terrain.x » pour une information de terrain (épinglée d'office), « x » pour un champ des séances. */
const Epingles = {
  est(c, t, cle) {
    const perso = c.auteur === Store.moi ? {} : (Store.db.epingles || {})[`${Store.moi}:${c.id}`] || {};
    for (const choix of [perso, t.epingles || {}]) if (cle in choix) return choix[cle];
    return cle.startsWith("terrain.");
  },
  async basculer(c, t, cle) {
    const v = !this.est(c, t, cle);
    if (c.auteur === Store.moi) { (t.epingles = t.epingles || {})[cle] = v; await sauverCas(c); return; }
    const tout = Store.db.epingles = Store.db.epingles || {}, ici = `${Store.moi}:${c.id}`;
    (tout[ici] = tout[ici] || {})[cle] = v;
    Store.sauver();
  },
  bouton(c, t, cle, nom) {
    const oui = this.est(c, t, cle), action = oui ? "désépingler" : "épingler";
    return boutonIco(oui ? "desepingler" : "epingler", `${action[0].toUpperCase() + action.slice(1)} : ${nom}`, `data-epingle="${esc(cle)}"`);
  }
};

/* les champs que chacun met de côté dans l'évolution d'un cas, pour mieux regarder les autres : sa vue seule, sur cet
   appareil. Rien n'est effacé, et personne d'autre ne le voit. */
const Caches = {
  OU: "champsCaches",
  cle: c => `${Store.moi}:${c.id}`,
  de(c) { return new Set((Store.db[this.OU] || {})[this.cle(c)] || []); },
  fixer(c, ids) {
    const tout = Store.db[this.OU] = Store.db[this.OU] || {}, l = [...ids];
    if (l.length) tout[this.cle(c)] = l; else delete tout[this.cle(c)];
    Store.sauver();
  },
  /* la liste des champs à cocher, par rubrique ; vrai si le choix a changé */
  async choisir(c, vues) {
    const blocs = lignesCommunes(vues), caches = this.de(c), coche = oui => oui ? " checked" : "";
    const reponse = demander({ titre: "Champs affichés", ok: "Appliquer", html: `<p class="aide">Ce choix ne change que ta vue de ce cas, sur cet appareil.</p><div class="rang"><button type="button" class="discret" data-tous="oui">Tout cocher</button><button type="button" class="discret" data-tous="">Tout décocher</button></div>` +
      `<div class="defile choix-champs">${blocs.map(b => `<fieldset><label class="case"><input type="checkbox" data-rubrique> <strong>${esc(b.nom)}</strong></label>${b.champs.map(k => `<label class="case"><input type="checkbox" data-montrer="${esc(k)}"${coche(!caches.has(k))}> ${esc(Modeles.def(k).nom)}</label>`).join("")}</fieldset>`).join("")}</div>` });
    const d = $("#dlg"), cases = z => $$("[data-montrer]", z);
    const accorder = () => $$("fieldset", d).forEach(z => { const l = cases(z), n = l.filter(x => x.checked).length, r = $("[data-rubrique]", z); r.checked = n === l.length; r.indeterminate = n > 0 && n < l.length; });
    $$("[data-tous]", d).forEach(b => b.onclick = () => { cases(d).forEach(x => { x.checked = !!b.dataset.tous; }); accorder(); });
    $(".choix-champs", d).onchange = e => { if ("rubrique" in e.target.dataset) cases(e.target.closest("fieldset")).forEach(x => { x.checked = e.target.checked; }); accorder(); };
    accorder();
    if (!await reponse) return false;
    const vus = new Set(blocs.flatMap(b => b.champs));
    this.fixer(c, [...[...caches].filter(k => !vus.has(k)), ...cases(d).filter(x => !x.checked).map(x => x.dataset.montrer)]);
    return true;
  }
};

/* même chose pour ce qui est replié : il n'en reste que le nom, qu'on touche pour rouvrir. Un champ se note par son
   identifiant, une rubrique par « # » et le sien. */
const Replis = { ...Caches, OU: "champsReplies" };

/* les séances telles que ce lecteur peut les voir */
const seancesVues = (c, t, ouvert) => t.seances.map((s, i) => {
  const cachee = !!s.signale && c.auteur !== Store.moi;
  return { s, n: i + 1, cachee, blocs: cachee ? [] : blocsSeance(s).filter(b => ouvert || !b.masquable).map(b => ({ ...b, champs: b.champs.filter(k => s.champs[k]) })).filter(b => b.champs.length) };
});

/* réunit les rubriques de toutes les séances : un même champ n'occupe qu'une ligne. Le traitement vient en premier. */
function lignesCommunes(vues) {
  const blocs = [], places = new Map(), reste = b => b.id.startsWith("autres");
  for (const v of vues) {
    let apres = -1;
    for (const b of v.blocs) {
      let i = blocs.findIndex(x => x.id === b.id);
      if (i < 0) { i = apres + 1; blocs.splice(i, 0, { id: b.id, nom: b.nom, champs: [] }); }
      apres = i;
      for (const k of b.champs) {
        const p = places.get(k);
        if (p === undefined) blocs[i].champs.push(k);
        /* rangé faute de mieux dans une séance, à sa place dans une autre : c'est sa place qui compte */
        else if (reste(p) && !reste(blocs[i])) { p.champs.splice(p.champs.indexOf(k), 1); blocs[i].champs.push(k); }
        else continue;
        places.set(k, blocs[i]);
      }
    }
  }
  return blocs.filter(b => b.champs.length).sort((a, b) => rangBloc(a) - rangBloc(b));
}
/* par l'identifiant dans les formulaires du site, par le nom dans ceux créés d'après un PDF */
const rangBloc = b => b.id === "traitement" || /^traitement/i.test(b.nom) ? 0 : b.id === "pharma" || /^pharma/i.test(b.nom) ? 1 : b.id.startsWith("autres") ? 3 : 2;
const marquesDe = (v, k) => (v.s.marques || {})[k];
const valeurDe = (v, k) => v.blocs.some(b => b.champs.includes(k)) ? v.s.champs[k] : "";

/* pour une échelle ou un nombre : l'écart avec la dernière séance qui renseigne le champ */
function ecart(vues, i, k) {
  const d = Modeles.def(k);
  if (d.type !== "echelle" && d.type !== "nombre") return "";
  const avant = vues.slice(0, i).reverse().find(v => valeurDe(v, k));
  if (!avant) return "";
  const x = Math.round((parseFloat(valeurDe(vues[i], k)) - parseFloat(valeurDe(avant, k))) * 100) / 100;
  if (!Number.isFinite(x)) return "";
  return ` <span class="ecart">${x > 0 ? "+" : x < 0 ? "−" : "="}${x ? String(Math.abs(x)).replace(".", ",") : ""}</span>`;
}

/* contenu du panneau : terrain épinglé, puis champs des séances épinglés avec leur valeur à chaque séance */
function htmlPanneau(c, t, ouvert, boutonCommenter) {
  const vues = seancesVues(c, t, ouvert);
  const terrain = Modeles.champsTerrain(t.ajoutsTerrain, t.terrain).filter(k => t.terrain[k] && Epingles.est(c, t, `terrain.${k}`)).map(k => {
    const d = Modeles.def(k);
    return `<div class="epingle-champ"><dt>${esc(d.nom)}</dt><dd>${Champ.afficher(d, t.terrain[k])}</dd><div class="actions">${boutonCommenter(`terrain.${k}`)}${Epingles.bouton(c, t, `terrain.${k}`, d.nom)}</div></div>`;
  });
  const suivis = lignesCommunes(vues).flatMap(b => b.champs).filter(k => Epingles.est(c, t, k)).map(k => {
    const d = Modeles.def(k);
    const valeurs = vues.map((v, i) => valeurDe(v, k) ? `<dd><span class="num">S${v.n}</span> ${Champ.afficher(d, valeurDe(v, k), marquesDe(v, k))}${ecart(vues, i, k)}</dd>` : "").join("");
    return `<div class="epingle-champ"><dt>${Mouvements.champ(k)}${esc(d.nom)}</dt>${valeurs}<div class="actions">${Epingles.bouton(c, t, k, d.nom)}</div></div>`;
  });
  const tout = [...terrain, ...suivis].join("");
  return (tout ? `<dl>${tout}</dl>` : `<p class="aide">Rien d'épinglé pour l'instant.</p>`) +
    `<p>${bulle(`${ico("commenter")} commenter · ${ico("epingler")} épingler ici · ${ico("desepingler")} désépingler.<br>${c.auteur === Store.moi ? "Ce que tu épingles ou désépingles vaut pour toutes les personnes qui ouvrent ce cas." : "Ce que tu épingles ou désépingles ne change que ton affichage."}`)}</p>`;
}

/* le terrain désépinglé reste lisible dans le cas */
function htmlTerrainDetache(c, t, boutonCommenter) {
  const l = Modeles.champsTerrain(t.ajoutsTerrain, t.terrain).filter(k => t.terrain[k] && !Epingles.est(c, t, `terrain.${k}`));
  return l.length ? `<div class="carte"><h3>Autres informations de terrain</h3><dl>${l.map(k => {
    const d = Modeles.def(k);
    return `<div class="champ-terrain"><dt>${esc(d.nom)} ${boutonCommenter(`terrain.${k}`)}${Epingles.bouton(c, t, `terrain.${k}`, d.nom)}</dt><dd>${Champ.afficher(d, t.terrain[k])}</dd></div>`;
  }).join("")}</dl></div>` : "";
}

/* l'avis global de l'auteur sur une séance, comparée à la précédente : s.bilan, de 2 (beaucoup mieux) à -2 */
const Bilan = {
  NIVEAUX: [[2, "Beaucoup mieux"], [1, "Un peu mieux"], [0, "Stable"], [-1, "Un peu moins bien"], [-2, "Beaucoup moins bien"]],
  nom(s) { return (this.NIVEAUX.find(([n]) => n === s.bilan) || [])[1] || ""; },
  classe(s) { return this.nom(s) ? ` bilan-${s.bilan < 0 ? "m" : "p"}${Math.abs(s.bilan)}` : ""; },
  /* rend le niveau choisi, null pour aucun avis, undefined si on annule */
  async demander(s, n) {
    const rang = (v, nom, classe) => `<label class="case niveau${classe}"><input type="radio" name="niveau" value="${v}"${String(v) === (this.nom(s) ? String(s.bilan) : "") ? " checked" : ""}> ${nom}</label>`;
    if (!await demander({ titre: `Séance ${n} : comment va la personne ?`, texte: "Dans l'ensemble, par rapport à la séance précédente. Toutes les personnes qui ouvrent le cas voient cet avis.", ok: "Enregistrer",
      html: `<div class="niveaux">${this.NIVEAUX.map(([v, nom]) => rang(v, nom, this.classe({ bilan: v }))).join("")}${rang("", "Pas d'avis", "")}</div>` })) return undefined;
    const v = $("#dlg [name=niveau]:checked").value;
    return v === "" ? null : +v;
  }
};

/* l'évolution : un long tableau, une colonne par séance, de la plus ancienne à gauche à la plus récente à droite. Il glisse
   de côté ; les numéros des séances suivent en haut, et le nom de chaque champ reste à gauche. */
function htmlCoteACote(c, t, vues, { boutonCommenter, boutonSeance, ouvert, auteur, caches, replis }) {
  const num = v => `<span class="num">S${v.n}</span>`;
  /* en haut de chaque séance : sa couleur dit l'avis global, sa barre compte ce qui est surligné */
  const comptes = vues.map(v => Marques.compter(v.s, v.blocs.flatMap(b => b.champs))), barres = comptes.some(n => n.mieux + n.pire);
  const avis = v => v.cachee || v.n < 2 ? "" : auteur ? `<button type="button" class="bilan" data-bilan="${esc(v.s.id)}" aria-label="Avis global, séance ${v.n} : ${esc(Bilan.nom(v.s) || "à donner")}">${Bilan.nom(v.s) || "+ Avis global"}</button>` : Bilan.nom(v.s) ? `<span class="bilan">${Bilan.nom(v.s)}</span>` : "";
  const tete = vues.map((v, i) => `<div class="evo-seance${v.cachee ? "" : Bilan.classe(v.s)}"><div class="rang entre"><strong>Séance ${v.n}${v.s.delai && !v.cachee ? ` <small>${esc(v.s.delai)}</small>` : ""}</strong>${v.cachee ? "" : boutonSeance(v.s)}</div>${avis(v)}${barres && !v.cachee ? Marques.barre(comptes[i]) : ""}` +
    (v.cachee ? `<small>Signalée, en attente de correction</small>` : "") +
    (v.s.signale && !v.cachee ? `<span class="alerte">Signalée : ${esc(v.s.signale.motif)}. Modifie-la pour qu'elle redevienne visible.</span>` : "") + `</div>`).join("");
  const rangee = (nom, cellules) => `<div class="evo-champ${cellules ? "" : " replie"}">${nom ? `<div class="evo-nom">${nom}</div>` : `<div class="evo-nom sans"></div>`}${cellules}</div>`;
  const cellule = (v, contenu, action = "") => `<div class="evo-val${contenu ? "" : " vide"}">${num(v)}<div class="texte">${contenu || "—"}</div>${action ? `<span class="evo-actions">${action}</span>` : ""}</div>`;
  /* l'auteur corrige ou remplit une case sans quitter le tableau */
  const crayon = (v, k, nom) => auteur && !v.cachee ? boutonIco("modifier", `${valeurDe(v, k) ? "Modifier" : "Remplir"} : ${nom}, séance ${v.n}`, `data-editer="${esc(`${v.s.id}.${k}`)}"`, "crayon") : "";
  const feutre = (v, k, nom) => auteur && !v.cachee ? boutonIco("surligner", `Surligner une amélioration ou une aggravation : ${nom}, séance ${v.n}`, `data-surligner="${esc(`${v.s.id}.${k}`)}"`, "crayon") : "";
  const plier = (cle, nom) => `<button type="button" class="repli" data-replier="${esc(cle)}" aria-expanded="${!replis.has(cle)}">${nom}</button>`;
  /* un champ replié garde sous les yeux le sens de ses marques */
  const sens = k => vues.filter(v => valeurDe(v, k)).flatMap(v => [...new Set((marquesDe(v, k) || []).map(m => m.s))].filter(s => Marques.SENS[s]).map(s => `<span class="marque ${s}" title="Séance ${v.n} : ${Marques.SENS[s][0].toLowerCase()}">S${v.n} ${Marques.SENS[s][1]}</span>`)).join("");
  const ligne = k => {
    const d = Modeles.def(k), replie = replis.has(k), marques = replie ? sens(k) : "";
    return rangee(`${plier(k, `${Mouvements.champ(k)}${esc(d.nom)}`)}${marques ? `<span class="rang evo-sens">${marques}</span>` : ""}<span class="evo-outils-champ">${Epingles.bouton(c, t, k, d.nom)}${boutonIco("cacher", `Masquer de ma vue : ${d.nom}`, `data-cacher="${esc(k)}"`)}</span>`,
      replie ? "" : vues.map((v, i) => cellule(v, valeurDe(v, k) ? Champ.afficher(d, valeurDe(v, k), marquesDe(v, k)) + ecart(vues, i, k) : "", (valeurDe(v, k) ? boutonCommenter(`${v.s.id}.${k}`) + feutre(v, k, d.nom) : "") + crayon(v, k, d.nom))).join(""));
  };
  const section = (nom, corps, soin, champs, cle) => `<section class="evo-bloc${soin ? " soin" : ""}${cle && replis.has(cle) ? " replie" : ""}">${nom ? `<h3><span>${cle ? plier(cle, esc(nom)) : esc(nom)}${champs ? ` ${boutonIco("cacher", `Masquer de ma vue toute la rubrique : ${nom}`, `data-cacher="${esc(champs.join("|"))}"`)}` : ""}</span></h3>` : ""}${cle && replis.has(cle) ? "" : corps}</section>`;
  /* le diagnostic ouvre le tableau ; masqué, il laisse sa place à la demande d'avis */
  const masque = v => !v.cachee && !ouvert && v.s.champs.diagnostic;
  const lignes = lignesCommunes(vues), ids = lignes.flatMap(b => b.champs), restent = ids.filter(k => !caches.has(k));
  const diagnostic = restent.includes("diagnostic") ? section("", ligne("diagnostic"))
    : vues.some(masque) ? section("Diagnostic", rangee("", vues.map(v => cellule(v, masque(v) ? `<button type="button" class="discret" data-avis>Masqué : donner mon avis</button>` : "")).join(""))) : "";
  const blocs = lignes.map(b => ({ ...b, champs: b.champs.filter(k => k !== "diagnostic" && !caches.has(k)) })).filter(b => b.champs.length), corps = blocs.map(b => section(b.nom, b.champs.map(ligne).join(""), rangBloc(b) < 2, b.champs, "#" + b.id));
  const pieces = vues.some(v => !v.cachee && v.s.medias.length) ? section("Photos et notes vocales", rangee("", vues.map(v => cellule(v, v.cachee || !v.s.medias.length ? "" : htmlPieces(v.s.medias))).join("")), false, null, "#pieces") : "";
  /* de quoi tout replier d'un geste : les rubriques, et le diagnostic qui n'en a pas */
  const plis = [...(restent.includes("diagnostic") ? ["diagnostic"] : []), ...blocs.map(b => "#" + b.id), ...(pieces ? ["#pieces"] : [])], ouvrables = [...plis, ...restent].some(k => replis.has(k));
  const n = ids.length - restent.length;
  const barre = ids.length ? `<div class="rang evo-choix"><button type="button" class="discret" data-choisir-champs>${ico("voir")} Champs affichés : ${restent.length} sur ${ids.length}</button>${n ? `<button type="button" class="discret" data-tout-montrer>Tout afficher</button>` : ""}${plis.some(k => !replis.has(k)) ? `<button type="button" class="discret" data-tout-replier="${esc(plis.join("|"))}">Tout replier</button>` : ""}${ouvrables ? `<button type="button" class="discret" data-tout-replier="">Tout déplier</button>` : ""}${restent.some(k => vues.some(v => valeurDe(v, k) && marquesDe(v, k))) ? Marques.legende() : ""}</div>` : "";
  return barre + `<div class="evolution" style="--seances:${vues.length}"><div class="evo-haut"><div class="evo-tete"><div class="evo-coin">${bulle("Les séances vont de la plus ancienne, à gauche, à la plus récente, à droite. Le traitement est placé en tête : on voit ses effets dans les séances suivantes.")}</div>${tete}</div></div>` +
    `<div class="evo-corps" tabindex="0" role="region" aria-label="Évolution, de la première à la dernière séance">${diagnostic}${corps.join("")}${pieces}${ids.length && !restent.length ? `<p class="aide">Tous les champs sont masqués.</p>` : ""}</div></div>`;
}

/* une case du tableau devient une zone de saisie, à sa place. enregistrer(valeur) rend un message en cas de refus. */
const Case = {
  ouverte: null,
  valeur() { return this.ouverte.lire(); },
  /* vrai si la voie est libre : une saisie en cours n'est pas jetée sans le dire */
  libre() {
    const o = this.ouverte;
    if (!o || !o.zone.isConnected) { this.ouverte = null; return true; }
    if (this.valeur() !== o.avant) { toast("Enregistre ou annule d'abord la case en cours."); o.zone.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }); return false; }
    this.fermer(); return true;
  },
  fermer() { const o = this.ouverte; this.ouverte = null; if (o) { o.zone.className = o.classe; o.zone.replaceChildren(...o.dedans); } },
  /* corriger la réponse */
  ouvrir(zone, def, valeur, enregistrer) {
    this.saisir(zone, Champ.html({ ...def, aide: "" }, valeur), () => Object.values(Champ.lire(zone))[0] || "", v => identifiants([v]), enregistrer);
  },
  /* surligner ses passages ; la valeur est la liste des marques, en texte */
  surligner(zone, def, valeur, marques, enregistrer) {
    if (this.saisir(zone, Marques.saisie(def, valeur, marques), () => JSON.stringify(Marques.lire(zone)), () => [], enregistrer)) { Marques.brancher(zone); this.ouverte.avant = this.valeur(); }
  },
  saisir(zone, html, lire, douteux, enregistrer) {
    if (!this.libre()) return false;
    const o = this.ouverte = { zone, lire, classe: zone.className, dedans: [...zone.childNodes], avant: "" }, bord = zone.nextElementSibling ? "" : " derniere";
    zone.className = `evo-val saisie${bord}`;
    zone.innerHTML = `<form>${html}<p class="erreur" aria-live="polite"></p><div class="rang"><button class="principal">Enregistrer</button><button type="button" data-a="non">Annuler</button></div></form>`;
    o.avant = this.valeur();
    const f = $("form", zone), champ = $("[data-c], [data-sens]", f);
    let averti = null, enCours = false;
    $("[data-a=non]", f).onclick = () => this.fermer();
    f.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); this.fermer(); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = async e => {
      e.preventDefault();
      if (enCours) return;
      const v = this.valeur(), erreur = $(".erreur", f), trouves = douteux(v);
      if (v === o.avant) return this.fermer();
      if (trouves.length && averti !== v) { averti = v; erreur.textContent = `Ceci pourrait identifier quelqu'un : ${trouves.join(", ")}. Corrige, ou enregistre à nouveau pour confirmer.`; return; }
      enCours = true; $(".principal", f).disabled = true; erreur.textContent = "";
      const refus = await enregistrer(v);
      if (refus) { enCours = false; $(".principal", f).disabled = false; erreur.textContent = refus; } else if (this.ouverte === o) this.ouverte = null;
    };
    zone.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    champ.focus({ preventScroll: true });
    if (champ.setSelectionRange && champ.tagName === "TEXTAREA") champ.setSelectionRange(champ.value.length, champ.value.length);
    return true;
  }
};

/* écrit une réponse dans une séance ; un champ absent de son formulaire s'y ajoute, dans la rubrique qu'il a ailleurs */
function ecrireCase(t, s, k, v) {
  if (!v) { delete s.champs[k]; Marques.garder(s, k); return; }
  s.champs[k] = v;
  Marques.garder(s, k);
  if (Modeles.planDe(s).some(b => b.champs.includes(k)) || (s.ajouts || []).some(a => a.c === k)) return;
  const b = t.seances.filter(x => x !== s && x.champs[k]).flatMap(blocsSeance).find(x => x.champs.includes(k));
  (s.ajouts = s.ajouts || []).push({ c: k, bloc: b ? b.id : "autres", masque: !!(b && b.masquable) });
}

/* l'en-tête colle au haut de l'écran (sous le panneau épinglé, sur un téléphone) : il ne peut pas être dans la zone qui
   glisse de côté. Les deux avancent donc ensemble. */
let veilleEvolution = null;
function suivreEvolution(zone) {
  if (veilleEvolution) veilleEvolution.disconnect();
  veilleEvolution = null;
  const haut = $(".evo-haut", zone), corps = $(".evo-corps", zone), panneau = $(".dossier > aside");
  if (!haut) return;
  /* le corps mène, l'en-tête suit : dans les deux sens, l'un freinerait l'autre. Seule exception, le clavier : un bouton de
     l'en-tête atteint par tabulation amène sa colonne. */
  corps.addEventListener("scroll", () => { haut.scrollLeft = corps.scrollLeft; }, { passive: true });
  haut.addEventListener("focusin", e => {
    const col = e.target.closest(".evo-seance");
    if (!col || !e.target.matches(":focus-visible")) return;
    const r = col.getBoundingClientRect(), z = corps.getBoundingClientRect();
    if (r.left < z.left || r.right > z.right) corps.scrollLeft += r.left - z.left - (r.left < z.left ? z.width / 3 : 0);
  });
  /* un panneau déplié couvre l'écran : l'en-tête passe derrière lui */
  const placer = () => { const h = panneau && innerWidth < 760 ? panneau.offsetHeight : 0; haut.style.top = h && h < innerHeight * .5 ? `${h}px` : ""; };
  placer();
  veilleEvolution = new ResizeObserver(placer);
  if (panneau) veilleEvolution.observe(panneau);
  veilleEvolution.observe(corps);
}
