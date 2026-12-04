"use strict";
/* Les cases à cocher de la page Syndromes. Chaque case vient du classement de la fiche, ou de ce que son nom dit en toutes
   lettres ; pour le facteur en cause s'ajoute celui que son mécanisme met en jeu sans que le nom le dise
   (champ « facteurs », rempli par l'export). Rien n'est déduit des signes. */
const ORGANES = { "Foie": /\bfoie\b/, "Vésicule Biliaire": /vesicule biliaire/, "Cœur": /\bcoeur\b/, "Intestin Grêle": /intestin grele/,
  "Enveloppe du Cœur": /enveloppe du coeur/, "Trois Foyers": /trois foyers/, "Rate": /\brate\b/, "Estomac": /\bestomac\b/,
  "Poumon": /\bpoumons?\b/, "Gros Intestin": /gros intestin/, "Rein": /\breins?\b/, "Vessie": /\bvessie\b/ };
const SUBSTANCES = { "Qì": /\bqi\b/, "Sang": /\bsang\b/, "Essence (Jīng)": /\bjing\b/, "Liquides (Jīn Yè)": /liquides|\bjin\b/ };
const FACTEURS = { "Vent": /\bvent\b/, "Froid": /\bfroid\b/, "Chaleur ou Feu": /chaleur|\bfeu\b|tiedeur/, "Humidité": /humidite/,
  "Sécheresse": /secheresse/, "Mucosités": /mucosites/, "Stagnation ou Stase": /stagn|stase/ };
const VAISSEAUX = { chong: "Chōng mài", ren: "Rèn mài", du: "Dū mài", dai: "Dài mài", yinwei: "Yīn wéi mài", yangwei: "Yáng wéi mài", yinqiao: "Yīn qiāo mài", yangqiao: "Yáng qiāo mài" };

const simple = s => normaliser(s).replace(/œ/g, "oe");
const reperer = (table, texte) => Object.keys(table).filter(k => table[k].test(texte));
/* les domaines dont les noms parlent d'organes, de substances et de facteurs */
const parNom = f => f.domaine === "organes" || f.domaine === "qi_sang_liquides" || f.domaine === "externes";
const methode = (f, debut) => f.domaine === "externes" && f.groupe.startsWith(debut) ? [f.sous] : [];

/* Deux origines : externe (la catégorie Externes, et les fiches d'organe classées « syndromes externes »), le reste interne ou mixte */
const EXTERNE = "Origine externe", INTERNE = "Origine interne ou mixte";
const origine = f => f.domaine === "externes" || /syndromes externes/i.test(f.sous) ? EXTERNE : INTERNE;
/* les listes propres à une origine sont rangées sous son nom ; les autres valent pour les deux */
const RANGEES = [["", ["categorie", "organe", "substance", "facteur"]], [EXTERNE, ["niveau", "couche", "foyer"]], [INTERNE, ["canal", "genre", "vaisseau"]]];

const FACETTES = [
  { id: "categorie", nom: "Catégorie", options: () => Object.values(DOMAINES), de: f => [DOMAINES[f.domaine]],
    parties: [[EXTERNE, [DOMAINES.externes]], [INTERNE, Object.values(DOMAINES).filter(d => d !== DOMAINES.externes)]] },
  { id: "organe", nom: "Organe", options: () => Object.keys(ORGANES), pastille: true, de: f => {
    if (!parNom(f)) return [];
    const t = simple(`${f.domaine === "organes" ? f.groupe + " " : ""}${f.nom}`);
    return Object.keys(ORGANES).filter(k => ORGANES[k].test(k === "Cœur" ? t.replace(/enveloppe du coeur/g, "") : t));
  } },
  { id: "substance", nom: "Substance", options: () => Object.keys(SUBSTANCES), de: f => parNom(f) ? reperer(SUBSTANCES, simple(`${f.domaine === "qi_sang_liquides" ? f.groupe + " " : ""}${f.nom}`).replace("couche du qi", "")) : [] },
  { id: "canal", nom: "Canal", options: () => Object.keys(ORGANES), pastille: true, de: f => f.domaine === "canaux" ? [f.sous] : [] },
  { id: "genre", nom: "Type de canal", options: () => ["Canal principal", "Canal luò", "Canal tendineux"], de: f => f.domaine === "canaux" ? [f.groupe] : [] },
  { id: "vaisseau", nom: "Vaisseau extraordinaire", options: () => Object.values(VAISSEAUX), de: f => {
    if (f.domaine !== "merveilleux_vaisseaux") return [];
    const v = f.id.split("/").pop();
    return (v === "huit" ? Object.keys(VAISSEAUX) : v === "wei" ? ["yinwei", "yangwei"] : v === "qiao" ? ["yinqiao", "yangqiao"] : [v]).map(k => VAISSEAUX[k]).filter(Boolean);
  } },
  { id: "niveau", nom: "Niveau (six niveaux)", options: () => ["Tài Yáng", "Yáng Míng", "Shào Yáng", "Tài Yīn", "Shào Yīn", "Jué Yīn"], de: f => methode(f, "Six niveaux") },
  { id: "couche", nom: "Couche (wèi, qì, yíng, xuè)", options: () => ["Wèi", "Qì", "Yíng", "Xuè"], de: f => methode(f, "Wèi-Qì") },
  { id: "foyer", nom: "Foyer (trois foyers)", options: () => ["Foyer supérieur", "Foyer moyen", "Foyer inférieur"], de: f => methode(f, "Trois foyers") },
  { id: "facteur", nom: "Facteur en cause", options: () => Object.keys(FACTEURS), de: f => {
    if (!parNom(f)) return [];
    const nommes = reperer(FACTEURS, simple(f.nom));
    return Object.keys(FACTEURS).filter(k => nommes.includes(k) || (f.facteurs || []).includes(k));
  } }
];

