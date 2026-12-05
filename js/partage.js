"use strict";
/* Les cas en ligne (supabase/007_cas.sql). Chaque cas a sa clé, remise chiffrée à chaque personne qui a le droit de le
   voir : la base ne reçoit que des textes et des pièces illisibles. Une seconde clé, rangée dans le cas, ferme le
   contenu, les commentaires et les pièces ; quand le cas a un mot de passe, c'est lui qui la protège. Dans la mémoire du
   navigateur ne reste que la forme chiffrée (db.distant) ; les cas ouverts ne vivent que le temps de la page. */
const remplacer = (x, y) => { for (const k of Object.keys(x)) if (!(k in y)) delete x[k]; return Object.assign(x, y); };

const Partage = {
  etats: new Map(),      // id d'un cas -> { tampon, version, cc, CC, k, K, apports, base }
  champs: new Map(),     // les champs dont un cas reçu apporte la définition
  medias: new Map(),     // id d'une pièce -> { cas, mime }
  manquantes: [],        // les clés que cette personne peut remettre à d'autres
  attente: 0,            // les cas reçus dont la clé n'est pas encore arrivée
  attenteMiennes: 0,     // parmi eux, les miens : après « Repartir à neuf », rien ne dit s'ils se rouvriront
  envois: new Set(),     // les cas en cours d'envoi : ce qui arrive de la base ne les touche pas avant la fin
  get actif() { return !!(Base.connecte && Store.db.casEnLigne); },
  ici(uid) { const m = Store.db.membres.find(x => x.uid === uid); return m ? m.id : uid; },

  importer(b64) { return crypto.subtle.importKey("raw", Secret.octets(b64), "AES-GCM", false, ["encrypt", "decrypt"]); },
  async tirer() { const b = Secret.b64(crypto.getRandomValues(new Uint8Array(32))); return [b, await this.importer(b)]; },
  async boite(cc, pour) { return { de: Coffre.publique, a: pour, ...(await Secret.chiffrer(await Coffre.partagee(pour), cc)) }; },
  K(c) { return this.etats.get(c.id).K; },
  /* les clés d'un cas qui n'est pas encore dans la base */
  async nouveau(c) {
    const [cc, CC] = await this.tirer(), [k, K] = await this.tirer();
    this.etats.set(c.id, { tampon: null, version: 0, cc, CC, k, K, apports: [], base: null });
  },

  /* ---------- recevoir ---------- */
  connus() { return Object.fromEntries(Object.values(Store.db.distant || {}).map(r => [r.id, String(r.tampon)])); },
  async recevoir(r) {
    const db = Store.db, avant = db.distant || {};
    db.casEnLigne = !!r;
    /* un cas inchangé revient sans son contenu : on garde celui qu'on avait */
    db.distant = Object.fromEntries((r ? r.cas : []).map(x => [x.id, x.corps ? x : { ...avant[x.id], cle: x.cle }]).filter(([, x]) => x.corps));
    this.manquantes = r ? r.manquantes : [];
    await this.reprendre();
    await this.distribuer();
  },
  /* ouvre ce que l'appareil a reçu */
  async reprendre() {
    const rangs = Object.values(Store.db.distant || {});
    if (!rangs.length || !await Coffre.pret()) { this.attente = rangs.length; this.attenteMiennes = 0; return this.poser([]); }
    const ouverts = [];
    let attente = 0, miennes = 0;
    for (const r of rangs) {
      const deja = Store.cas(r.id), e = this.etats.get(r.id);
      if (this.envois.has(r.id)) continue;
      if (deja && deja.enligne && e && e.tampon === r.tampon) { ouverts.push(deja); continue; }
      try { ouverts.push(await this.ouvrir(r)); }
      catch (x) { attente++; if (r.auteur === (Base.session || {}).uid) miennes++; }
    }
    this.attente = attente;
    this.attenteMiennes = miennes;
    this.poser(ouverts);
  },
  /* un cas déjà à l'écran garde ses objets : la page qui les tient voit les nouvelles valeurs */
  poser(liste) {
    const db = Store.db, avant = new Map(db.cas.filter(c => c.enligne).map(c => [c.id, c]));
    db.cas = [...db.cas.filter(c => !c.enligne || this.envois.has(c.id)), ...liste.map(n => {
      const a = avant.get(n.id);
      if (!a || a === n) return n;
      if (a.contenu && n.contenu) n.contenu = remplacer(a.contenu, n.contenu);
      return remplacer(a, n);
    })];
    Store.sauver();
  },
  async ouvrir(r) {
    if (!r.cle || r.cle.a !== Coffre.publique) throw new Error("clé attendue");
    const cc = await Secret.dechiffrer(await Coffre.partagee(r.cle.de), r.cle), CC = await this.importer(cc);
    const corps = await Secret.dechiffrer(CC, r.corps), vus = Store.db.vus = Store.db.vus || {};
    const c = { id: r.id, enligne: true, auteur: this.ici(r.auteur), date: Date.parse(r.cree), activite: Date.parse(r.activite), activitePar: this.ici(r.activite_par),
      visibilite: { tous: r.tous, membres: r.membres.map(m => this.ici(m)), groupes: [...r.groupes] },
      titre: corps.titre, sexe: corps.sexe, age: corps.age, statut: corps.statut, protege: corps.protege || null,
      vus: vus[r.id] = vus[r.id] || {}, nb: r.apports.filter(a => a.genre === "commentaire").length };
    for (const [id, d] of Object.entries(corps.champs || {})) this.champs.set(id, { aide: "", options: [], ...d, id });
    const e = { tampon: r.tampon, version: r.version, cc, CC, apports: r.apports, base: null, k: null, K: null };
    this.etats.set(r.id, e);
    if (!c.protege) { e.k = corps.k; e.K = await this.importer(corps.k); c.contenu = await this.assembler(c, corps.contenu); }
    else {
      c.chiffre = corps.chiffre;
      if (r.apports.some(a => a.genre === "signalement" && !a.vise)) c.signale = { motif: "ouvre le cas pour lire le motif" };
      const o = Secret.ouverts.get(c.id);
      if (o) await this.deverrouiller(c, o.cle).catch(() => Secret.ouverts.delete(c.id));
    }
    return c;
  },
  /* avec la clé tirée du mot de passe d'un cas protégé */
  async deverrouiller(c, passe) {
    const e = this.etats.get(c.id);
    e.k = await Secret.dechiffrer(passe, c.protege.boite); e.K = await this.importer(e.k);
    const t = await this.assembler(c, await Secret.dechiffrer(e.K, c.chiffre)), o = Secret.ouverts.get(c.id);
    Secret.ouverts.set(c.id, { cle: passe, contenu: o ? remplacer(o.contenu, t) : t });
  },
  /* le contenu de l'auteur, complété par ce que chacun a ajouté */
  async assembler(c, contenu) {
    const e = this.etats.get(c.id), t = { ...contenu, commentaires: [], hypotheses: {} };
    /* les pièces retirées : archivées par l'auteur, ou effacées de la base faute de place */
    const effacees = Place.effacees(c.id), archivees = new Set([...(t.archive || {}).pieces || [], ...effacees]), signalements = [], signaux = new Map();
    if (effacees.size) t.seances = t.seances.map(s => ({ ...s, medias: s.medias.filter(p => !effacees.has(p.id)) }));
    delete c.signale;
    for (const a of e.apports) {
      let d;
      try { d = await Secret.dechiffrer(e.K, a.corps); } catch (x) { continue; }
      const qui = this.ici(a.auteur);
      if (a.genre === "commentaire") t.commentaires.push({ id: a.id, auteur: qui, date: d.date, cible: d.cible, texte: d.texte, medias: (d.medias || []).filter(p => !archivees.has(p.id)) });
      else if (a.genre === "hypothese") t.hypotheses[qui] = d;
      else signalements.push([a, { par: qui, motif: d.motif, date: d.date }]);
    }
    for (const [a, s] of signalements) {
      const x = a.vise ? [...t.seances, ...t.commentaires].find(y => y.id === a.vise) : c;
      if (!x) continue;
      x.signale = s; signaux.set(a.vise, [...(signaux.get(a.vise) || []), a.id]);
    }
    c.nb = t.commentaires.length;
    for (const p of toutesPieces(t)) this.medias.set(p.id, { cas: c.id, mime: p.mime });
    this.noter(c, t, signaux);
    return t;
  },

  /* ---------- enregistrer ---------- */
  commentaire: m => ({ date: m.date, cible: m.cible, texte: m.texte, medias: m.medias || [] }),
  /* la part du contenu que seul l'auteur écrit */
  contenuNet(t) { const { commentaires, hypotheses, ...reste } = t; return { ...reste, seances: t.seances.map(({ signale, ...s }) => s) }; },
  fiche(c, t) { return JSON.stringify([c.visibilite, c.titre, c.sexe, c.age, c.statut, c.protege, this.contenuNet(t)]); },
  /* ce que la base a en ce moment : un enregistrement n'envoie que ce qui s'en écarte */
  noter(c, t, signaux) {
    const e = this.etats.get(c.id), moi = Store.moi;
    e.base = { fiche: this.fiche(c, t), activite: c.activite, signaux, hypothese: JSON.stringify(t.hypotheses[moi] || null),
      commentaires: new Map(t.commentaires.filter(m => m.auteur === moi).map(m => [m.id, JSON.stringify(this.commentaire(m))])),
      pieces: new Set(toutesPieces(t).map(p => p.id)) };
  },
  /* vrai si la base a tout reçu ; sinon le cas revient à ce qu'elle a, et la page dit pourquoi */
  async enregistrer(c) {
    try { await this.envoyer(c); }
    catch (x) {
      if (!(x instanceof ErreurBase)) console.error(x);
      toast(Base.message(x));
      const e = this.etats.get(c.id);
      if (e) e.tampon = null;
      await Base.rafraichir().catch(() => this.reprendre());
      return false;
    }
    await Base.rafraichir().catch(() => {});
    return true;
  },
  async envoyer(c) {
    this.envois.add(c.id);
    try { await this.expedier(c); }
    finally { this.envois.delete(c.id); }
  },
  async expedier(c) {
    if (!await Coffre.pret()) throw new ErreurBase("sans_cle");
    const e = this.etats.get(c.id), t = contenuDe(c), moi = Store.moi;
    const b = e.base || { fiche: null, activite: 0, signaux: new Map(), hypothese: "null", commentaires: new Map(), pieces: new Set() };
    if (c.auteur === moi) {
      /* qui lira n'a pas forcément le formulaire : la séance emporte son plan et le nom du formulaire */
      for (const s of t.seances) { if (!s.plan) s.plan = Modeles.planDe(s); const m = Modeles.origine(s.modele); if (m) s.modeleNom = Modeles.actuel(m).nom; }
      if (this.fiche(c, t) !== b.fiche) await this.poserCas(c, t, e, c.activite !== b.activite);
    }
    const pieces = toutesPieces(t), gardees = new Set(pieces.map(p => p.id));
    for (const p of pieces) if (!b.pieces.has(p.id)) await this.deposer(c.id, p);
    const cibles = new Map([["", c], ...[...t.seances, ...t.commentaires].map(x => [x.id, x])]);
    const effacer = id => Base.rpc("effacer_apport", { identifiant: id });
    for (const [vise, ids] of b.signaux) { const x = cibles.get(vise); if (x && !x.signale) for (const id of ids) await effacer(id); }
    const miens = t.commentaires.filter(m => m.auteur === moi);
    for (const m of miens) if (b.commentaires.get(m.id) !== JSON.stringify(this.commentaire(m))) await this.apport(c, m.id, "commentaire", "", this.commentaire(m));
    for (const id of b.commentaires.keys()) if (!miens.some(m => m.id === id)) await effacer(id);
    const h = t.hypotheses[moi], idH = `h-${c.id}-${Base.session.uid}`;
    if (JSON.stringify(h || null) !== b.hypothese) await (h ? this.apport(c, idH, "hypothese", "", h) : effacer(idH));
    for (const [vise, x] of cibles) if (x.signale && x.signale.par === moi && !b.signaux.has(vise)) await this.apport(c, uid(), "signalement", vise, { motif: x.signale.motif, date: x.signale.date });
    const parties = [...b.pieces].filter(id => !gardees.has(id));
    if (parties.length) await this.retirer(c.id, parties);
  },
  /* les définitions des champs employés */
  champsDe(t) {
    const ids = new Set([...Object.keys(t.terrain || {}), ...(t.ajoutsTerrain || []).map(a => a.c),
      ...t.seances.flatMap(s => [...Object.keys(s.champs || {}), ...(s.ajouts || []).map(a => a.c), ...(s.plan || []).flatMap(b => b.champs)])]);
    return Object.fromEntries([...ids].map(id => Modeles.def(id)).filter(d => d.nom !== "Champ inconnu" && d.nom !== "Champ signalé")
      .map(d => [d.id, { nom: d.nom, type: d.type, aide: d.aide, options: d.options }]));
  },
  async poserCas(c, t, e, nouveaute) {
    const net = this.contenuNet(t), uidDe = id => (Store.membre(id) || {}).uid;
    const corps = { titre: c.titre, sexe: c.sexe, age: c.age, statut: c.statut, champs: this.champsDe(t),
      ...(c.protege ? { protege: c.protege, chiffre: await Secret.chiffrer(e.K, net) } : { k: e.k, contenu: net }) };
    e.version = await Base.rpc("poser_cas", { identifiant: c.id, tous: c.visibilite.tous, membres: c.visibilite.membres.map(uidDe).filter(Boolean), groupes: c.visibilite.groupes,
      corps: await Secret.chiffrer(e.CC, corps), version: e.version, cle: e.version ? null : await this.boite(e.cc, Coffre.publique), nouveaute });
    if (c.protege) c.chiffre = corps.chiffre;
  },
  async apport(c, identifiant, genre, vise, objet) {
    await Base.rpc("poser_apport", { identifiant, dans: c.id, genre, vise, corps: await Secret.chiffrer(this.K(c), objet) });
  },
  async effacer(c) {
    const ids = toutesPieces(contenuDe(c)).map(p => p.id);
    if (ids.length) await this.retirer(c.id, ids);
    await Base.rpc("effacer_cas", { identifiant: c.id });
    for (const id of ids) await Medias.supprimer(id);
    this.oublierCas(c.id);
  },
  oublierCas(id) {
    delete (Store.db.distant || {})[id]; this.etats.delete(id); Secret.ouverts.delete(id);
    Store.db.cas = Store.db.cas.filter(c => c.id !== id); Store.sauver();
  },

  /* ---------- les pièces : dans la base comme sur l'appareil, chiffrées avec la clé du cas ---------- */
  async deposer(cas, p) {
    const v = await Medias.tx("readonly", s => s.get(p.id));
    if (!v || !v.iv) throw new ErreurBase("piece");
    const iv = new Uint8Array(v.iv), tout = new Uint8Array(iv.length + v.data.byteLength);
    tout.set(iv); tout.set(new Uint8Array(v.data), iv.length);
    try { await Base.fichier(`/storage/v1/object/pieces/${cas}/${p.id}`, { methode: "POST", corps: tout }); }
    catch (x) { if (x.code !== "Duplicate") throw x; }
    this.medias.set(p.id, { cas, mime: p.mime });
  },
  async chercher(id) {
    const m = this.medias.get(id), tout = await Base.fichier(`/storage/v1/object/authenticated/pieces/${m.cas}/${id}`);
    const v = { iv: tout.slice(0, 12), data: tout.slice(12).buffer, type: m.mime };
    await Medias.tx("readwrite", s => s.put(v, id));
    return v;
  },
  async retirer(cas, ids) { await Base.appel("/storage/v1/object/pieces", { methode: "DELETE", corps: { prefixes: ids.map(id => `${cas}/${id}`) }, jeton: await Base.jeton() }); },

  /* qui détient la clé d'un cas la remet à qui y a droit et ne l'a pas encore */
  async distribuer() {
    if (!this.manquantes.length || !await Coffre.pret()) return;
    const liste = [];
    for (const m of this.manquantes) { const e = this.etats.get(m.cas); if (e) liste.push({ cas: m.cas, membre: m.membre, boite: await this.boite(e.cc, m.publique) }); }
    this.manquantes = [];
    if (liste.length) await Base.rpc("donner_cles", { liste }).catch(x => console.error(x));
  },

  /* ---------- un cas resté sur l'appareil, mis en ligne à la demande de son auteur ---------- */
  async publier(c) {
    const moi = Store.moi, t = contenuDe(c), passe = c.protege ? Secret.ouverts.get(c.id).cle : null;
    if (c.visibilite.groupes.some(g => (Store.db.groupes.find(x => x.id === g) || {}).aCreer)) { toast("Crée d'abord ce groupe en ligne, sur la page Groupes."); return null; }
    const membres = c.visibilite.membres.filter(id => (Store.membre(id) || {}).uid), groupes = c.visibilite.groupes.filter(g => Store.db.groupes.some(x => x.id === g));
    if (!c.visibilite.tous && !membres.length && !groupes.length) { toast("Choisis d'abord qui peut voir ce cas, avec « Modifier le cas »."); return null; }
    const qui = c.visibilite.tous ? "tous les membres" : "les personnes et groupes choisis";
    if (!await demander({ titre: "Mettre ce cas en ligne ?", texte: `Il sera chiffré, puis visible par ${qui}. La copie en ligne remplacera celle de cet appareil.`, ok: "Mettre en ligne" })) return null;
    const id = uid(), copie = JSON.parse(JSON.stringify(t)), neuf = { ...c, id, enligne: true, visibilite: { tous: c.visibilite.tous, membres, groupes }, vus: {}, protege: null };
    delete neuf.contenu; delete neuf.chiffre; delete neuf.signale;
    copie.commentaires = copie.commentaires.filter(m => m.auteur === moi);
    copie.hypotheses = copie.hypotheses[moi] ? { [moi]: copie.hypotheses[moi] } : {};
    const neuves = [], vieilles = [];
    try {
      await this.nouveau(neuf);
      const e = this.etats.get(id);
      /* les pièces sont réécrites sous un autre nom : tant que tout n'est pas arrivé, le cas de l'appareil reste entier */
      for (const x of [...copie.seances, ...copie.commentaires]) {
        delete x.signale;
        const l = [];
        for (const p of x.medias || []) {
          const blob = await Medias.lire(p.id, passe);
          if (!blob) continue;
          const q = { ...p, id: uid(), mime: blob.type };
          await Medias.ecrire(q.id, blob, e.K); neuves.push(q.id); vieilles.push(p.id); l.push(q);
        }
        x.medias = l;
      }
      copie.commentaires.forEach(m => { m.id = uid(); });
      if (passe) { neuf.protege = { sel: c.protege.sel, boite: await Secret.chiffrer(passe, e.k) }; Secret.ouverts.set(id, { cle: passe, contenu: copie }); }
      else neuf.contenu = copie;
      neuf.nb = copie.commentaires.length; activite(neuf);
      Store.db.cas.push(neuf);
      await this.envoyer(neuf);
    } catch (x) {
      if (!(x instanceof ErreurBase)) console.error(x);
      toast(Base.message(x) + " Le cas reste sur cet appareil.");
      if (neuves.length) await this.retirer(id, neuves).catch(() => {});
      await Base.rpc("effacer_cas", { identifiant: id }).catch(() => {});
      for (const m of neuves) await Medias.supprimer(m);
      this.oublierCas(id);
      return null;
    }
    for (const m of vieilles) await Medias.supprimer(m);
    Secret.ouverts.delete(c.id);
    Store.db.cas = Store.db.cas.filter(x => x !== c); Store.sauver();
    await Base.rafraichir().catch(() => {});
    return id;
  },

  fermer() {
    this.etats.clear(); this.champs.clear(); this.medias.clear(); this.manquantes = []; this.attente = 0; this.attenteMiennes = 0;
    if (Store.db) { Store.db.distant = {}; Store.db.casEnLigne = false; Store.db.cas = Store.db.cas.filter(c => !c.enligne); }
  }
};
