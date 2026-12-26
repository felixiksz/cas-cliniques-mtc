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
  afficher(d, v, marques) { const texte = d.type === "echelle" ? `${v} / 10` : v; return marques && marques.length ? Marques.html(d, v, texte, marques) : paragraphe(texte); }
};

/* Le surligneur : l'auteur marque ce qui s'améliore ou s'aggrave, phrase par phrase. Dans une séance,
   s.marques = { champ: [{ t: le passage, s: "mieux" ou "pire" }] }, avec le contenu du cas, donc chiffré comme lui. Un
   passage réécrit perd sa marque. */
const Marques = {
  SENS: { mieux: ["Amélioration", "↗"], pire: ["Aggravation", "↘"] },
  /* le texte découpé en lignes et en phrases : [passage, ce qui le sépare du suivant] ; mis bout à bout, c'est le texte */
  passages(d, v) {
    if (d.type !== "long" && d.type !== "court") return [[v, ""]];
    const l = [], fin = /[.!?;…]+[ \t]+(?=\S)|\s*\n\s*/g;
    let i = 0;
    for (let m = fin.exec(v); m; m = fin.exec(v)) {
      const signe = m[0].match(/^[.!?;…]*/)[0].length;
      l.push([v.slice(i, m.index + signe), m[0].slice(signe)]); i = m.index + m[0].length;
    }
    l.push([v.slice(i), ""]);
    return l;
  },
  un: (sens, html) => `<span class="marque ${sens}"><span class="marque-sens" role="img" aria-label="${Marques.SENS[sens][0]} :">${Marques.SENS[sens][1]}</span> ${html}</span>`,
  html(d, v, texte, marques) {
    const sens = t => { const m = marques.find(x => x.t === t && this.SENS[x.s]); return m && m.s; };
    if (texte !== v) return sens(v) ? this.un(sens(v), paragraphe(texte)) : paragraphe(texte);
    return this.passages(d, v).map(([t, suite]) => (t && sens(t) ? this.un(sens(t), esc(t)) : esc(t)) + paragraphe(suite)).join("");
  },
  /* ce qui reste valable une fois le texte corrigé */
  garder(s, k) {
    if (!s.marques || !s.marques[k]) return;
    const passages = new Set(this.passages(Modeles.def(k), s.champs[k] || "").map(x => x[0]));
    this.poser(s, k, s.marques[k].filter(m => passages.has(m.t)));
  },
  poser(s, k, liste) {
    const m = { ...s.marques };
    if (liste.length) m[k] = liste; else delete m[k];
    if (Object.keys(m).length) s.marques = m; else delete s.marques;
  },
  /* combien de passages surlignés dans des champs d'une séance : { mieux, pire } */
  compter(s, champs) {
    const n = { mieux: 0, pire: 0 };
    for (const k of champs) {
      const l = (s.marques || {})[k];
      if (l && s.champs[k]) for (const [t] of this.passages(Modeles.def(k), s.champs[k])) { const m = l.find(x => x.t === t); if (t && m && m.s in n) n[m.s]++; }
    }
    return n;
  },
  /* la barre d'une séance : sa part de vert et d'orangé ; grise sans surlignage */
  barre({ mieux, pire }) {
    const pl = (n, nom) => `${n} ${nom}${n > 1 ? "s" : ""}`, dit = mieux + pire ? `Surligné : ${pl(mieux, "amélioration")}, ${pl(pire, "aggravation")}` : "Rien de surligné";
    return `<span class="bilan-barre" role="img" aria-label="${dit}" title="${dit}"><span class="reglette">${mieux ? `<i class="mieux" style="flex:${mieux}"></i>` : ""}${pire ? `<i class="pire" style="flex:${pire}"></i>` : ""}</span>${mieux + pire ? `<span>${mieux}&nbsp;↗ ${pire}&nbsp;↘</span>` : ""}</span>`;
  },
  legende: () => `<span class="rang legende-marques">${Object.entries(Marques.SENS).map(([k, [nom, signe]]) => `<span class="marque ${k}">${signe} ${nom}</span>`).join("")}</span>`,
  /* la saisie : chaque passage, et deux boutons qu'on allume ou qu'on éteint */
  saisie(d, v, marques) {
    const l = this.passages(d, v).map(x => x[0]).filter(t => /[\p{L}\p{N}]/u.test(t)), sens = t => (marques.find(m => m.t === t) || {}).s;
    const rang = (t, texte, nom) => `<div class="passage" role="group" aria-label="${esc(nom)}"${t === null ? " data-tout" : ` data-passage="${esc(t)}"`}><p>${texte}</p><div class="rang">${Object.entries(this.SENS).map(([k, [n, signe]]) => `<button type="button" class="choix-marque ${k}" data-sens="${k}" aria-pressed="${t !== null && sens(t) === k}">${signe} ${n}</button>`).join("")}</div></div>`;
    return `<span class="titre-champ">Surligner : ${esc(d.nom)}</span><div class="passages">${l.length > 1 ? rang(null, "<em>Toute la case</em>", "Toute la case") : ""}${l.map(t => rang(t, d.type === "echelle" ? esc(`${t} / 10`) : esc(t), t)).join("")}</div>`;
  },
  lire: zone => $$("[data-passage]", zone).flatMap(p => { const b = $("[aria-pressed=true]", p); return b ? [{ t: p.dataset.passage, s: b.dataset.sens }] : []; }),
  brancher(zone) {
    const tout = $("[data-tout]", zone), passages = $$("[data-passage]", zone);
    const accorder = () => { if (tout) $$("[data-sens]", tout).forEach(b => b.setAttribute("aria-pressed", passages.every(p => $(`[data-sens=${b.dataset.sens}]`, p).getAttribute("aria-pressed") === "true"))); };
    $$("[data-sens]", zone).forEach(b => b.onclick = () => {
      const p = b.closest(".passage"), oui = b.getAttribute("aria-pressed") !== "true";
      for (const q of p === tout ? passages : [p]) $$("[data-sens]", q).forEach(x => x.setAttribute("aria-pressed", oui && x.dataset.sens === b.dataset.sens));
      accorder();
    });
    accorder();
  }
};

