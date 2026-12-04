"use strict";
/* Prototype : tout reste dans ce navigateur (localStorage pour les textes, IndexedDB pour les photos et notes vocales).
   Pour la mise en ligne, seul ce fichier sera remplacé par la base partagée avec comptes. */
const CLE = "cas-cliniques-prototype-v2";

const Store = {
  db: null,
  charger(qui) {
    try { this.db = JSON.parse(localStorage.getItem(CLE)); } catch (e) { this.db = null; }
    if (!this.db) { this.db = demonstration(qui); this.sauver(); }
    if (!this.db.champs) this.db.champs = [];
    this.epurer(qui);
    /* un appareil, une personne */
    const compte = Base.session && (this.db.comptes || {})[Base.session.uid];
    const moi = [compte, qui.id].find(id => id && this.membre(id)) || this.db.membres[0].id;
    if (this.db.moi !== moi) { this.db.moi = moi; this.sauver(); }
  },
  /* la période d'essai avait quatre profils inventés, un groupe et trois cas à eux, et permettait de créer des comptes
     d'essai : on les retire une fois, sans toucher au reste (une copie de l'état d'avant reste dans le navigateur) */
  epurer(qui) {
    const db = this.db, essais = new Set(["claire", "marc", "ines", "karim", ...db.membres.filter(m => m.invitePar).map(m => m.id)]), essai = id => essais.has(id);
    if (!db.membres.some(m => essai(m.id))) return;
    try { localStorage.setItem(CLE + "-avant-epuration", JSON.stringify(db)); } catch (e) {}
    const neuf = demonstration(qui), repreneur = id => essai(id) ? qui.id : id;
    db.membres = db.membres.filter(m => !essai(m.id));
    if (!db.membres.some(m => m.id === qui.id)) db.membres.unshift(neuf.membres[0]);
    db.cas = [...neuf.cas, ...db.cas.filter(c => !["c1", "c2", "c3", "exemple"].includes(c.id) && !essai(c.auteur))];
    db.cas.forEach(c => {
      c.visibilite.membres = c.visibilite.membres.filter(id => !essai(id));
      c.visibilite.groupes = c.visibilite.groupes.filter(g => g !== "g1");
      if (c.contenu) c.contenu.commentaires = c.contenu.commentaires.filter(m => !essai(m.auteur));
    });
    db.groupes = db.groupes.filter(g => g.id !== "g1");
    db.groupes.forEach(g => { g.membres = g.membres.filter(id => !essai(id)); g.createur = repreneur(g.createur); });
    const ecrits = JSON.stringify([db.cas, db.formulaires || {}]);
    db.champs = db.champs.filter(c => !essai(c.auteur) || ecrits.includes(`"${c.id}"`));
    db.champs.forEach(c => { c.auteur = repreneur(c.auteur); });
    for (const k of Object.keys(db.idees || {})) db.idees[k] = db.idees[k].filter(i => !essai(i.auteur));
    db.messages = (db.messages || []).filter(m => !essai(m.auteur));
    db.demandes = (db.demandes || []).filter(d => !essai(d.membre));
    for (const [jeton, i] of Object.entries(db.invitations || {})) if (essai(i.par)) delete db.invitations[jeton];
    db.moi = repreneur(db.moi);
    this.sauver();
  },
  /* ce que déclarent les formulaires : la personne à qui est la plateforme, et les groupes auxquels des formulaires sont liés */
  completer({ proprietaire, groupes }) {
    if (!proprietaire || Base.connecte) return;
    let change = false;
    if (!this.membre(proprietaire.id)) { this.db.membres.unshift({ ...proprietaire }); this.db.moi = proprietaire.id; change = true; }
    for (const g of groupes) if (!this.db.groupes.some(x => x.id === g.id)) { this.db.groupes.push({ ...g, membres: [...g.membres], createur: proprietaire.id }); change = true; }
    /* les groupes ne gardent que des personnes connues */
    for (const g of this.db.groupes) { const n = g.membres.length; g.membres = g.membres.filter(id => this.membre(id)); if (g.membres.length !== n) change = true; }
    if (change) this.sauver();
  },
  sauver() {
    try { localStorage.setItem(CLE, JSON.stringify(this.db)); }
    catch (e) { toast("Enregistrement impossible : mémoire du navigateur pleine."); throw e; }
  },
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

/* un seul cas inventé, en exemple, au nom de la personne qui ouvre la plateforme (ou d'un profil « Invité ») */
function demonstration(qui) {
  const h = 3600e3, m = Date.now();
  const seance = (id, delai, champs) => ({ id, delai, modele: "libre", plan: Modeles.copie(SECOURS.modeles[0].blocs), champs, ajouts: [], medias: [] });
  const exemple = { id: "exemple", auteur: qui.id, date: m - 2 * h, titre: "Insomnie avec réveils à 3 h (exemple)", sexe: "Femme", age: "45-49 ans", statut: "avis",
    visibilite: { tous: true, membres: [], groupes: [] }, protege: null, nb: 1, activite: m - h, activitePar: qui.id, vus: { [qui.id]: m },
    contenu: { motif: "Réveils à 3 h depuis six mois.", question: "Le traitement aide à l'endormissement mais pas aux réveils. Que changeriez-vous ?", synthese: "", hypotheses: {}, masque: true,
      terrain: { mode_de_vie: "Travail de bureau, couchée vers minuit, peu d'activité.", consommation: "Pas de tabac. Un verre de vin le soir. Trois cafés par jour.", traitements: "Aucun traitement en cours.", antecedents: "Migraines dans la jeunesse." },
      seances: [
        seance("s1", "", { notes: "Endormissement long, réveil à 3 h. Bouche sèche, irritabilité, bouffées de chaleur.", pouls: "Fin, en corde.", langue: "Rouge, peu d'enduit.",
          diagnostic: "Vide de yīn du Foie avec montée du yáng.", principe: "Nourrir le yīn, abaisser le yáng. Points : F3, Rn3, Rt6, C7." }),
        seance("s2", "une semaine après", { notes: "Endormissement plus facile, réveils inchangés." })],
      commentaires: [{ id: "m1", auteur: qui.id, date: m - h, cible: "s1.langue", texte: "La pointe est plus rouge que le reste.", medias: [] }] } };
  return { moi: qui.id, champs: [], membres: [{ ...qui }], groupes: [], cas: [exemple] };
}