function facettesDe(f) { return f.facettes || (f.facettes = Object.fromEntries(FACETTES.map(x => [x.id, x.de(f)]))); }

Syndromes.pageListe = function (page) {
  if (!this.liste.length) { page.innerHTML = `<h2>Syndromes</h2><p class="aide">Les fiches de syndromes ne sont pas incluses dans cette version.</p>`; return; }
  const coches = this.filtre.coches;
  const choisies = id => coches[id] || [];
  const caseDe = (x, o) => this.liste.some(f => facettesDe(f)[x.id].includes(o)) ?
    `<label class="case"><input type="checkbox" data-f="${x.id}" value="${esc(o)}"${choisies(x.id).includes(o) ? " checked" : ""}> <span>${x.pastille ? Mouvements.pastille(Mouvements.ORGANES[simple(o)]) : ""}${esc(o)} <small></small></span></label>` : "";
  const liste = x => `<details class="filtre" data-f="${x.id}"><summary>${esc(x.nom)} <span class="nb"></span></summary><div class="cases">${(x.parties || [["", x.options()]]).map(([titre, options]) =>
    (titre ? `<p class="partie">${titre}</p>` : "") + options.map(o => caseDe(x, o)).join("")).join("")}</div></details>`;
  page.innerHTML = `<h2>Syndromes ${bulle("Pour vérifier les signes. Chacun peut proposer des idées de traitement sous un syndrome. Dans une même liste, les cases s'additionnent ; d'une liste à l'autre, elles se combinent.")}</h2>` + Mouvements.legende() +
    `<input type="search" id="q" placeholder="Un nom ou des signes : langue rouge insomnie" aria-label="Chercher" value="${esc(this.filtre.q)}">` +
    `<div class="rangees">${RANGEES.map(([titre, ids]) => (titre ? `<p class="partie">${titre}</p>` : "") + `<div class="filtres">${ids.map(id => liste(FACETTES.find(x => x.id === id))).join("")}</div>`).join("")}</div>` +
    `<div class="rang puces" id="actifs"></div><div id="res"></div>`;
  const rendre = () => {
    const base = this.chercher(this.filtre.q, "");
    const garde = (f, sauf) => FACETTES.every(x => x.id === sauf || !choisies(x.id).length || choisies(x.id).some(o => facettesDe(f)[x.id].includes(o)));
    for (const x of FACETTES) {
      const reste = base.filter(f => garde(f, x.id));
      $$(`input[data-f="${x.id}"]`, page).forEach(c => {
        const n = reste.filter(f => facettesDe(f)[x.id].includes(c.value)).length;
        $("small", c.parentElement).textContent = n;
        c.disabled = !n && !c.checked;
      });
      $(`details[data-f="${x.id}"] .nb`, page).textContent = choisies(x.id).length || "";
    }
    const actifs = FACETTES.flatMap(x => choisies(x.id).map(o => [x.id, o]));
    $("#actifs").innerHTML = actifs.map(([id, o]) => `<button type="button" data-oter="${id}" data-v="${esc(o)}" aria-label="Retirer ${esc(o)}">${esc(o)} ×</button>`).join("") +
      (actifs.length ? `<button type="button" class="discret" data-vider>tout décocher</button>` : "");
    const l = base.filter(f => garde(f));
    const rubrique = f => f.domaine === "externes" ? f.sous : f.domaine === "merveilleux_vaisseaux" ? "Vaisseaux extraordinaires" : f.groupe;
    const ligne = f => `<a class="carte ligne-synd" href="#/syndromes/${esc(f.id)}"><span>${Mouvements.syndrome(f.id)}${esc(f.nom)}</span><span class="meta">${esc(rubrique(f))}</span></a>`;
    /* les syndromes externes sont listés à part du reste */
    const parties = [EXTERNE, INTERNE].map(o => [o, l.filter(f => origine(f) === o)]).filter(x => x[1].length);
    $("#res").innerHTML = `<p class="aide">${l.length} syndrome${l.length > 1 ? "s" : ""}</p>` + parties.map(([o, fiches]) => `<h3 class="origine">${o} <small>${fiches.length}</small></h3>` + fiches.map(ligne).join("")).join("");
  };
  const cocher = (id, v, oui) => {
    coches[id] = oui ? [...new Set([...choisies(id), v])] : choisies(id).filter(x => x !== v);
    const c = $$(`input[data-f="${id}"]`, page).find(x => x.value === v);
    if (c) c.checked = oui;
    rendre();
  };
  $("#q").oninput = e => { this.filtre.q = e.target.value; rendre(); };
  $(".rangees", page).onchange = e => cocher(e.target.dataset.f, e.target.value, e.target.checked);
  $("#actifs").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.oter) cocher(b.dataset.oter, b.dataset.v, false);
    else { for (const k of Object.keys(coches)) delete coches[k]; $$(".rangees input", page).forEach(c => { c.checked = false; }); rendre(); }
  };
  rendre();
};
