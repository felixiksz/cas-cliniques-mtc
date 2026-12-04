"use strict";
const DOMAINES = { organes: "Organes", qi_sang_liquides: "Qì, sang, liquides", externes: "Externes", canaux: "Canaux", merveilleux_vaisseaux: "Vaisseaux extraordinaires" };

const Syndromes = {
  liste: [], parId: new Map(), filtre: { q: "", coches: {} },
  async charger() {
    try {
      const r = await fetch("donnees/syndromes.json");
      if (!r.ok) throw new Error(r.status);
      this.liste = await r.json();
    } catch (e) { this.liste = []; }
    this.parId = new Map(this.liste.map(f => [f.id, f]));
    this.liste.forEach(f => {
      f.titre = normaliser(`${f.nom} ${f.pinyin} ${f.groupe} ${f.sous}`);
      f.tout = f.titre + " " + normaliser(f.sections.map(s => s.texte || (s.items || []).join(" ") || (s.lignes || []).flat().join(" ")).join(" "));
    });
  },
  chercher(q, domaine) {
    const mots = normaliser(q).split(/\s+/).filter(Boolean);
    return this.liste.filter(f => (!domaine || f.domaine === domaine) && mots.every(m => f.tout.includes(m)))
      .sort((a, b) => mots.every(m => b.titre.includes(m)) - mots.every(m => a.titre.includes(m)));
  },
  nom(id) { const f = this.parId.get(id); return f ? f.nom : id; },
  lien(id) { return `<a class="etiquette" href="#/syndromes/${esc(id)}">${Mouvements.syndrome(id)}${esc(this.nom(id))}</a>`; },

  /* champ « choisir des syndromes » d'un formulaire */
  choix(zone, choisis, max = 8, change = () => {}) {
    zone.innerHTML = `<div class="rang puces"></div><input type="search" placeholder="Chercher un syndrome ou un signe" aria-label="Chercher un syndrome"><ul class="suggestions"></ul>`;
    const puces = () => {
      $(".puces", zone).innerHTML = [...choisis].map(id => `<button type="button" data-id="${esc(id)}" title="Retirer">${Mouvements.syndrome(id)}${esc(this.nom(id))} ×</button>`).join("");
      $$(".puces button", zone).forEach(b => b.onclick = () => { choisis.delete(b.dataset.id); puces(); change(); });
    };
    const saisie = $("input", zone), ul = $("ul", zone);
    saisie.oninput = () => {
      const l = saisie.value.trim().length < 2 ? [] : this.chercher(saisie.value, "").slice(0, 40);
      ul.innerHTML = l.map(f => `<li><button type="button" data-id="${esc(f.id)}">${Mouvements.syndrome(f.id)}${esc(f.nom)} <small>${esc(DOMAINES[f.domaine])} · ${esc(f.groupe)}</small></button></li>`).join("");
      $$("button", ul).forEach(b => b.onclick = () => { if (choisis.size < max) choisis.add(b.dataset.id); saisie.value = ""; ul.innerHTML = ""; puces(); change(); });
    };
    saisie.onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
    puces();
  },

  htmlSection(s) {
    if (s.type === "texte") return `<h3>${esc(s.titre)}</h3><p>${paragraphe(s.texte)}</p>`;
    if (s.type === "liste") return `<h3>${esc(s.titre)}</h3><ul>${s.items.map(i => `<li>${paragraphe(i)}</li>`).join("")}</ul>`;
    return `<h3>${esc(s.titre)}</h3><table><thead><tr>${s.colonnes.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${s.lignes.map((l, n) => `<tr class="${(s.forts || []).includes(n) ? "fort" : ""}">${l.map((c, j) => `<td data-col="${esc(s.colonnes[j])}">${paragraphe(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  },

  pageFiche(page, id) {
    const f = this.parId.get(id);
    if (!f) { page.innerHTML = `<p>Syndrome introuvable.</p><p><a href="#/syndromes">Retour aux syndromes</a></p>`; return; }
    const moi = Store.moi, idees = (Store.db.idees[id] || []);
    const lies = casVisibles().filter(c => { const t = contenuDe(c); return t && revele(c, t) && t.syndromes.includes(id); });
    page.innerHTML = `<p><a href="#/syndromes">‹ Syndromes</a></p><h2>${Mouvements.syndrome(id)}${esc(f.nom)}</h2><p class="aide">${esc([DOMAINES[f.domaine], f.groupe, f.sous, f.pinyin].filter(Boolean).join(" · "))}</p>` +
      f.sections.map(s => this.htmlSection(s)).join("") +
      `<h3>Idées de traitement</h3>` + (idees.length ? "" : `<p class="aide">Aucune idée pour l'instant.</p>`) +
      idees.map(i => i.signale && i.auteur !== moi ? `<div class="carte aide">Idée signalée, en attente de correction par son auteur.</div>` :
        `<div class="carte"><p class="meta"><strong>${esc(Store.nom(i.auteur))}</strong> · ${quand(i.date)}</p>${i.signale ? `<p class="alerte">Signalée : ${esc(i.signale.motif)}. Corrige-la pour la remettre en ligne.</p>` : ""}<p>${paragraphe(i.texte)}</p>` +
        `<div class="rang">${i.auteur === moi ? `<button data-a="corriger" data-i="${i.id}">Modifier</button><button class="danger" data-a="effacer" data-i="${i.id}">Supprimer</button>` : `<button class="signal" data-a="signaler" data-i="${i.id}">⚑ signaler</button>`}</div></div>`).join("") +
      `<form id="idee"><textarea name="t" rows="3" placeholder="Ton idée de traitement" aria-label="Ton idée de traitement"></textarea><p class="erreur"></p><button class="principal">Ajouter mon idée</button></form>` +
      (lies.length ? `<h3>Cas liés</h3><ul class="liens">${lies.map(c => `<li><a href="#/cas/${c.id}">${esc(c.titre)}</a></li>`).join("")}</ul>` : "");
    const refaire = () => { Store.sauver(); this.pageFiche(page, id); };
    $("#idee").onsubmit = e => {
      e.preventDefault();
      const t = e.target.t.value.trim();
      if (!t) { $("#idee .erreur").textContent = "Écris ton idée d'abord."; return; }
      (Store.db.idees[id] = idees).push({ id: uid(), auteur: moi, date: Date.now(), texte: t }); refaire();
    };
    $$("[data-i]", page).forEach(b => b.onclick = async () => {
      const i = idees.find(x => x.id === b.dataset.i);
      if (b.dataset.a === "corriger") { const t = await demander({ titre: "Modifier mon idée", champ: "zone", valeur: i.texte }); if (t) { i.texte = t; delete i.signale; refaire(); } }
      if (b.dataset.a === "effacer" && await demander({ titre: "Supprimer cette idée ?", ok: "Supprimer" })) { idees.splice(idees.indexOf(i), 1); refaire(); }
      if (b.dataset.a === "signaler") { const m = await signalement(); if (m) { i.signale = m; refaire(); } }
    });
  }
};

async function signalement() {
  const motif = await demander({ titre: "Signaler", texte: "Le contenu sera masqué tout de suite, jusqu'à ce que son auteur le corrige.", champ: "text", ok: "Signaler" });
  return motif ? { par: Store.moi, motif, date: Date.now() } : null;
}
