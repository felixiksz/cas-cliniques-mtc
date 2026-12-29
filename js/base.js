"use strict";
/* La base en ligne (Supabase) : comptes, invitations, demandes d'accès, groupes, messages et cas. L'adresse et la clé « publishable » sont faites pour être publiques : c'est la base qui vérifie les droits
   (supabase/002_comptes_groupes.sql). De simples requêtes, sans bibliothèque. */
class ErreurBase extends Error {
  constructor(code, status) { super(String(code || status || "inconnu")); this.code = code; this.status = status; }
}

const Base = {
  URL: "https://yfscarbdpvbeqadloqbt.supabase.co",
  CLE: "sb_publishable_KL-uEy671IawQlzA5Ko1yQ_neFoso4A",
  SESSION: "cas-cliniques-session",
  OUVERTE: "cas-cliniques-base-ouverte",
  MESSAGES: {
    reseau: "Le serveur ne répond pas. Vérifie ta connexion Internet, puis réessaie.",
    invalid_credentials: "Adresse ou mot de passe incorrect.",
    user_already_exists: "Un compte existe déjà avec cette adresse : connecte-toi.",
    email_exists: "Un compte existe déjà avec cette adresse : connecte-toi.",
    weak_password: "Mot de passe trop faible : choisis-en un plus long.",
    same_password: "C'est déjà ton mot de passe.",
    email_address_invalid: "Cette adresse e-mail est refusée.",
    validation_failed: "Adresse ou mot de passe non valable.",
    email_not_confirmed: "Le compte attend une confirmation par e-mail : préviens la développeuse.",
    signup_disabled: "Les inscriptions sont fermées pour le moment : préviens la développeuse.",
    over_request_rate_limit: "Trop d'essais à la suite : attends quelques minutes.",
    over_email_send_rate_limit: "L'envoi d'e-mails est bloqué : préviens la développeuse.",
    unexpected_failure: "Compte refusé : l'invitation n'est peut-être plus valable, ou le prénom vient d'être pris.",
    session: "Ta connexion a expiré : reconnecte-toi.",
    pas_ton_passe: "Ce n'est pas ton mot de passe actuel.",
    sans_cle: "Active d'abord le chiffrement sur cet appareil : ouvre « Messages » (icône en forme d'enveloppe, en bas à droite).",
    piece: "Une photo ou une note vocale n'a pas pu être lue sur cet appareil.",
    Duplicate: "Ce fichier est déjà en ligne.",
    PT409: "Ce cas a été modifié depuis un autre appareil et vient d'être rechargé : refais ta modification.",
    23505: "Ce nom vient d'être pris.",
    23514: "Refusé : un nom n'est pas accepté, ou un texte est trop long.",
    P0001: "Action refusée : le lien n'est plus valable, tu n'as pas ce droit, ou la page n'est plus à jour."
  },
  ouverte: false,      // vrai dès qu'un premier compte existe : on n'entre plus sans se connecter
  lu: 0,
  _suite: null,

  get session() { try { return JSON.parse(localStorage.getItem(this.SESSION)) || this.enMemoire || null; } catch (e) { return this.enMemoire || null; } },
  get connecte() { return !!this.session; },
  message(e) { return this.MESSAGES[e && e.code] || `Une erreur s'est produite${e && e.status ? ` (code ${e.status})` : ""}. Réessaie.`; },

  async appel(chemin, { methode = "GET", corps, jeton } = {}) {
    const arret = new AbortController(), minuterie = setTimeout(() => arret.abort(), 10000);
    let r, texte;
    try {
      r = await fetch(this.URL + chemin, { method: methode, signal: arret.signal, body: corps ? JSON.stringify(corps) : undefined,
        headers: { apikey: this.CLE, ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), ...(corps ? { "Content-Type": "application/json" } : {}) } });
      texte = await r.text();
    } catch (e) { throw new ErreurBase("reseau"); }
    finally { clearTimeout(minuterie); }
    let d = null;
    try { d = texte ? JSON.parse(texte) : null; } catch (e) {}
    if (!r.ok) throw new ErreurBase(d && (d.error_code || d.code), r.status);
    return d;
  },

  /* une pièce, en octets : envoyée telle quelle, reçue telle quelle */
  async fichier(chemin, { methode = "GET", corps } = {}) {
    const arret = new AbortController(), minuterie = setTimeout(() => arret.abort(), 60000), jeton = await this.jeton();
    let r, d;
    try {
      r = await fetch(this.URL + chemin, { method: methode, signal: arret.signal, body: corps,
        headers: { apikey: this.CLE, Authorization: `Bearer ${jeton}`, ...(corps ? { "Content-Type": "application/octet-stream" } : {}) } });
      d = r.ok && methode === "GET" ? new Uint8Array(await r.arrayBuffer()) : await r.text();
    } catch (e) { throw new ErreurBase("reseau"); }
    finally { clearTimeout(minuterie); }
    if (!r.ok) { let x = null; try { x = JSON.parse(d); } catch (e) {} throw new ErreurBase(x && x.error, r.status); }
    return d;
  },

  /* si la mémoire du navigateur est pleine, la connexion tient quand même le temps de la page */
  garder(d) { this.enMemoire = { uid: d.user.id, acces: d.access_token, suite: d.refresh_token, fin: Date.now() + d.expires_in * 1000 }; try { localStorage.setItem(this.SESSION, JSON.stringify(this.enMemoire)); } catch (e) {} },
  /* le laissez-passer en cours, renouvelé quand il arrive à terme */
  async jeton() {
    const s = this.session;
    if (!s) return null;
    if (s.fin - Date.now() > 60000) return s.acces;
    this._suite = this._suite || this.appel("/auth/v1/token?grant_type=refresh_token", { methode: "POST", corps: { refresh_token: s.suite } })
      .then(d => this.garder(d), e => { if ([400, 401, 403].includes(e.status)) { this.oublier(); throw new ErreurBase("session"); } throw e; })
      .finally(() => { this._suite = null; });
    await this._suite;
    return this.session.acces;
  },
  async rpc(nom, params = {}) {
    const r = await this.appel(`/rest/v1/rpc/${nom}`, { methode: "POST", corps: params, jeton: await this.jeton() });
    /* un message ou un commentaire vient de partir : quelqu'un attend peut-être d'en être prévenu */
    if (nom === "ecrire" || nom === "poser_apport") Notifs.reveiller();
    return r;
  },
  async table(chemin, methode, corps) { return this.appel(`/rest/v1/${chemin}`, { methode, corps, jeton: await this.jeton() }); },

  noterOuverte(oui) { this.ouverte = oui; try { localStorage.setItem(this.OUVERTE, oui ? "oui" : "non"); } catch (e) {} },
  /* avant le premier affichage, sans rien demander au réseau : on part de ce que l'appareil sait déjà. Tant que la base
     n'a pas dit le contraire, on la tient pour ouverte. */
  preparer() {
    this.ouverte = this.connecte || localStorage.getItem(this.OUVERTE) !== "non";
    if (this.connecte) Modeles.composer(Store.db.formulairesEnLigne || []);
  },
  /* ce que l'appareil sait déjà de la personne connectée suffit-il à lui montrer le site ? */
  get connue() { const s = this.session; return !!s && !!Store.db.membres.find(m => m.uid === s.uid && m.id === Store.moi); },
  /* ensuite, la base répond à son rythme */
  async demarrer() {
    try {
      if (this.connecte) await this.rafraichir();
      else if (localStorage.getItem(this.OUVERTE) !== "oui") this.noterOuverte(await this.rpc("etat") === true);
    } catch (e) { if (this.connecte || e.code === "session") toast(this.message(e)); }
  },
  /* de quoi savoir si ce qui est affiché a changé */
  empreinte() { const db = Store.db; return JSON.stringify([db.moi, db.membres, db.groupes, db.demandes, db.invitations, db.formulairesEnLigne, db.oublis, db.courrier, db.courrierActif, db.chiffrement, db.cles, db.cas.length,
    db.casEnLigne, Partage.attente, Object.values(db.distant || {}).map(r => [r.id, r.tampon]), db.champs, db.place, db.essaisRetires]); },
  async rafraichir() {
    this.lu = Date.now();
    /* tant que le texte SQL correspondant n'a pas été exécuté, la base ignore la demande */
    const absent = e => { if (e.status === 404) return []; throw e; };
    const sinon = e => { if (e.status === 404) return null; throw e; };
    const [t, formulaires, courrier, cles, cas, champs, place] = await Promise.all([this.rpc("tableau"), this.table("formulaires?select=*&order=rang", "GET").catch(absent),
      this.rpc("mes_messages").catch(sinon), this.rpc("cles_publiques").catch(sinon), this.rpc("mes_cas", { connus: Partage.connus() }).catch(sinon),
      this.table("champs?select=*&order=cree", "GET").catch(sinon), this.rpc("place").catch(() => null)]);
    const moi = this.session && t.membres.find(m => m.id === this.session.uid);
    const oublis = moi && moi.actif && moi.developpeuse ? await this.rpc("oublis_recus").catch(absent) : [];
    this.appliquer(t, formulaires, oublis, courrier, cles, champs);
    if (!this.session) return;
    /* avant les cas : ceux dont des pièces ont été effacées doivent le savoir en s'ouvrant */
    Place.recevoir(place);
    await Partage.recevoir(cas);
    await Promise.all([Champs.envoyerLocaux(), Place.noterClos(), moi && moi.actif && Essais.recevoir()]).catch(e => console.error(e));
  },
  /* une action, puis la page repart de ce que dit la base */
  async faire(action) { const r = await action(); await this.rafraichir(); return r; },

  /* ce que la base permet de voir prend la forme attendue par le reste du site. Sur l'appareil où tout a commencé, la
     première personne connectée garde son identifiant local : ses cas et ses formulaires restent les siens. */
  appliquer(t, formulaires = [], oublis = [], courrier = null, cles = null, champs = null) {
    const s = this.session;
    if (!s) return;
    const moi = t.membres.find(m => m.id === s.uid);
    if (!moi) { this.oublier(); toast("Ce compte n'existe plus."); return; }
    const db = Store.db, comptes = db.comptes = db.comptes || {}, proprio = Modeles.proprietaire;
    if (!comptes[s.uid]) comptes[s.uid] = !Object.keys(comptes).length && (!proprio || moi.developpeuse) ? db.moi : s.uid;
    const ici = id => id === s.uid ? comptes[s.uid] : proprio && t.membres.some(m => m.id === id && m.developpeuse) ? proprio.id : id;
    const style = (db.membres.find(m => m.id === comptes[s.uid]) || {}).style;
    db.moi = comptes[s.uid];
    db.membres = t.membres.map(m => ({ id: ici(m.id), uid: m.id, nom: m.prenom, presentation: m.presentation,
      ...(m.actif ? {} : { attente: true }), ...(m.developpeuse ? { developpeuse: true } : {}), ...(m.id === s.uid && style ? { style } : {}) }));
    db.groupes = t.groupes.map(g => ({ id: g.id, nom: g.nom, createur: g.createur && ici(g.createur), membres: t.appartenances.filter(a => a.groupe === g.id).map(a => ici(a.membre)) }));
    /* les groupes auxquels des formulaires de cet appareil sont liés, tant qu'ils ne sont pas créés en ligne */
    if (moi.developpeuse) for (const g of Modeles.groupes) if (!db.groupes.some(x => x.id === g.id)) db.groupes.push({ id: g.id, nom: g.nom, createur: db.moi, membres: [db.moi], aCreer: true });
    db.demandes = t.demandes.map(d => ({ id: d.id, membre: ici(d.membre), groupe: d.groupe, date: Date.parse(d.cree) }));
    db.invitations = Object.fromEntries(t.invitations.map(i => [i.jeton, { par: ici(i.par), groupe: i.groupe, date: Date.parse(i.cree), fin: Date.parse(i.expire), coupe: i.coupe }]));
    this.poserFormulaires(formulaires.map(f => ({ id: f.id, origine: f.origine, version: f.version, groupe: f.groupe, prive: !!f.prive, auteur: f.auteur && ici(f.auteur), avecMembres: (f.avec_membres || []).map(ici), avecGroupes: f.avec_groupes || [],
      modifiePar: f.modifie_par && ici(f.modifie_par), date: f.modifie && Date.parse(f.modifie) })));
    Champs.recevoir(champs, ici);
    db.oublis = oublis.map(o => ({ membre: o.membre, prenom: o.prenom, adresse: o.adresse, date: Date.parse(o.cree) }));
    for (const m of Object.keys(db.provisoires || {})) if (!db.oublis.some(o => o.membre === m)) delete db.provisoires[m];
    db.courrierActif = courrier !== null;
    /* les textes restent chiffrés dans la mémoire du navigateur */
    db.courrier = (courrier || []).map(m => ({ id: m.id, de: ici(m.de), a: ici(m.a), texte: m.texte, date: Date.parse(m.cree), lu: m.lu }));
    db.chiffrement = cles !== null;
    db.cles = Object.fromEntries((cles || []).map(c => [ici(c.membre), c.publique]));
    if (moi.actif) Essais.poser();
    Store.sauver();
  },

  /* les formulaires reçus sont gardés sur l'appareil pour les fois sans réseau ; leurs modifications viennent de la base */
  poserFormulaires(liste) {
    const db = Store.db, modifies = db.formulaires = db.formulaires || {};
    for (const [id, v] of Object.entries(modifies)) if (v.enLigne) delete modifies[id];
    for (const f of liste) if (f.version) modifies[f.id] = { ...f.version, enLigne: true, modifiePar: f.modifiePar, date: f.date };
    db.formulairesEnLigne = liste;
    Modeles.composer(liste);
  },

  async entrer(session) { this.garder(session); this.noterOuverte(true); await this.rafraichir(); Style.reprendre(); },
  /* le mot de passe, présent à ce moment-là, ouvre aussi la clé des messages ; un échec ici n'empêche pas d'entrer */
  async connecter(email, password) { await this.entrer(await this.appel("/auth/v1/token?grant_type=password", { methode: "POST", corps: { email, password } })); await this.deverrouiller(password); },
  async creerCompte(email, password, data) {
    const d = await this.appel("/auth/v1/signup", { methode: "POST", corps: { email, password, data } });
    if (!d || !d.access_token) throw new ErreurBase("email_not_confirmed");
    await this.entrer(d);
    await this.deverrouiller(password);
  },
  /* la clé ouverte, on redemande à la base : les cas et les messages deviennent lisibles */
  async deverrouiller(password) {
    try { if (await Coffre.ouvrir(password) === "ouvert") await this.rafraichir(); }
    catch (e) { console.error(e); }
  },
  /* est-ce bien le mot de passe de la personne connectée ? */
  async verifier(password) {
    const { email } = await this.appel("/auth/v1/user", { jeton: await this.jeton() });
    try { await this.appel("/auth/v1/token?grant_type=password", { methode: "POST", corps: { email, password } }); }
    catch (e) { throw e.code === "invalid_credentials" ? new ErreurBase("pas_ton_passe") : e; }
  },
  async changerMotDePasse(password) { await this.appel("/auth/v1/user", { methode: "PUT", corps: { password }, jeton: await this.jeton() }); },
  async deconnecter() {
    /* cet appareil ne doit plus annoncer ce qui concerne la personne qui s'en va */
    await Notifs.couper().catch(e => console.error(e));
    Notifs.noter(null);
    try { await this.appel("/auth/v1/logout?scope=local", { methode: "POST", jeton: await this.jeton() }); } catch (e) {}
    this.oublier();
  },
  oublier() {
    const s = this.session;
    localStorage.removeItem(this.SESSION); this.enMemoire = null;
    Coffre.fermer(s && s.uid);
    Partage.fermer();
    if (Store.db) { Object.assign(Store.db, { demandes: [], invitations: {}, oublis: [], provisoires: {}, courrier: [], place: null, champsEnLigne: false, champs: (Store.db.champs || []).filter(c => !c.enLigne) }); this.poserFormulaires([]); Store.sauver(); }
    Secret.ouverts.clear();
  }
};

/* un formulaire qui parle à la base : bouton en attente, refus affiché sous le formulaire */
function envoi(form, action) {
  form.onsubmit = async e => {
    e.preventDefault();
    const bouton = $("button.principal", form), zone = $(".erreur", form);
    if (bouton.disabled) return;
    bouton.disabled = true; zone.textContent = "";
    try { zone.textContent = await action(e.target) || ""; }
    catch (x) { if (!(x instanceof ErreurBase)) console.error(x); zone.textContent = Base.message(x); }
    finally { bouton.disabled = false; }
  };
}
/* la même chose pour un bouton seul : le refus s'affiche en bas de page */
async function tenter(action) {
  try { await action(); return true; }
  catch (x) { if (!(x instanceof ErreurBase)) console.error(x); toast(Base.message(x)); return false; }
}
