"use strict";
/* Deux cas côte à côte, une ligne par rubrique. Les mêmes droits qu'à la lecture : diagnostic masqué, mot de passe, signalements.
   Chaque membre garde ses deux places : un cas ajouté prend la place libre, sinon celle remplie depuis le plus longtemps. */
const Comparer = {
  seance: {},
  etat() {
    const tout = Store.db.comparateur = Store.db.comparateur || {};
    const e = tout[Store.moi] = tout[Store.moi] || { cas: [null, null], prochaine: 0 };
    const vus = new Set(casVisibles().map(c => c.id));
    e.cas = e.cas.map(id => vus.has(id) ? id : null);
    return e;
  },
  placer(i, id) { const e = this.etat(); e.cas[i] = id || null; if (id) e.prochaine = 1 - i; Store.sauver(); this.compter(); },
  ajouter(id) {
    const e = this.etat();
    if (e.cas.includes(id)) return;
    const libre = e.cas.indexOf(null);
    this.placer(libre < 0 ? e.prochaine : libre, id);
  },
  compter() {
    const n = actif(Store.moi) ? this.etat().cas.filter(Boolean).length : 0, z = $(".icones .en-comparaison");
    z.textContent = n; z.hidden = !n;
    z.parentElement.setAttribute("aria-label", `Comparer deux cas${n ? `, ${n} déjà choisi${n > 1 ? "s" : ""}` : ""}`);
  }
};

