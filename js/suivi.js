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

/* les séances telles que ce lecteur peut les voir */
const seancesVues = (c, t, ouvert) => t.seances.map((s, i) => {
  const cachee = !!s.signale && c.auteur !== Store.moi;
  return { s, n: i + 1, cachee, blocs: cachee ? [] : blocsSeance(s).filter(b => ouvert || !b.masquable).map(b => ({ ...b, champs: b.champs.filter(k => s.champs[k]) })).filter(b => b.champs.length) };
});

/* réunit les rubriques de toutes les séances : un même champ n'occupe qu'une ligne. Le traitement vient en premier. */
function lignesCommunes(vues) {
  const blocs = [], places = new Set();
  for (const v of vues) {
    let apres = -1;
    for (const b of v.blocs) {
      let i = blocs.findIndex(x => x.id === b.id);
      if (i < 0) { i = apres + 1; blocs.splice(i, 0, { id: b.id, nom: b.nom, champs: [] }); }
      apres = i;
      for (const k of b.champs) if (!places.has(k)) { places.add(k); blocs[i].champs.push(k); }
    }
  }
  return blocs.filter(b => b.champs.length).sort((a, b) => rangBloc(a) - rangBloc(b));
}
/* par l'identifiant dans les formulaires du site, par le nom dans ceux créés d'après un PDF */
const rangBloc = b => b.id === "traitement" || /^traitement/i.test(b.nom) ? 0 : b.id === "pharma" || /^pharma/i.test(b.nom) ? 1 : b.id.startsWith("autres") ? 3 : 2;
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
    const valeurs = vues.map((v, i) => valeurDe(v, k) ? `<dd><span class="num">S${v.n}</span> ${Champ.afficher(d, valeurDe(v, k))}${ecart(vues, i, k)}</dd>` : "").join("");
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

/* l'évolution : un long tableau, une colonne par séance, de la plus ancienne à gauche à la plus récente à droite. Il glisse
   de côté ; les numéros des séances suivent en haut, et le nom de chaque champ reste à gauche. */
function htmlCoteACote(c, t, vues, { boutonCommenter, boutonSeance, ouvert }) {
  const num = v => `<span class="num">S${v.n}</span>`;
  const tete = vues.map(v => `<div class="evo-seance"><div class="rang entre"><strong>Séance ${v.n}${v.s.delai && !v.cachee ? ` <small>${esc(v.s.delai)}</small>` : ""}</strong>${v.cachee ? "" : boutonSeance(v.s)}</div>` +
    (v.cachee ? `<small>Signalée, en attente de correction</small>` : "") +
    (v.s.signale && !v.cachee ? `<span class="alerte">Signalée : ${esc(v.s.signale.motif)}. Modifie-la pour qu'elle redevienne visible.</span>` : "") + `</div>`).join("");
  const rangee = (nom, cellules) => `<div class="evo-champ">${nom ? `<div class="evo-nom">${nom}</div>` : `<div class="evo-nom sans"></div>`}${cellules}</div>`;
  const cellule = (v, contenu, action = "") => contenu ? `<div class="evo-val">${num(v)}<div class="texte">${contenu}</div>${action}</div>` : `<div class="evo-val vide">${num(v)}<div class="texte">—</div></div>`;
  const ligne = k => {
    const d = Modeles.def(k);
    return rangee(`<span>${Mouvements.champ(k)}${esc(d.nom)}</span>${Epingles.bouton(c, t, k, d.nom)}`,
      vues.map((v, i) => cellule(v, valeurDe(v, k) ? Champ.afficher(d, valeurDe(v, k)) + ecart(vues, i, k) : "", valeurDe(v, k) ? boutonCommenter(`${v.s.id}.${k}`) : "")).join(""));
  };
  const section = (nom, corps, soin) => `<section class="evo-bloc${soin ? " soin" : ""}">${nom ? `<h3><span>${esc(nom)}</span></h3>` : ""}${corps}</section>`;
  /* le diagnostic ouvre le tableau ; masqué, il laisse sa place à la demande d'avis */
  const masque = v => !v.cachee && !ouvert && v.s.champs.diagnostic;
  const diagnostic = vues.some(v => valeurDe(v, "diagnostic")) ? section("", ligne("diagnostic"))
    : vues.some(masque) ? section("Diagnostic", rangee("", vues.map(v => cellule(v, masque(v) ? `<button type="button" class="discret" data-avis>Masqué : donner mon avis</button>` : "")).join(""))) : "";
  const corps = lignesCommunes(vues).map(b => ({ ...b, champs: b.champs.filter(k => k !== "diagnostic") })).filter(b => b.champs.length)
    .map(b => section(b.nom, b.champs.map(ligne).join(""), rangBloc(b) < 2)).join("");
  const pieces = vues.some(v => !v.cachee && v.s.medias.length) ? section("Photos et notes vocales", rangee("", vues.map(v => cellule(v, v.cachee || !v.s.medias.length ? "" : htmlPieces(v.s.medias))).join(""))) : "";
  return `<div class="evolution" style="--seances:${vues.length}"><div class="evo-haut"><div class="evo-tete"><div class="evo-coin">${bulle("Les séances vont de la plus ancienne, à gauche, à la plus récente, à droite. Le traitement est placé en tête : on voit ses effets dans les séances suivantes.")}</div>${tete}</div></div>` +
    `<div class="evo-corps" tabindex="0" role="region" aria-label="Évolution, de la première à la dernière séance">${diagnostic}${corps}${pieces}</div></div>`;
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