/* zone de saisie à rubriques : le formulaire choisi, ses champs, ceux qu'on ajoute. terrain : les informations épinglées.
   plan : les rubriques d'une séance déjà saisie, qu'on garde tant qu'on ne change pas de formulaire. */
function zoneChamps(zone, { modele = null, plan = null, valeurs = {}, ajouts = [], terrain = false, ouvert = false, replie = false } = {}) {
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
      const deplie = ouverts.has(b.id) || (premier && !replie && (terrain ? ouvert : b.champs.some(c => etat.valeurs[c])));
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
const champsPartages = () => Store.db.champs.filter(c => !c.retire && !c.signale && accedeChamp(c));
/* les champs des formulaires qui te sont ouverts, avec le nom des formulaires qui les contiennent ; « tous » dès qu'un formulaire ouvert à tous le contient */
const RANG_ACCES = { tous: 0, certains: 1, moi: 2 };
/* une couleur stable (parmi huit) pour chaque personne ou groupe, la même à chaque visite */
const teintesDe = cles => {
  const prises = new Set(), res = {};
  [...cles].sort().forEach(k => { let i = [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 8; for (let n = 0; n < 8 && prises.has(i) && prises.size < 8; n++) i = (i + 1) % 8; prises.add(i); res[k] = i; });
  return res;
};
/* un champ de formulaire se modifie quand tous les formulaires en ligne qui le contiennent sont à toi (et qu'il y en a) */
const formsDuChamp = c => (c.forms || []).filter(f => f.enLigne);
const modifiableChamp = c => c.forms ? formsDuChamp(c).length > 0 && formsDuChamp(c).every(f => f.auteur === Store.moi) : c.auteur === Store.moi;
/* les personnes à qui proposer un changement : l'auteur du champ, ou celles qui ont créé les formulaires qui le contiennent */
const auteursDuChamp = c => [...new Set(c.forms ? formsDuChamp(c).map(f => f.auteur) : [c.auteur])].filter(a => a && a !== Store.moi && Store.membre(a));
const enregistrerChampDeFormulaire = async c => {
  const { id, forms, formulaires, acces, avec, ligne, signale, auteur, date, retire, ...def } = c;
  for (const f of formsDuChamp(c)) {
    const brut = (Store.db.formulairesEnLigne || []).find(x => x.id === f.id), a = Modeles.actuel(Modeles.origine(f.id));
    const base = (brut && brut.version) || { nom: a.nom, quand: a.quand, blocs: a.blocs, aides: a.aides };
    await enregistrerEnLigne(f.id, { ...base, champs: { ...(base.champs || {}), [id]: def } });
  }
  await Base.rafraichir();
};
/* une proposition part comme un message privé, chiffré, à l'auteur */
const proposerModification = c => proposer(auteursDuChamp(c), "champ", c.nom);
/* même chose pour un formulaire : la proposition part à celle ou celui qui l'a créé */
const auteurDuFormulaire = m => m.enLigne && m.auteur && m.auteur !== Store.moi && Store.membre(m.auteur) ? [m.auteur] : [];
async function proposer(auteurs, genre, nom) {
  if (!auteurs.length) return;
  const c = { nom };
  if (!await Coffre.pret()) { toast("Active d'abord le chiffrement dans « Messages » pour envoyer une proposition."); return; }
  const qui = auteurs.map(a => Store.nom(a)).join(", ");
  const texte = await demander({ titre: `Proposer une modification ${genre === "champ" ? "du champ" : "du formulaire"} « ${c.nom} »`, texte: `Ton message part en privé à ${qui}, qui décide de le suivre ou non.`, champ: "zone", ok: "Envoyer" });
  if (!texte) return;
  const message = `Proposition pour le ${genre === "champ" ? "champ" : "formulaire"} « ${c.nom} » :\n${texte}`;
  for (const a of auteurs) {
    const cle = await Coffre.cleDe(a);
    if (!cle) { toast(`${Store.nom(a)} doit d'abord activer le chiffrement dans « Messages ».`); continue; }
    if (await tenter(() => Base.faire(async () => Base.rpc("ecrire", { destinataire: Store.membre(a).uid, message: await Coffre.sceller(cle, message) })))) toast(`Proposition envoyée à ${Store.nom(a)}.`);
  }
}
function champsDesFormulaires() {
  const vus = new Map();
  Modeles.liste.filter(m => Modeles.accede(m)).forEach(m => {
    const f = Modeles.actuel(m), ouvert = !m.prive && !m.groupe;
    new Set([...Modeles.blocsOrigine(m), ...f.blocs].flatMap(b => b.champs)).forEach(id => {
      const x = vus.get(id) || { id, acces: "moi", formulaires: [], forms: [], avec: new Set() }, acces = ouvert ? "tous" : (m.avecMembres || []).length || (m.avecGroupes || []).length || m.groupe || m.auteur !== Store.moi ? "certains" : "moi";
      x.forms.push({ id: m.id, auteur: m.auteur, enLigne: !!m.enLigne });
      if (!ouvert) [m.auteur && "m:" + m.auteur, ...(m.avecMembres || []).map(i => "m:" + i), m.groupe && "g:" + m.groupe, ...(m.avecGroupes || []).map(g => "g:" + g)].filter(Boolean).forEach(k => x.avec.add(k));
      x.formulaires.push(ouvert ? f.nom : `${f.nom} (${acces === "moi" ? "privé" : "partagé"})`);
      if (RANG_ACCES[acces] < RANG_ACCES[x.acces]) x.acces = acces;
      vus.set(id, x);
    });
  });
  return [...vus.values()].map(x => ({ ...(Modeles.fixes.get(x.id) || {}), ...x })).filter(c => c.nom);
}
const filtreChamps = { acces: "", avec: "" };

/* le mode d'affichage d'une liste : des mots, pas d'icônes ; le dernier choisi est retenu pour chaque page, sur cet appareil */
const MODES_AFFICHAGE = { detail: "Détaillée", compact: "Compacte", mosaique: "Mosaïque", tableau: "Tableau" };
const Vues = {
  mode(page, permis) { const m = (Store.db.vues || {})[page]; return permis.includes(m) ? m : permis[0]; },
  barre(page, permis) {
    const m = this.mode(page, permis);
    return `<div class="vues"><label>Affichage<select data-vue>${permis.map(k => `<option value="${k}"${k === m ? " selected" : ""}>${MODES_AFFICHAGE[k]}</option>`).join("")}</select></label></div>`;
  },
  brancher(zone, page, refaire) {
    $$("[data-vue]", zone).forEach(s => s.onchange = () => { (Store.db.vues = Store.db.vues || {})[page] = s.value; Store.sauver(); refaire(); });
  }
};

/* qui peut utiliser un formulaire ou un champ : tout le monde, ou seulement la personne qui l'a créé et celles et ceux qu'elle coche */
function htmlPortee(x) {
  const coche = oui => oui ? " checked" : "", groupes = Store.db.groupes.filter(g => (g.membres.includes(Store.moi) || g.createur === Store.moi) && !g.aCreer);
  return `<fieldset class="portee-form"><label class="case"><input type="radio" name="portee" value="tous"${coche(!x.prive)}> Tout le monde</label>` +
    `<label class="case"><input type="radio" name="portee" value="choix"${coche(x.prive)}> Seulement toi, et la sélection cochée ci-dessous</label><div>` +
    `<p class="aide">Groupes</p>${groupes.map(g => `<label class="case"><input type="checkbox" name="groupe" value="${esc(g.id)}"${coche((x.avecGroupes || []).includes(g.id))}> ${esc(g.nom)}</label>`).join("") || `<p class="aide">Aucun groupe.</p>`}` +
    `<p class="aide">Personnes</p>${membresActifs().filter(m => m.id !== Store.moi).map(m => `<label class="case"><input type="checkbox" name="membre" value="${esc(m.id)}"${coche((x.avecMembres || []).includes(m.id))}> ${esc(m.nom)}</label>`).join("")}</div></fieldset>`;
}
/* ce que la personne a choisi dans la fenêtre : { tous, qui (identifiants en ligne), dans (groupes) } */
function lirePortee(d) {
  const tous = d.querySelector("[name=portee]:checked").value === "tous";
  return { tous, qui: tous ? [] : $$("[name=membre]:checked", d).map(x => Store.membre(x.value).uid), dans: tous ? [] : $$("[name=groupe]:checked", d).map(x => x.value) };
}
/* un champ est proposé à ceux qui y ont droit */
const accedeChamp = c => !c.prive || c.auteur === Store.moi || (c.avecMembres || []).includes(Store.moi) || (c.avecGroupes || []).some(g => Modeles.membreDe(g));

/* En ligne (supabase/008_champs_place.sql), les champs créés sont ceux de tous les membres ; sinon ils restent sur
   l'appareil, et partent à la première visite une fois la base prête. */
const Champs = {
  get enLigne() { return Base.connecte && !!Store.db.champsEnLigne; },
  recevoir(liste, ici) {
    const db = Store.db;
    db.champsEnLigne = !!liste;
    if (!liste) return;
    const recus = liste.map(c => ({ aide: "", options: [], ...c.definition, id: c.id, auteur: c.auteur ? ici(c.auteur) : null, date: Date.parse(c.cree), retire: c.retire, prive: !!c.prive, avecMembres: (c.avec_membres || []).map(ici), avecGroupes: c.avec_groupes || [],
      signale: c.signale ? { ...c.signale, par: ici(c.signale.par) } : null, enLigne: true }));
    db.champs = [...recus, ...db.champs.filter(c => !c.enLigne && !recus.some(x => x.id === c.id))];
  },
  poser(c) {
    const choix = c.prive ? { tous: false, qui: (c.avecMembres || []).map(id => (Store.membre(id) || {}).uid).filter(Boolean), dans: c.avecGroupes || [] } : {};
    return Base.rpc("poser_champ", { identifiant: c.id, definition: { nom: c.nom, type: c.type, aide: c.aide, options: c.options }, ...choix });
  },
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
function editerChamp(c, nomPropose = "", enregistrer = null) {
  const d = $("#dlg");
  d.innerHTML = `<form><h2>${c ? "Modifier le champ" : "Nouveau champ"} ${bulle("Il sera proposé à l'ensemble des membres, ou seulement à la sélection que tu fais. N'y mets rien qui concerne une personne en particulier.")}</h2>` +
    `<label>Nom du champ<input name="nom" maxlength="80" value="${esc(c ? c.nom : nomPropose)}"></label>` +
    `<label>Type de saisie<select name="type"${c ? " disabled" : ""}>${Object.entries(TYPES).map(([k, n]) => `<option value="${k}"${c && c.type === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>` +
    `<label data-options hidden>Choix proposés, un par ligne<textarea name="options" rows="4" maxlength="1500">${esc(c ? c.options.join("\n") : "")}</textarea></label>` +
    `<label>Aide à la saisie (facultatif)<textarea name="aide" rows="2" maxlength="600" placeholder="Ce qu'il faut observer ou demander">${esc(c ? c.aide : "")}</textarea></label>` +
    (Champs.enLigne && !(c && c.forms) && (!c || c.auteur === Store.moi) ? `<h3>Qui peut l'utiliser ?</h3>${htmlPortee(c || {})}` : "") +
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
      if ($("[name=portee]", d)) {
        const p = lirePortee(d), moi = Store.membre(Store.moi);
        Object.assign(neuf, { prive: !p.tous, avecMembres: Store.db.membres.filter(m => p.qui.includes(m.uid)).map(m => m.id), avecGroupes: p.dans });
      }
      enCours = true;
      try { await (enregistrer || (x => Champs.enregistrer(x)))(neuf); }
      catch (x) { if (!(x instanceof ErreurBase)) console.error(x); enCours = false; erreur.textContent = Base.message(x); return; }
      finir(neuf.id);
    };
    d.showModal();
    f.nom.focus();
  });
}

function pageChamps(page) {
  const moi = Store.moi, crees = Store.db.champs.filter(c => !c.retire || c.auteur === moi);
  const actions = c => modifiableChamp(c) ? boutonIco("modifier", "Modifier le champ", `data-a="modifier" data-id="${esc(c.id)}"`)
    : auteursDuChamp(c).length ? `<button type="button" data-a="proposer" data-id="${esc(c.id)}">Proposer une modification</button>` : "";
  const fiche = (c, pied) => `<div class="carte"><div class="rang entre"><span><strong>${esc(c.nom)}</strong> ${bulle(esc(c.aide))}</span><span class="badge type">${TYPES[c.type]}</span></div>` +
    (c.options.length ? `<p class="detail">${c.options.map(esc).join(SEPARATEUR)}</p>` : "") + pied + `</div>`;
  const liste = [
    ...champsDesFormulaires().map(c => ({ acces: c.acces, avec: c.avec, ligne: [c.nom, TYPES[c.type], c.formulaires.join(", "), c.acces], html: fiche(c, `<div class="rang entre detail"><span class="meta">${c.acces === "moi" ? "Privé · " : c.acces === "certains" ? "Partagé · " : ""}dans ${c.formulaires.map(esc).join(", ")}</span><span class="rang">${actions(c)}</span></div>`) })),
    ...crees.filter(accedeChamp).map(c => ({ avec: c.prive ? new Set([c.auteur && "m:" + c.auteur, ...(c.avecMembres || []).map(i => "m:" + i), ...(c.avecGroupes || []).map(g => "g:" + g)].filter(Boolean)) : new Set(), acces: !c.prive ? "tous" : (c.avecMembres || []).length || (c.avecGroupes || []).length || c.auteur !== Store.moi ? "certains" : "moi", ligne: [c.nom, TYPES[c.type], "créé par " + Store.nom(c.auteur), !c.prive ? "tous" : (c.avecMembres || []).length || (c.avecGroupes || []).length || c.auteur !== Store.moi ? "certains" : "moi"], html: c.signale && c.auteur !== moi ? `<div class="carte aide">Champ signalé, en attente de correction.</div>` : fiche(c,
      (c.signale ? `<p class="alerte">Signalé : ${esc(c.signale.motif)}. Corrige-le pour le proposer à nouveau.</p>` : "") +
      `<div class="rang detail"><span class="meta">créé par ${esc(Store.nom(c.auteur))}${c.prive ? (c.auteur === Store.moi ? ((c.avecMembres || []).length || (c.avecGroupes || []).length ? " · partagé avec : " + nomsDuPartage(c).map(esc).join(", ") : " · privé : toi seule") : " · partagé avec toi") : ""}${c.retire ? " · retiré de la liste" : ""}</span><span class="rang pousse">` +
      (c.auteur === moi ? boutonIco("modifier", "Modifier le champ", `data-a="modifier" data-id="${c.id}"`) + (c.retire ? `<button data-a="retirer" data-id="${c.id}">Remettre</button>` : boutonIco("retirer", "Retirer de la liste", `data-a="retirer" data-id="${c.id}"`)) : actions(c) + boutonIco("signaler", "Signaler le champ", `data-a="signaler" data-id="${c.id}"`)) + `</span></div>`) }))
  ];
  /* qui a accès : les personnes et les groupes cités par le partage des champs que tu vois */
  const citesAvec = [...new Set(liste.flatMap(x => [...(x.avec || [])]))].filter(k => k !== "m:" + moi), nomAvec = k => k[0] === "g" ? `Groupe ${(Store.db.groupes.find(g => g.id === k.slice(2)) || { nom: "inconnu" }).nom}` : Store.nom(k.slice(2));
  if (filtreChamps.avec && !citesAvec.includes(filtreChamps.avec)) filtreChamps.avec = "";
  const teintes = teintesDe(citesAvec);
  const vus = liste.filter(x => (!filtreChamps.acces || x.acces === filtreChamps.acces) && (!filtreChamps.avec || (x.avec || new Set()).has(filtreChamps.avec))), mode = Vues.mode("champs", ["detail", "compact", "mosaique", "tableau"]);
  const ACCES_NOMS = { tous: "Tout le monde", certains: "Une sélection", moi: "Toi seule" };
  const corps = !vus.length ? `<p class="aide">Aucun champ pour ce filtre.</p>` : mode === "tableau"
    ? `<div class="carte defile-x"><table class="tableau"><tr><th>Nom</th><th>Type</th><th>Formulaires ou auteur</th><th>Accès</th></tr>${vus.map(x => `<tr><td><strong>${esc(x.ligne[0])}</strong></td><td>${esc(x.ligne[1])}</td><td>${esc(x.ligne[2])}</td><td>${ACCES_NOMS[x.ligne[3]]}</td></tr>`).join("")}</table></div>`
    : `<div class="liste vue-${mode}">${vus.map(x => x.html).join("")}</div>`;
  page.innerHTML = `<div class="rang entre centre"><h2>Champs ${bulle("Les champs des formulaires qui te sont ouverts, et ceux créés par les membres. Chacun peut les ajouter à ses séances ou aux informations épinglées d'un cas. « Ouverts à tout le monde » : visibles par l'ensemble des membres. « Privés » : à toi seule. Sous « Accessibles à », chaque pastille de couleur montre les champs réservés à une personne ou à un groupe. Un champ de formulaire suit l'accès de son formulaire.")}</h2><button class="ajout" id="creer">+ Créer un champ</button></div>` +
    `<div class="rang barre-liste"><div class="rang puces" role="group" aria-label="Accès">${[["", "Tous"], ["tous", "Ouverts à tout le monde"], ["moi", "Privés"]].map(([k, n]) => `<button type="button" data-acces="${k}" class="${filtreChamps.acces === k && !filtreChamps.avec ? "actif" : ""}" aria-pressed="${filtreChamps.acces === k && !filtreChamps.avec}">${n}</button>`).join("")}</div>` +
    Vues.barre("champs", ["detail", "compact", "mosaique", "tableau"]) + `</div>` +
    (citesAvec.length ? `<div class="rang puces" role="group" aria-label="Accessibles à"><span class="meta">Accessibles à</span>${[...citesAvec].sort((a, b) => nomAvec(a).localeCompare(nomAvec(b), "fr")).map(k => `<button type="button" data-avec="${esc(k)}" class="f-p${teintes[k]}${k === filtreChamps.avec ? " actif" : ""}" aria-pressed="${k === filtreChamps.avec}">${esc(nomAvec(k))}</button>`).join("")}</div>` : "") + corps;
  Vues.brancher(page, "champs", () => pageChamps(page));
  $$("[data-acces]", page).forEach(b => b.onclick = () => { filtreChamps.acces = b.dataset.acces; filtreChamps.avec = ""; pageChamps(page); });
  $$("[data-avec]", page).forEach(b => b.onclick = () => { filtreChamps.avec = filtreChamps.avec === b.dataset.avec ? "" : b.dataset.avec; filtreChamps.acces = ""; pageChamps(page); });
  $("#creer").onclick = async () => { if (await editerChamp(null)) pageChamps(page); };
  $$("[data-a]", page).forEach(b => b.onclick = async () => {
    const c = Store.db.champs.find(x => x.id === b.dataset.id) || champsDesFormulaires().find(x => x.id === b.dataset.id);
    if (b.dataset.a === "proposer") { await proposerModification(c); return; }
    if (b.dataset.a === "modifier") { if (!await editerChamp(c, "", c.forms ? enregistrerChampDeFormulaire : null)) return; }
    else if (b.dataset.a === "retirer") { if (await tenter(() => Champs.retirer(c)) && c.retire) toast("Retiré de la liste. Les cas qui l'utilisent le gardent."); }
    else { const s = await signalement(); if (!s) return; await tenter(() => Champs.signaler(c, s)); }
    pageChamps(page);
  });
}