function pageComparer(page) {
  const liste = casVisibles().sort((a, b) => b.activite - a.activite);
  const choisis = Comparer.etat().cas.map(id => liste.find(c => c.id === id) || null);
  const cotes = choisis.map(c => {
    const t = c ? contenuDe(c) : null;
    if (!t) return { c, t: null };
    const ouvert = revele(c, t), vues = seancesVues(c, t, ouvert);
    const n = Math.max(0, Math.min(Comparer.seance[c.id] || 0, vues.length - 1));
    return { c, t, ouvert, vues, vue: vues[n], n };
  });
  const selection = i => `<select data-cas="${i}" aria-label="${i ? "Second" : "Premier"} cas"><option value="">Choisir un cas</option>${liste.map(c =>
    `<option value="${c.id}"${choisis[i] === c ? " selected" : ""}${choisis[1 - i] === c ? " disabled" : ""}>${esc(c.titre)}</option>`).join("")}</select>`;
  const entete = (x, i) => `<div class="duo-cas">${selection(i)}${x.c ? `<div class="rang">${badge(x.c)}<span class="meta">${esc(x.c.sexe)}, ${esc(x.c.age)} · ${esc(Store.nom(x.c.auteur))}</span></div>` +
    `<div class="rang"><a class="bouton" href="#/cas/${x.c.id}">Ouvrir le cas</a><button type="button" class="discret" data-oter="${i}">retirer</button></div>${x.t ? "" : `<p class="alerte">Cas protégé : ouvre-le d'abord avec son mot de passe.</p>`}` : ""}</div>`;

  const bloc = (nom, plus = "") => `<div class="duo-bloc">${esc(nom)}${plus}</div>`;
  const ligne = (nom, valeurs, classe = "") => valeurs.some(Boolean) ? `<div class="duo-ligne ${classe}"><div class="duo-nom">${nom}</div>${valeurs.map((v, i) => `<div class="duo-val" data-cote="${i}">${v || `<span class="meta">—</span>`}</div>`).join("")}</div>` : "";
  const si = f => cotes.map(x => x.t ? f(x) : "");
  let corps = "";
  if (cotes.some(x => x.t)) {
    corps += ligne("Motif de consultation", si(x => paragraphe(x.t.motif)));
    corps += ligne("Question au groupe", si(x => paragraphe(x.t.question)));
    corps += ligne("Ce qu'on retient", si(x => paragraphe(x.t.synthese)), "soin");

    const terrain = [...new Set(cotes.flatMap(x => x.t ? Modeles.champsTerrain(x.t.ajoutsTerrain, x.t.terrain).filter(k => x.t.terrain[k]) : []))];
    if (terrain.length) corps += bloc("Terrain") + terrain.map(k => ligne(esc(Modeles.def(k).nom), si(x => x.t.terrain[k] ? Champ.afficher(Modeles.def(k), x.t.terrain[k]) : ""))).join("");

    const retenus = cotes.map(x => x.t && x.ouvert ? x.t.syndromes : []);
    const communs = new Set(retenus[0].filter(s => retenus[1].includes(s)));
    const lignesSyndromes = ligne("Syndromes retenus", si(x => !x.ouvert ? `<span class="meta">Masqué : propose ton hypothèse sur le cas.</span>` :
      x.t.syndromes.length ? `<div class="rang">${x.t.syndromes.map(s => `<a class="etiquette${communs.has(s) ? " commun" : ""}" href="#/syndromes/${esc(s)}">${Mouvements.syndrome(s)}${esc(Syndromes.nom(s))}</a>`).join("")}</div>` : ""));
    if (lignesSyndromes) corps += bloc("Syndromes", communs.size ? bulle("Les syndromes communs aux deux cas sont entourés.") : "") + lignesSyndromes;

    corps += bloc("Séance comparée") + ligne("Séance", si(x => !x.vues.length ? "" : x.vues.length === 1 ? "Séance 1" :
      `<select data-seance="${x.c.id}" aria-label="Séance de ${esc(x.c.titre)}">${x.vues.map((v, n) => `<option value="${n}"${n === x.n ? " selected" : ""}>Séance ${v.n}${v.s.delai && !v.cachee ? `, ${esc(v.s.delai)}` : ""}</option>`).join("")}</select>`));
    corps += ligne("", si(x => x.vue && x.vue.cachee ? `<span class="meta">Séance signalée, en attente de correction.</span>` : x.ouvert ? "" : `<span class="meta">Diagnostic et traitement masqués.</span>`));
    const vues = cotes.map(x => x.vue || { s: { champs: {}, medias: [] }, blocs: [] });
    corps += lignesCommunes(vues).map(b => bloc(b.nom) + b.champs.map(k => { const d = Modeles.def(k); return ligne(Mouvements.champ(k) + esc(d.nom), vues.map(v => valeurDe(v, k) ? Champ.afficher(d, valeurDe(v, k)) : ""), b.id === "traitement" || b.id === "pharma" ? "soin" : ""); }).join("")).join("");
    const pieces = vues.map(v => v.cachee ? "" : htmlPieces(v.s.medias));
    if (pieces.some(Boolean)) corps += bloc("Photos et notes vocales") + ligne("", pieces);
  }

  document.body.classList.add("large");
  const pris = choisis.filter(Boolean).length;
  page.innerHTML = `<div class="rang entre"><h2>Comparer deux cas ${bulle("Sur la page d'un cas, « Comparer » l'ajoute ici, à la place libre. Quand les deux places sont prises, le nouveau cas remplace celui choisi depuis le plus longtemps.")}</h2>${pris ? `<button type="button" data-vider>Vider</button>` : ""}</div>` +
    (liste.length < 2 ? `<p class="aide">Il faut au moins deux cas visibles pour comparer.</p>` :
      `<div class="duo"><div class="duo-ligne duo-tete"><div class="duo-nom"></div>${cotes.map(entete).join("")}</div>${corps || `<p class="aide">Choisis les deux cas à mettre côte à côte.</p>`}</div>`);
  $$(".duo-val", page).forEach(z => { const c = cotes[+z.dataset.cote].c; if (c) afficherPieces(z, cleDe(c)); });
  const refaire = () => { const y = window.scrollY; pageComparer(page); window.scrollTo(0, y); };
  $$("[data-cas]", page).forEach(s => s.onchange = () => { Comparer.placer(+s.dataset.cas, s.value); refaire(); });
  $$("[data-oter]", page).forEach(b => b.onclick = () => { Comparer.placer(+b.dataset.oter, null); refaire(); });
  const vider = $("[data-vider]", page);
  if (vider) vider.onclick = () => { Comparer.placer(0, null); Comparer.placer(1, null); refaire(); };
  $$("[data-seance]", page).forEach(s => s.onchange = () => { Comparer.seance[s.dataset.seance] = +s.value; refaire(); });
}
