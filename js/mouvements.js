"use strict";
/* Pastilles des cinq mouvements, sur les champs rangés par mouvement (ils ont pour identifiant le nom du mouvement). */
const Mouvements = {
  NOMS: { bois: "Bois", feu: "Feu", terre: "Terre", metal: "Métal", eau: "Eau" },
  pastille(m) { return `<span class="pastille ${m}" role="img" aria-label="${this.NOMS[m]}" title="${this.NOMS[m]}"></span>`; },
  champ(k) { return Object.hasOwn(this.NOMS, k) ? this.pastille(k) : ""; }
};
