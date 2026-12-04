"use strict";
/* Pastilles des cinq mouvements. Un syndrome n'en reçoit une que si sa fiche le range sous un organe ou un canal :
   rien n'est deviné d'après le nom. */
const Mouvements = {
  NOMS: { bois: "Bois", feu: "Feu", terre: "Terre", metal: "Métal", eau: "Eau" },
  ORGANES: { foie: "bois", "vesicule biliaire": "bois", coeur: "feu", "intestin grele": "feu", "enveloppe du coeur": "feu", "trois foyers": "feu",
    rate: "terre", estomac: "terre", poumon: "metal", "gros intestin": "metal", rein: "eau", reins: "eau", vessie: "eau" },
  du(id) {
    const f = Syndromes.parId.get(id);
    const organes = !f ? "" : f.domaine === "organes" ? f.groupe : f.domaine === "canaux" ? f.sous : "";
    return [...new Set(organes.split(" - ").map(o => this.ORGANES[normaliser(o).replace(/œ/g, "oe").trim()]).filter(Boolean))];
  },
  pastille(m) { return `<span class="pastille ${m}" role="img" aria-label="${this.NOMS[m]}" title="${this.NOMS[m]}"></span>`; },
  syndrome(id) { return this.du(id).map(m => this.pastille(m)).join(""); },
  /* les champs rangés par mouvement ont pour identifiant le nom du mouvement */
  champ(k) { return Object.hasOwn(this.NOMS, k) ? this.pastille(k) : ""; },
  legende() { return `<p class="legende">${Object.entries(this.NOMS).map(([m, n]) => `<span>${this.pastille(m)}${n}</span>`).join("")}</p>`; }
};
