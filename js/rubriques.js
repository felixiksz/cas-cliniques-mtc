"use strict";
/* Les formulaires de saisie sont dans donnees/modeles.json, hors du dépôt : une partie vient d'un cours.
   Sans ce fichier, seule la saisie libre ci-dessous est proposée. Il n'y a volontairement aucun champ « nom du patient ». */
const TYPES = { long: "Texte long", court: "Texte court", echelle: "Échelle de 0 à 10", nombre: "Nombre", ouinon: "Oui ou non", choix: "Un seul choix dans une liste", multi: "Plusieurs choix dans une liste" };
const SECOURS = {
  champs: { mode_de_vie: { nom: "Mode de vie" }, consommation: { nom: "Tabac, alcool, autres consommations" }, traitements: { nom: "Traitements en cours" }, antecedents: { nom: "Antécédents médicaux" },
    notes: { nom: "Notes" }, pouls: { nom: "Pouls" }, langue: { nom: "Langue" }, diagnostic: { nom: "Diagnostic" }, principe: { nom: "Principe de traitement" } },
  terrain: ["mode_de_vie", "consommation", "traitements", "antecedents"],
  communs: {},
  modeles: [{ id: "libre", nom: "Saisie libre", quand: "", blocs: [
    { id: "observations", nom: "Notes et observations", champs: ["notes", "pouls", "langue"] },
    { id: "diagnostic", nom: "Diagnostic", masquable: true, champs: ["diagnostic"] },
    { id: "traitement", nom: "Traitement", masquable: true, champs: ["principe"] }] }]
};

/* Un formulaire appartient à un groupe (ses membres l'utilisent et le modifient) ou à une personne (tout le monde l'utilise,
   elle seule le modifie). Les modifications sont enregistrées à part : on peut toujours revenir à la version d'origine. */
const Modeles = {
  liste: [], fixes: new Map(), terrain: [], communs: {}, proprietaire: null, groupes: [], fichier: null,
  async charger() {
    let d;
    try { const r = await fetch("donnees/modeles.json", { cache: "no-cache" }); if (!r.ok) throw new Error(r.status); d = await r.json(); }
    catch (e) { d = SECOURS; }
    this.fichier = d;
    this.composer();
  },
  /* les formulaires de ce que contient l'appareil, complétés par ceux de la base, que seuls les membres reçoivent */
  composer(enLigne = []) {
    const d = this.fichier, definir = champs => Object.entries(champs || {}).forEach(([id, c]) => this.fixes.set(id, { type: "long", aide: "", options: [], ...c, id }));
    this.fixes = new Map(); definir(d.champs);
    this.terrain = [...d.terrain]; this.communs = d.communs || {}; this.liste = [...d.modeles];
    this.proprietaire = d.proprietaire || null; this.groupes = d.groupes || [];
    for (const f of enLigne) {
      const o = f.origine, m = { id: f.id, nom: o.nom, quand: o.quand || "", blocs: o.blocs, auteur: f.auteur, groupe: f.groupe, prive: f.prive, avecMembres: f.avecMembres || [], avecGroupes: f.avecGroupes || [], enLigne: true, source: o.source };
      /* un formulaire créé d'après un PDF apporte ses champs, sans changer ceux que le site a déjà */
      const siens = { ...o.champs, ...(f.version || {}).champs };
      if (f.id.startsWith("i-")) definir(Object.fromEntries(Object.entries(siens).filter(([k]) => !this.fixes.has(k)))); else definir(siens);
      for (const k of o.terrain || []) if (!this.terrain.includes(k)) this.terrain.push(k);
      const i = this.liste.findIndex(x => x.id === f.id), libre = this.liste.findIndex(x => x.id === "libre");
      if (i >= 0) this.liste[i] = m; else this.liste.splice(libre < 0 ? this.liste.length : libre, 0, m);
    }
  },
  origine(id) { return this.liste.find(m => m.id === id); },
  copie: blocs => blocs.map(b => ({ id: b.id, nom: b.nom, masquable: !!b.masquable, champs: [...b.champs] })),
  blocsOrigine(m) { return this.copie(m.blocs.map(b => typeof b === "string" ? this.communs[b] : b)); },
  /* la version en cours d'un formulaire */
  actuel(m) { return { aides: {}, ...m, blocs: this.blocsOrigine(m), ...((Store.db.formulaires || {})[m.id] || {}) }; },
  get(id) { return this.actuel(this.origine(id) || this.liste.find(m => this.accede(m))); },
  membreDe(g) { const x = Store.db.groupes.find(y => y.id === g); return !!x && (x.createur === Store.moi || x.membres.includes(Store.moi)); },
  /* un formulaire privé n'est proposé qu'à son auteur, aux personnes et aux groupes avec qui il le partage */
  accede(m) { return m.prive ? m.auteur === Store.moi || (m.avecMembres || []).includes(Store.moi) || (m.avecGroupes || []).some(g => this.membreDe(g)) : !m.groupe || this.membreDe(m.groupe); },
  modifiable(m) { return m.groupe && !m.prive ? this.membreDe(m.groupe) : m.auteur === Store.moi; },
  disponibles() { return this.liste.filter(m => this.accede(m)).map(m => this.actuel(m)); },
  /* les champs des formulaires que ce membre peut utiliser */
  champsDisponibles() {
    const ids = new Set([...this.terrain, ...this.liste.filter(m => this.accede(m)).flatMap(m => [...this.blocsOrigine(m), ...this.actuel(m).blocs]).flatMap(b => b.champs)]);
    return [...ids].map(id => this.fixes.get(id)).filter(Boolean);
  },
  /* définition d'un champ : d'un formulaire d'origine, ou créé par un membre */
  def(id) {
    const f = this.fixes.get(id);
    if (f) return f;
    const c = Store.db.champs.find(x => x.id === id);
    if (!c) return Partage.champs.get(id) || (Store.db.champsImportes || {})[id] || { id, nom: "Champ inconnu", type: "long", aide: "", options: [] };
    return c.signale && c.auteur !== Store.moi ? { ...c, nom: "Champ signalé", aide: "" } : c;
  },
  /* le nom du formulaire d'une séance, même reçue de quelqu'un qui en a un que cet appareil n'a pas */
  nomDe(s) { const m = this.origine(s.modele); return m ? this.actuel(m).nom : s.modeleNom || this.get(s.modele).nom; },
  /* une séance garde les rubriques du formulaire tel qu'il était quand elle a été saisie */
  planDe(s) { const m = this.origine(s.modele); return s.plan || (m ? this.blocsOrigine(m) : this.get(s.modele).blocs); },
  /* rubriques : celles du plan, les champs ajoutés, puis tout ce qui a une valeur sans place. Ce qui était masquable le reste. */
  blocs(plan, ajouts, valeurs) {
    const blocs = this.copie(plan);
    const autres = { id: "autres", nom: "Autres champs", champs: [] }, caches = { id: "autres_masques", nom: "Autres champs masquables", masquable: true, champs: [] };
    blocs.push(autres, caches);
    const pris = new Set(blocs.flatMap(b => b.champs));
    const placer = (c, bloc, masque) => { if (pris.has(c)) return; pris.add(c); (blocs.find(b => b.id === bloc && (!masque || b.masquable)) || (masque ? caches : autres)).champs.push(c); };
    (ajouts || []).forEach(a => placer(a.c, a.bloc, a.masque));
    Object.keys(valeurs || {}).forEach(c => placer(c, "autres"));
    return blocs.filter(b => b !== caches || b.champs.length);
  },
  champsTerrain(ajouts, valeurs) { return [...new Set([...this.terrain, ...(ajouts || []).map(a => a.c), ...Object.keys(valeurs || {})])]; }
};

