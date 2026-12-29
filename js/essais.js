"use strict";
/* Deux cas d'essai inventés autour d'un même syndrome (dysharmonie entre le Foie et la Rate), un par formulaire. Ils ne
   sont posés que là où ces deux formulaires existent (membres connectés, ou ordinateur qui a donnees/). Chaque nouveau
   membre les a ; qui les supprime les retire pour soi seulement, et peut les faire revenir. */
const Essais = {
  FORMULAIRES: ["m1", "cinq"],

  /* les cas d'essai que cette personne a retirés */
  retires() { return (Store.db.essaisRetires || {})[Store.moi] || []; },
  retire(c) { return estEssai(c) && this.retires().includes(c.id); },
  noter(liste) { const db = Store.db; (db.essaisRetires = db.essaisRetires || {})[Store.moi] = liste; Store.sauver(); },
  retirer(id) { this.noter([...new Set([...this.retires(), id])]); return this.envoyer(); },
  revenir() {
    const db = Store.db;
    for (const c of this.cas(Store.moi)) if (!db.cas.some(x => x.id === c.id)) db.cas.push(c);
    this.noter([]);
    return this.envoyer();
  },
  /* ce choix suit le compte d'un appareil à l'autre, rangé avec les données du compte ; sans réseau, il part plus tard */
  async envoyer() {
    if (!Base.connecte) return;
    const db = Store.db, moi = Store.moi, attente = db.essaisAEnvoyer = db.essaisAEnvoyer || {};
    attente[moi] = true; Store.sauver();
    try {
      await Base.appel("/auth/v1/user", { methode: "PUT", corps: { data: { essais_retires: this.retires() } }, jeton: await Base.jeton() });
      delete attente[moi]; Store.sauver();
    } catch (e) { console.error(e); }
  },
  /* lu une fois par ouverture du site, après la connexion */
  async recevoir() {
    const s = Base.session;
    if (!s || this.lu === s.uid) return;
    if ((Store.db.essaisAEnvoyer || {})[Store.moi]) await this.envoyer();
    else {
      const u = await Base.appel("/auth/v1/user", { jeton: await Base.jeton() });
      const l = u && u.user_metadata && u.user_metadata.essais_retires;
      if (Array.isArray(l)) this.noter(l.filter(x => typeof x === "string"));
    }
    this.lu = s.uid;
  },

  poser() {
    const db = Store.db;
    if (!db.essais && this.FORMULAIRES.every(id => Modeles.origine(id))) {
      this.retirerAncien();
      db.cas.push(...this.cas(Store.moi));
      db.essais = true;
      Store.sauver();
    }
    this.sansReprise();
    this.reformuler();
    this.mesurer();
  },

  /* les questions des cas d'essai déjà posés prennent la tournure qui suit « J'ai besoin de votre aide pour » */
  QUESTIONS: {
    "essai-suivi-simple": ["Les douleurs d'avant les règles et les troubles du ventre relèvent-ils pour vous d'un même déséquilibre ?",
      "Savoir si les douleurs d'avant les règles et les troubles du ventre relèvent d'un même déséquilibre."],
    "essai-cinq-mouvements": ["Qu'est-ce qui s'est installé en premier selon vous : la fragilité du transit ou la réaction à la tension ?",
      "Comprendre ce qui s'est installé en premier : la fragilité du transit ou la réaction à la tension."]
  },
  reformuler() {
    for (const [id, [avant, apres]] of Object.entries(this.QUESTIONS)) {
      const c = Store.cas(id);
      if (c && c.contenu && c.contenu.question === avant) { c.contenu.question = apres; Store.sauver(); }
    }
  },

  /* taille et poids inventés, ajoutés aussi aux cas d'essai déjà posés */
  MORPHO: { "essai-suivi-simple": { taille: "1,60-1,69 m", poids: "45-54 kg" }, "essai-cinq-mouvements": { taille: "1,70-1,79 m", poids: "55-64 kg" } },
  mesurer() {
    for (const [id, m] of Object.entries(this.MORPHO)) {
      const c = Store.cas(id);
      if (c && c.contenu && c.contenu.taille === undefined && c.contenu.poids === undefined) { Object.assign(c.contenu, m); Store.sauver(); }
    }
  },

  /* la reprise de rendez-vous, jugée inutile, ne figure pas dans le cas d'essai, même déjà posé */
  sansReprise() {
    const c = Store.cas("essai-cinq-mouvements"), s = c && c.contenu && c.contenu.seances[0];
    if (!s || !s.plan || !s.plan.some(b => b.champs.includes("reprise_rdv"))) return;
    s.plan = s.plan.map(b => ({ ...b, champs: b.champs.filter(k => k !== "reprise_rdv") })).filter(b => b.champs.length);
    delete s.champs.reprise_rdv;
    Store.sauver();
  },

  /* l'ancien exemple (insomnie) disparaît s'il n'a pas servi ; autrement il reste, à supprimer à la main */
  retirerAncien() {
    const i = Store.db.cas.findIndex(c => c.id === "exemple"), c = Store.db.cas[i], t = c && c.contenu;
    if (t && c.activite - c.date === 3600e3 && !Object.keys(t.hypotheses).length && t.seances.length === 2 && t.commentaires.length === 1) Store.db.cas.splice(i, 1);
  },

  cas(moi) {
    const h = 3600e3, m = Date.now();
    const seance = (id, delai, modele, champs) => ({ id, delai, modele, plan: Modeles.copie(Modeles.actuel(Modeles.origine(modele)).blocs), champs, ajouts: [], medias: [] });
    const cas = (id, age, fiche, contenu) => ({ id, essai: true, auteur: moi, date: m - age - h, ...fiche, visibilite: { tous: true, membres: [], groupes: [] }, protege: null,
      nb: contenu.commentaires.length, activite: m - age, activitePar: moi, vus: { [moi]: m }, contenu: { synthese: "", hypotheses: {}, masque: true, ...this.MORPHO[id], ...contenu } });

    return [
      cas("essai-suivi-simple", h, { titre: "Ventre ballonné et transit irrégulier en cas de stress (essai)", sexe: "Femme", age: "30-34 ans", statut: "suivi" }, {
        motif: "Ballonnements et alternance de constipation et de selles molles depuis un an, plus marqués les semaines chargées.",
        question: this.QUESTIONS["essai-suivi-simple"][1],
        terrain: { mode_de_vie: "Travail sur écran avec des échéances serrées, repas pris vite, marche une fois par semaine.", consommation: "Pas de tabac. Un ou deux verres le week-end. Quatre cafés par jour.",
          traitements: "Aucun.", antecedents: "Rien de notable ; examens digestifs sans anomalie.", alimentation: "Beaucoup de crudités et de laitages, petit-déjeuner souvent sauté.", grossesses: "Aucune." },
        seances: [
          seance("s1", "", "m1", {
            histoire: "Début lors d'une prise de poste. Gêne d'abord occasionnelle, presque quotidienne depuis six mois.",
            symptomes: "Soupirs fréquents, sensation de nœud sous le sternum, fatigue après les repas.", intensite: "7",
            constitution: "Mince, épaules tendues.", pouls: "En corde, plus faible au guān droit.", langue: "Pâle, empreintes de dents, bords légèrement rouges, enduit blanc et mince.",
            abdomen: "Tendu sous les côtes, mou et sensible autour de l'ombilic.",
            digestion: "Peu d'appétit, vite rassasiée, ballonnements après les repas, borborygmes.", soif: "Peu de soif ; bouche un peu amère les jours de contrariété.",
            selles: "Deux jours sans selles, puis selles molles. La douleur cède après la selle.", urines: "Claires, sans particularité.",
            emotions: "Irritation contenue, rumine après les réunions, humeur changeante.", sommeil: "Endormissement difficile les soirs de tension, correct sinon.",
            menstruations: "Cycle de 26 à 35 jours, seins tendus et douleur du bas-ventre avant les règles, quelques petits caillots.",
            vertiges: "Vertiges brefs en se levant vite.", muscles: "Membres lourds en début d'après-midi, bleus faciles.",
            bois: "Qì entravé : soupirs, nœud sous le sternum, règles précédées de douleur.", terre: "Rate affaiblie : fatigue après les repas, selles molles, empreintes de dents.",
            diagnostic: "Dysharmonie entre le Foie et la Rate : stagnation du qì du Foie sur un vide de qì de la Rate.",
            principe: "Faire circuler le qì du Foie, tonifier la Rate, harmoniser les deux.", canaux: "Zú juéyīn et zú tàiyīn, avec le zú yángmíng pour soutenir la Terre.",
            points: "F3, F13, E36, Rt6, VB34, EC6.", prescription: "Base envisagée : Xiāo Yáo Sǎn.", dietetique: "Repas chauds à heures régulières ; moins de crudités, de laitages et de café.",
            conseils: "Vingt minutes de marche par jour, étirement des flancs, quelques respirations lentes avant de manger.",
            prochaine: "Revoir le transit, la douleur d'avant les règles et le sommeil." }),
          seance("s2", "deux semaines après", "m1", {
            histoire: "Ballonnements moins fréquents ; une semaine difficile a ramené la constipation.", intensite: "4",
            pouls: "Toujours en corde, moins tendu.", langue: "Inchangée.", digestion: "Appétit un peu meilleur, ballonnements deux ou trois fois dans la semaine.",
            selles: "Plus régulières, molles une fois sur trois.", emotions: "Soupire moins, se dit moins à fleur de peau.", sommeil: "Endormissement plus facile.",
            menstruations: "Règles arrivées à 29 jours, douleur moindre, sans caillots.",
            diagnostic: "Même tableau ; le qì du Foie circule mieux, la Rate reste à soutenir.", principe: "Poursuivre, en insistant sur la tonification de la Rate.",
            points: "F3, E36, Rt3, Rt6, VB34." })],
        commentaires: [{ id: "m1", auteur: moi, date: m - h, cible: "s1.langue", texte: "La rougeur des bords est discrète, visible surtout à la lumière du jour.", medias: [] }] }),

      cas("essai-cinq-mouvements", 2 * h, { titre: "Douleurs au ventre et diarrhée avant les examens (essai)", sexe: "Homme", age: "18-24 ans", statut: "avis" }, {
        motif: "Douleurs abdominales suivies de diarrhée avant les oraux et à chaque contrariété, depuis six mois.",
        question: this.QUESTIONS["essai-cinq-mouvements"][1],
        terrain: { mode_de_vie: "Études, travail tard le soir, course à pied abandonnée depuis les révisions.", consommation: "Boissons énergisantes pendant les révisions. Pas de tabac.",
          traitements: "Un antispasmodique à la demande.", antecedents: "Gastro-entérite il y a deux ans, transit fragile depuis.", alimentation: "Déjeuner souvent sauté, repas froids pris tard." },
        seances: [
          seance("s1", "", "cinq", {
            intensite: "6", signes_generaux: "Fatigue, somnolence après les repas, léger amaigrissement.",
            bois: "Irritable, soupire beaucoup, tension dans les flancs, mâchoires serrées.", feu: "Sommeil agité la veille des examens, rares palpitations.",
            terre: "Peu d'appétit, borborygmes, douleur autour de l'ombilic puis selles molles avec des aliments mal digérés ; soulagé après la selle.",
            metal: "Voix basse, s'enrhume un peu plus qu'avant.", eau: "Rien de marquant ; pas de douleur lombaire.", canal: "Tension à la face latérale des jambes, sur le trajet du zú shàoyáng.",
            pouls: "En corde à gauche, mou et faible au guān droit.", teint: "Pâle, un peu verdâtre autour de la bouche.", langue: "Pâle, légèrement gonflée, empreintes de dents, enduit blanc et mince.",
            diagnostic: "Dysharmonie entre le Foie et la Rate : le Bois envahit une Terre déjà affaiblie.",
            principe: "Apaiser le Foie, fortifier la Rate, arrêter la diarrhée.", canaux: "Zú juéyīn, zú tàiyīn et zú yángmíng.", points: "F3, F13, E25, E36, Rt3, VB34.",
            prescription: "Base envisagée : Tòng Xiè Yào Fāng.", dietetique: "Reprendre un déjeuner chaud et cuit ; arrêter les boissons énergisantes, limiter le cru et le glacé.",
            conseils: "Pauses de marche entre deux séances de révision, respiration abdominale avant les oraux." })],
        commentaires: [] })];
  }
};
