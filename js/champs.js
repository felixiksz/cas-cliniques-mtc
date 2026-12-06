"use strict";
/* Les champs de saisie : les afficher, en ajouter, et la bibliothèque des champs créés par les membres.
   Toutes les valeurs sont enregistrées en texte ; plusieurs choix sont séparés par « · ». */
const SEPARATEUR = " · ";
const aListe = type => type === "choix" || type === "multi";

const Champ = {
  html(d, v = "", retirable = false) {
    const c = `data-c="${esc(d.id)}"`, nom = esc(d.nom);
    const retirer = retirable ? ` ${boutonIco("retirer", `Retirer le champ ${d.nom}`, `data-retirer="${esc(d.id)}"`)}` : "";
    const liste = choix => `<select ${c} aria-label="${nom}">${["", ...new Set([...choix, ...(v ? [v] : [])])].map(o => `<option value="${esc(o)}"${o === v ? " selected" : ""}>${esc(o || "Non précisé")}</option>`).join("")}</select>`;
    let saisie;
    if (d.type === "multi") {
      const coches = v ? v.split(SEPARATEUR) : [];
      saisie = `<div class="rang options" role="group" aria-label="${nom}">${[...new Set([...d.options, ...coches])].map(o => `<label class="case"><input type="checkbox" ${c} value="${esc(o)}"${coches.includes(o) ? " checked" : ""}> ${esc(o)}</label>`).join("")}</div>`;
    } else if (d.type === "choix") saisie = liste(d.options);
    else if (d.type === "ouinon") saisie = liste(["Oui", "Non"]);
    else if (d.type === "echelle") saisie = `<input ${c} type="number" min="0" max="10" step="0.5" inputmode="decimal" placeholder="0 à 10" aria-label="${nom}" value="${esc(v)}">`;
    else if (d.type === "nombre") saisie = `<input ${c} type="number" step="any" inputmode="decimal" aria-label="${nom}" value="${esc(v)}">`;
    else if (d.type === "court") saisie = `<input ${c} aria-label="${nom}" value="${esc(v)}">`;
    else saisie = `<textarea ${c} rows="2" aria-label="${nom}">${esc(v)}</textarea>`;
    return `<div class="champ"><span class="titre-champ">${Mouvements.champ(d.id)}${nom} ${bulle(esc(d.aide))}${retirer}</span>${saisie}</div>`;
  },
  lire(zone) {
    const v = {};
    $$("[data-c]", zone).forEach(e => {
      if (e.type === "checkbox" && !e.checked) return;
      const x = e.value.trim();
      if (x) v[e.dataset.c] = e.type === "checkbox" && v[e.dataset.c] ? v[e.dataset.c] + SEPARATEUR + x : x;
    });
    return v;
  },
  afficher(d, v) { return paragraphe(d.type === "echelle" ? `${v} / 10` : v); }
};

/* zone de saisie à rubriques : le formulaire choisi, ses champs, ceux qu'on ajoute. terrain : les informations épinglées.
   plan : les rubriques d'une séance déjà saisie, qu'on garde tant qu'on ne change pas de formulaire. */