const AGES = ["0-9 ans", "10-17 ans", "18-24 ans", "25-29 ans", "30-34 ans", "35-39 ans", "40-44 ans", "45-49 ans", "50-54 ans", "55-59 ans", "60-64 ans", "65-69 ans", "70-79 ans", "80 ans et plus"];
const SEXES = ["Femme", "Homme", "Femme trans", "Homme trans", "Autre", "Non précisé"];
/* un cas en deux mots : le genre et l'âge ; un genre non précisé ne s'écrit pas */
const quiEst = c => [c.sexe === "Non précisé" ? "" : c.sexe, c.age].filter(Boolean).join(", ");
/* la taille et le poids, à la louche : des tranches, qui renseignent sans désigner personne */
const TAILLES = ["moins de 1,40 m", "1,40-1,49 m", "1,50-1,59 m", "1,60-1,69 m", "1,70-1,79 m", "1,80-1,89 m", "1,90 m et plus"];
const POIDS = ["moins de 30 kg", "30-44 kg", "45-54 kg", "55-64 kg", "65-74 kg", "75-84 kg", "85-94 kg", "95-109 kg", "110 kg et plus"];
/* ils voyagent avec le contenu du cas : rien à ajouter dans la base, et un cas protégé les garde pour lui */
const morpho = t => t ? [t.taille, t.poids].filter(Boolean).join(" · ") : "";
const STATUTS = { avis: "Avis demandé", suivi: "En suivi", clos: "Clos" };

/* repère ce qui ressemble à une donnée identifiante (un prénom seul ne peut pas être détecté) */
const SUSPECTS = [
  [/\b\d{1,2}[\/.]\d{1,2}[\/.](?:19|20)?\d{2}\b/g, "date"],
  [/(?:\+33|\b0)[1-9](?:[ .-]?\d{2}){4}\b/g, "téléphone"],
  [/[\w.+-]+@[\w-]+\.\w{2,}/g, "adresse e-mail"],
  [/\b(?:M\.|Mme|Mlle|Monsieur|Madame)\s+\p{Lu}[\p{L}-]+/gu, "nom"]
];
function identifiants(textes) {
  const t = textes.filter(Boolean).join("\n");
  return SUSPECTS.flatMap(([re, quoi]) => (t.match(re) || []).map(x => `${quoi} « ${x} »`));
}
