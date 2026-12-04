"use strict";
/* Prototype : tout reste dans ce navigateur (localStorage pour les textes, IndexedDB pour les photos et notes vocales).
   Pour la mise en ligne, seul ce fichier sera remplacé par la base partagée avec comptes. */
const CLE = "cas-cliniques-prototype-v2";

const Store = {
  db: null,
  charger() {
    try { this.db = JSON.parse(localStorage.getItem(CLE)); } catch (e) { this.db = null; }
    if (!this.db) { this.db = demonstration(); this.sauver(); }
    if (!this.db.champs) this.db.champs = [];
    this.db.membres.forEach(m => { if (m.attente && !(this.db.demandes || []).some(d => d.membre === m.id)) delete m.attente; });
  },
  /* ce que déclarent les formulaires : la personne à qui est la plateforme, et les groupes auxquels des formulaires sont liés */
  completer({ proprietaire, groupes }) {
    if (!proprietaire) return;
    let change = false;
    if (!this.membre(proprietaire.id)) { this.db.membres.unshift({ ...proprietaire }); this.db.moi = proprietaire.id; change = true; }
    for (const g of groupes) if (!this.db.groupes.some(x => x.id === g.id)) { this.db.groupes.push({ ...g, membres: [...g.membres], createur: proprietaire.id }); change = true; }
    if (change) this.sauver();
  },
  sauver() {
    try { localStorage.setItem(CLE, JSON.stringify(this.db)); }
    catch (e) { toast("Enregistrement impossible : mémoire du navigateur pleine."); throw e; }
  },
  async raz() { localStorage.removeItem(CLE); await Medias.vider(); location.hash = "#/cas"; location.reload(); },
  get moi() { return this.db.moi; },
  membre(id) { return this.db.membres.find(m => m.id === id); },
  nom(id) { return (this.membre(id) || { nom: "Membre parti" }).nom; },
  cas(id) { return this.db.cas.find(c => c.id === id); }
};

/* chiffrement des cas protégés : la clé vient du mot de passe et n'est jamais enregistrée */
const Secret = {
  ouverts: new Map(),                       // id du cas -> { cle, contenu } tant que la page est ouverte
  b64(ab) { let s = ""; for (const o of new Uint8Array(ab)) s += String.fromCharCode(o); return btoa(s); },
  octets(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); },
  sel() { return this.b64(crypto.getRandomValues(new Uint8Array(16))); },
  async cle(motDePasse, sel) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(motDePasse), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: this.octets(sel), iterations: 310000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  },
  async chiffrerOctets(cle, ab) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cle, ab) }; },
  dechiffrerOctets(cle, v) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: v.iv }, cle, v.data); },
  async chiffrer(cle, objet) { const r = await this.chiffrerOctets(cle, new TextEncoder().encode(JSON.stringify(objet))); return { iv: this.b64(r.iv), data: this.b64(r.data) }; },
  async dechiffrer(cle, c) { return JSON.parse(new TextDecoder().decode(await this.dechiffrerOctets(cle, { iv: this.octets(c.iv), data: this.octets(c.data) }))); }
};

const Medias = {
  _base: null,
  base() {
    return this._base || (this._base = new Promise((ok, ko) => {
      const r = indexedDB.open("cas-cliniques-medias", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("m");
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    }));
  },
  async tx(mode, f) {
    const db = await this.base();
    return new Promise((ok, ko) => { const t = db.transaction("m", mode), r = f(t.objectStore("m")); t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); });
  },
  async ecrire(id, blob, cle) {
    const ab = await blob.arrayBuffer();
    const v = cle ? { ...(await Secret.chiffrerOctets(cle, ab)), type: blob.type } : { data: ab, type: blob.type };
    await this.tx("readwrite", s => s.put(v, id));
  },
  async lire(id, cle) {
    const v = await this.tx("readonly", s => s.get(id));
    if (!v) return null;
    return new Blob([v.iv ? await Secret.dechiffrerOctets(cle, v) : v.data], { type: v.type });
  },
  supprimer(id) { return this.tx("readwrite", s => s.delete(id)); },
  vider() { return this.tx("readwrite", s => s.clear()); }
};