function zoneChamps(zone, { modele = null, plan = null, valeurs = {}, ajouts = [], terrain = false, ouvert = false } = {}) {
  const permis = modele && Modeles.origine(modele) && (plan || Modeles.accede(Modeles.origine(modele)));
  const initial = terrain ? null : permis ? modele : Modeles.get(null).id;
  const etat = { modele: initial, valeurs: { ...valeurs }, ajouts: [...ajouts] };
  const planChoisi = () => plan && etat.modele === initial ? plan : Modeles.get(etat.modele).blocs;
  const blocs = () => terrain ? [{ id: "terrain", nom: "Informations épinglées", champs: Modeles.champsTerrain(etat.ajouts, etat.valeurs) }] : Modeles.blocs(planChoisi(), etat.ajouts, etat.valeurs);
  const duModele = () => new Set(terrain ? Modeles.terrain : planChoisi().flatMap(b => b.champs));
  let premier = true;
  const garder = () => { etat.valeurs = Champ.lire(zone); };
  const rendre = (montrer) => {
    const ouverts = new Set($$("details[open]", zone).map(d => d.dataset.bloc)), fixes = duModele();
    if (montrer) ouverts.add(montrer);
    let choix = "", consignes = {};
    if (!terrain) {
      const m = Modeles.get(etat.modele), liste = Modeles.disponibles();
      if (!liste.some(x => x.id === m.id)) liste.push(m);
      consignes = m.aides;
      choix = `<div class="carte"><label>Formulaire de saisie ${bulle(esc(m.quand))}<select data-modele>${liste.map(x => `<option value="${x.id}"${x.id === etat.modele ? " selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label></div>`;
    }
    zone.innerHTML = choix + blocs().map(b => {
      const deplie = ouverts.has(b.id) || (premier && (terrain ? ouvert : b.champs.some(c => etat.valeurs[c])));
      return `<details class="carte" data-bloc="${b.id}"${deplie ? " open" : ""}><summary>${esc(b.nom)}${b.masquable ? ` <small>masquable</small>` : ""}${terrain ? ` ${bulle("Ces informations restent affichées en haut du cas.")}` : ""}</summary>` +
        b.champs.map(c => Champ.html(c in consignes ? { ...Modeles.def(c), aide: consignes[c] } : Modeles.def(c), etat.valeurs[c], !fixes.has(c))).join("") +
        `<button type="button" class="ajout" data-ajout="${b.id}">+ Ajouter un champ</button></details>`;
    }).join("");
    premier = false;
    const select = $("[data-modele]", zone);
    if (select) select.onchange = () => {
      garder();
      const avant = blocs();
      etat.modele = select.value;
      const nouveaux = duModele();
      /* rien ne se perd : ce qui est rempli et absent du nouveau formulaire reste, dans la même rubrique si elle existe */
      Object.keys(etat.valeurs).filter(c => !nouveaux.has(c) && !etat.ajouts.some(a => a.c === c)).forEach(c => {
        const b = avant.find(x => x.champs.includes(c)) || { id: "autres" };
        etat.ajouts.push({ c, bloc: b.id, masque: !!b.masquable });
      });
      rendre();
    };
    $$("[data-retirer]", zone).forEach(b => b.onclick = () => {
      garder();
      delete etat.valeurs[b.dataset.retirer];
      etat.ajouts = etat.ajouts.filter(a => a.c !== b.dataset.retirer);
      rendre();
    });
    $$("[data-ajout]", zone).forEach(b => b.onclick = async () => {
      garder();
      const c = await choisirChamp(new Set(blocs().flatMap(x => x.champs)));
      if (!c) return;
      garder();
      etat.ajouts.push({ c, bloc: b.dataset.ajout, masque: !!blocs().find(x => x.id === b.dataset.ajout).masquable });
      rendre(b.dataset.ajout);
      const e = $$("[data-c]", zone).find(x => x.dataset.c === c);
      if (e) e.focus();
    });
    $$("input", zone).forEach(e => { e.onkeydown = ev => { if (ev.key === "Enter") ev.preventDefault(); }; });
  };
  rendre();
  return {
    lire() {
      garder();
      const fixes = duModele(), lu = { champs: etat.valeurs, ajouts: etat.ajouts.filter(a => !fixes.has(a.c)) };
      return terrain ? lu : { modele: etat.modele, plan: Modeles.copie(planChoisi()), ...lu };
    }
  };
}

/* ---------- bibliothèque ---------- */
const champsPartages = () => Store.db.champs.filter(c => !c.retire && !c.signale);
/* les champs des formulaires qui te sont ouverts, avec le nom des formulaires qui les contiennent ; « tous » dès qu'un formulaire ouvert à tous le contient */
function champsDesFormulaires() {
  const vus = new Map();
  Modeles.liste.filter(m => Modeles.accede(m)).forEach(m => {
    const f = Modeles.actuel(m), ouvert = !m.prive && !m.groupe;
    new Set([...Modeles.blocsOrigine(m), ...f.blocs].flatMap(b => b.champs)).forEach(id => {
      const x = vus.get(id) || { id, acces: "prive", formulaires: [] };
      x.formulaires.push(ouvert ? f.nom : `${f.nom} (${m.prive ? "privé" : "groupe"})`);
      if (ouvert) x.acces = "tous";
      vus.set(id, x);
    });
  });
  return [...vus.values()].map(x => ({ ...(Modeles.fixes.get(x.id) || {}), ...x })).filter(c => c.nom);
}
const filtreChamps = { acces: "" };

/* En ligne (supabase/008_champs_place.sql), les champs créés sont ceux de tous les membres ; sinon ils restent sur
   l'appareil, et partent à la première visite une fois la base prête. */
const Champs = {
  get enLigne() { return Base.connecte && !!Store.db.champsEnLigne; },
  recevoir(liste, ici) {
    const db = Store.db;
    db.champsEnLigne = !!liste;
    if (!liste) return;
    const recus = liste.map(c => ({ aide: "", options: [], ...c.definition, id: c.id, auteur: c.auteur ? ici(c.auteur) : null, date: Date.parse(c.cree), retire: c.retire,
      signale: c.signale ? { ...c.signale, par: ici(c.signale.par) } : null, enLigne: true }));
    db.champs = [...recus, ...db.champs.filter(c => !c.enLigne && !recus.some(x => x.id === c.id))];
  },
  poser(c) { return Base.rpc("poser_champ", { identifiant: c.id, definition: { nom: c.nom, type: c.type, aide: c.aide, options: c.options } }); },
  async envoyerLocaux() {
    if (!this.enLigne || !actif(Store.moi)) return;
    for (const c of Store.db.champs.filter(c => !c.enLigne && c.auteur === Store.moi)) {
      try {
        await this.poser(c);
        if (c.retire) await Base.rpc("retirer_champ", { identifiant: c.id, oui: true });
        c.enLigne = true;
      } catch (e) { console.error(e); }
    }
    Store.sauver();
  },
  /* créer ou corriger : l'appareil ne change que si la base a reçu */
  async enregistrer(c) {
    if (this.enLigne) { await this.poser(c); c.enLigne = true; }
    const i = Store.db.champs.findIndex(x => x.id === c.id);
    if (i < 0) Store.db.champs.push(c); else Store.db.champs[i] = c;
    Store.sauver();
  },
  async retirer(c) {
    if (this.enLigne) await Base.rpc("retirer_champ", { identifiant: c.id, oui: !c.retire });
    c.retire = !c.retire; Store.sauver();
  },
  async signaler(c, s) {
    if (this.enLigne) await Base.rpc("signaler_champ", { identifiant: c.id, motif: s.motif });
    c.signale = s; Store.sauver();
  }
};

/* fenêtre « ajouter un champ » ; rend l'identifiant choisi ou créé, ou null */
function choisirChamp(exclus) {
  const d = $("#dlg");
  d.innerHTML = `<h2>Ajouter un champ</h2><input type="search" placeholder="Chercher un champ" aria-label="Chercher un champ"><div class="defile"></div>` +
    `<div class="rang fin"><button type="button" data-a="non">Annuler</button><button type="button" class="ajout" data-a="creer">+ Créer un nouveau champ</button></div>`;
  return new Promise(resoudre => {
    const finir = v => { d.close(); resoudre(v); };
    const lister = q => {
      const mots = normaliser(q).split(/\s+/).filter(Boolean);
      const trouver = l => l.filter(c => !exclus.has(c.id) && mots.every(m => normaliser(`${c.nom} ${c.aide}`).includes(m)));
      const section = (titre, l, qui) => l.length ? `<h4>${titre}</h4><ul class="suggestions">${l.map(c => `<li><button type="button" data-id="${esc(c.id)}">${esc(c.nom)} <small>${TYPES[c.type]}${qui(c)}</small></button></li>`).join("")}</ul>` : "";
      $(".defile", d).innerHTML = section("Créés par les membres", trouver(champsPartages()), c => ` · par ${esc(Store.nom(c.auteur))}`) +
        section("Champs des formulaires", trouver(Modeles.champsDisponibles()), () => "") || `<p class="aide">Aucun champ ne correspond : tu peux le créer.</p>`;
      $$("[data-id]", d).forEach(b => b.onclick = () => finir(b.dataset.id));
    };
    $("input", d).oninput = e => lister(e.target.value);
    $("[data-a=non]", d).onclick = () => finir(null);
    $("[data-a=creer]", d).onclick = async () => { const nom = $("input", d).value.trim(); d.close(); resoudre(await editerChamp(null, nom)); };
    d.oncancel = () => resoudre(null);
    lister("");
    d.showModal();
  });
}

/* créer ou modifier un champ partagé ; le type d'un champ existant ne change plus */
function editerChamp(c, nomPropose = "") {
  const d = $("#dlg");
  d.innerHTML = `<form><h2>${c ? "Modifier le champ" : "Nouveau champ"} ${bulle("Il sera proposé à tous les membres. N'y mets rien qui concerne une personne en particulier.")}</h2>` +
    `<label>Nom du champ<input name="nom" maxlength="80" value="${esc(c ? c.nom : nomPropose)}"></label>` +
    `<label>Type de saisie<select name="type"${c ? " disabled" : ""}>${Object.entries(TYPES).map(([k, n]) => `<option value="${k}"${c && c.type === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>` +
    `<label data-options hidden>Choix proposés, un par ligne<textarea name="options" rows="4" maxlength="1500">${esc(c ? c.options.join("\n") : "")}</textarea></label>` +
    `<label>Aide à la saisie (facultatif)<textarea name="aide" rows="2" maxlength="600" placeholder="Ce qu'il faut observer ou demander">${esc(c ? c.aide : "")}</textarea></label>` +
    `<p class="erreur"></p><div class="rang fin"><button type="button" data-a="non">Annuler</button><button class="principal">${c ? "Enregistrer" : "Créer le champ"}</button></div></form>`;
  const f = $("form", d), montrer = () => { $("[data-options]", d).hidden = !aListe(f.type.value); };
  f.type.onchange = montrer; montrer();
  return new Promise(resoudre => {
    const finir = v => { d.close(); resoudre(v); };
    $("[data-a=non]", d).onclick = () => finir(null);
    d.oncancel = () => resoudre(null);
    let enCours = false;
    f.onsubmit = async e => {
      e.preventDefault();
      if (enCours) return;
      const erreur = $(".erreur", d), nom = f.nom.value.trim(), type = f.type.value, aide = f.aide.value.trim();
      const options = aListe(type) ? [...new Set(f.options.value.split("\n").map(x => x.replace(/·/g, "-").trim()).filter(Boolean))] : [];
      if (!nom) { erreur.textContent = "Donne un nom au champ."; return; }
      if ([...champsPartages(), ...Modeles.champsDisponibles()].some(x => (!c || x.id !== c.id) && normaliser(x.nom) === normaliser(nom))) { erreur.textContent = "Un champ porte déjà ce nom : utilise-le, ou choisis un autre nom."; return; }
      if (aListe(type) && options.length < 2) { erreur.textContent = "Propose au moins deux choix."; return; }
      const trouves = identifiants([nom, aide, ...options]);
      if (trouves.length) { erreur.textContent = "À retirer : " + trouves.join(", "); return; }
      const neuf = c ? { ...c, nom, aide, options } : { id: "x-" + uid(), nom, type, aide, options, auteur: Store.moi, date: Date.now() };
      delete neuf.signale;
      enCours = true;
      try { await Champs.enregistrer(neuf); }
      catch (x) { if (!(x instanceof ErreurBase)) console.error(x); enCours = false; erreur.textContent = Base.message(x); return; }
      finir(neuf.id);
    };
    d.showModal();
    f.nom.focus();
  });
}

function pageChamps(page) {
  const moi = Store.moi, crees = Store.db.champs.filter(c => !c.retire || c.auteur === moi);
  const fiche = (c, pied) => `<div class="carte"><div class="rang entre"><span><strong>${esc(c.nom)}</strong> ${bulle(esc(c.aide))}</span><span class="badge type">${TYPES[c.type]}</span></div>` +
    (c.options.length ? `<p>${c.options.map(esc).join(SEPARATEUR)}</p>` : "") + pied + `</div>`;
  const liste = [
    ...champsDesFormulaires().map(c => ({ acces: c.acces, html: fiche(c, `<p class="meta">${c.acces === "prive" ? "Privé · " : ""}dans ${c.formulaires.map(esc).join(", ")}</p>`) })),
    ...crees.map(c => ({ acces: "tous", html: c.signale && c.auteur !== moi ? `<div class="carte aide">Champ signalé, en attente de correction.</div>` : fiche(c,
      (c.signale ? `<p class="alerte">Signalé : ${esc(c.signale.motif)}. Corrige-le pour le proposer à nouveau.</p>` : "") +
      `<div class="rang"><span class="meta">créé par ${esc(Store.nom(c.auteur))}${c.retire ? " · retiré de la liste" : ""}</span><span class="rang pousse">` +
      (c.auteur === moi ? boutonIco("modifier", "Modifier le champ", `data-a="modifier" data-id="${c.id}"`) + (c.retire ? `<button data-a="retirer" data-id="${c.id}">Remettre</button>` : boutonIco("retirer", "Retirer de la liste", `data-a="retirer" data-id="${c.id}"`)) : boutonIco("signaler", "Signaler le champ", `data-a="signaler" data-id="${c.id}"`)) + `</span></div>`) }))
  ];
  const vus = liste.filter(x => !filtreChamps.acces || x.acces === filtreChamps.acces);
  page.innerHTML = `<div class="rang entre"><h2>Champs ${bulle("Les champs des formulaires qui te sont ouverts, et ceux créés par les membres. Chacun peut les ajouter à ses séances ou aux informations épinglées d'un cas. Un champ créé par un membre est ouvert à tous ; un champ « privé » appartient à un formulaire qui n'est partagé qu'avec certains.")}</h2><button class="ajout" id="creer">+ Créer un champ</button></div>` +
    `<div class="rang puces" role="group" aria-label="Accès">${[["", "Tous"], ["tous", "Ouverts à tous"], ["prive", "Privés"]].map(([k, n]) => `<button type="button" data-acces="${k}" class="${filtreChamps.acces === k ? "actif" : ""}" aria-pressed="${filtreChamps.acces === k}">${n}</button>`).join("")}</div>` +
    (vus.map(x => x.html).join("") || `<p class="aide">Aucun champ pour ce filtre.</p>`);
  $$("[data-acces]", page).forEach(b => b.onclick = () => { filtreChamps.acces = b.dataset.acces; pageChamps(page); });
  $("#creer").onclick = async () => { if (await editerChamp(null)) pageChamps(page); };
  $$("[data-a]", page).forEach(b => b.onclick = async () => {
    const c = Store.db.champs.find(x => x.id === b.dataset.id);
    if (b.dataset.a === "modifier") { if (!await editerChamp(c)) return; }
    else if (b.dataset.a === "retirer") { if (await tenter(() => Champs.retirer(c)) && c.retire) toast("Retiré de la liste. Les cas qui l'utilisent le gardent."); }
    else { const s = await signalement(); if (!s) return; await tenter(() => Champs.signaler(c, s)); }
    pageChamps(page);
  });
}