/* cas inventés */
function demonstration() {
  const h = 3600e3, m = Date.now();
  const cas = (id, auteur, il_y_a, titre, sexe, age, statut, visibilite, contenu, nb = 0) =>
    ({ id, auteur, date: m - il_y_a, titre, sexe, age, statut, visibilite, protege: null, contenu, nb, activite: m - il_y_a, activitePar: auteur, vus: {} });
  const tous = { tous: true, membres: [], groupes: [] };
  const base = o => ({ question: "", motif: "", terrain: {}, masque: false, syndromes: [], seances: [], commentaires: [], hypotheses: {}, synthese: "", ...o });
  const seance = (id, delai, champs, modele = "m1", ajouts = []) => ({ id, delai, modele, champs, ajouts, medias: [] });
  return {
    moi: "ines",
    champs: [
      { id: "x-demo1", nom: "Moment le plus difficile", type: "multi", aide: "", options: ["Matin", "Après-midi", "Soir", "Nuit"], auteur: "claire", date: m - 30 * h },
      { id: "x-demo2", nom: "Gêne au quotidien", type: "echelle", aide: "0 : aucune. 10 : ne peut plus rien faire.", options: [], auteur: "marc", date: m - 28 * h }
    ],
    membres: [
      { id: "claire", nom: "Claire", presentation: "En troisième année. S'intéresse au sommeil." },
      { id: "marc", nom: "Marc", presentation: "En cabinet depuis quelques années, surtout des douleurs." },
      { id: "ines", nom: "Inès" },
      { id: "karim", nom: "Karim" }
    ],
    groupes: [{ id: "g1", nom: "Promotion du mardi", createur: "claire", membres: ["claire", "ines", "karim"] }],
    cas: [
      cas("c1", "claire", 2 * h, "Insomnie avec réveils à 3 h", "Femme", "45-49 ans", "avis", tous, base({
        motif: "Réveils à 3 h depuis six mois.",
        terrain: { mode_de_vie: "Travail de bureau, couchée vers minuit, peu d'activité.", consommation: "Pas de tabac. Un verre de vin le soir. Trois cafés par jour.", traitements: "Aucun traitement en cours.", antecedents: "Migraines dans la jeunesse." }, question: "Le traitement aide à l'endormissement mais pas aux réveils. Que changeriez-vous ?",
        masque: true, syndromes: ["organes/foie_vide_yin"],
        seances: [
          seance("s1", "", { "x-demo1": "Nuit", histoire: "Bouche sèche, irritabilité, bouffées de chaleur.", sommeil: "Endormissement long, réveil à 3 h.", langue: "Rouge, peu d'enduit.", pouls: "Fin, en corde.",
            diagnostic: "Vide de yīn du Foie avec montée du yáng.", principe: "Nourrir le yīn, abaisser le yáng.", points: "F3, Rn3, Rt6, C7." }, "m1", [{ c: "x-demo1", bloc: "histoire" }]),
          seance("s2", "une semaine après", { sommeil: "Endormissement plus facile, réveils inchangés." })],
        commentaires: [
          { id: "m1", auteur: "marc", date: m - h, cible: "s1.langue", texte: "La pointe est-elle plus rouge que le reste ?", medias: [] },
          { id: "m2", auteur: "claire", date: m - h / 2, cible: "s1.langue", texte: "Oui, avec quelques points rouges.", medias: [] }]
      }), 2),
      cas("c2", "marc", 26 * h, "Douleur d'épaule après une chute", "Homme", "60-64 ans", "suivi", tous, base({
        motif: "Épaule droite douloureuse depuis une chute.",
        terrain: { consommation: "Cinq cigarettes par jour.", traitements: "Traitement contre l'hypertension.", antecedents: "Fracture du poignet droit ancienne." },
        seances: [
          seance("s1", "", { ai_type: "Douleur localisée", ai_localisation: "Face latérale, aggravée par l'élévation du bras.", "x-demo2": "7", pouls: "En corde.", diagnostic: "Stase de qì et de sang dans les canaux de l'épaule.", principe: "Faire circuler le qì et le sang dans les canaux de l'épaule.", points: "Points locaux et un point à distance." }, "m3", [{ c: "x-demo2", bloc: "histoire" }]),
          seance("s2", "cinq jours après", { ai_localisation: "Amplitude meilleure, douleur nocturne persistante.", "x-demo2": "4", pouls: "Moins tendu.", diagnostic: "Stase en voie de résolution, sang à soutenir.", principe: "Poursuivre, et soutenir le sang pour la nuit." }, "m3", [{ c: "x-demo2", bloc: "histoire" }])]
      })),
      cas("c3", "ines", 200 * h, "Ballonnements et fatigue", "Femme", "30-34 ans", "clos", { tous: false, membres: ["marc"], groupes: ["g1"] }, base({
        motif: "Ventre gonflé après les repas, fatigue.", syndromes: ["organes/rate_vide_qi"],
        synthese: "Les repas tièdes et réguliers ont compté autant que les séances.",
        seances: [seance("s1", "", { digestion: "Ballonnements après les repas, selles molles.", langue: "Pâle, bords dentelés.", diagnostic: "Vide de qì de la Rate." })]
      }))
    ],
    idees: {}
  };
}
