"use strict";
/* Les notifications de cet appareil (supabase/014_notifications.sql et supabase/functions/notifier). Elles disent seulement
   qu'il y a du nouveau : ni nom, ni titre, ni texte. Éteintes au départ ; chacun choisit, appareil par appareil. */
const Notifs = {
  GENRES: { messages: "Un message privé", commentaires: "Un commentaire ou un avis sur un de mes cas" },
  possible: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  /* Supabase a donné l'adresse « smooth-handler » à la fonction « notifier » : elle ne change plus, c'est elle qu'on appelle */
  get adresse() { return `${Base.URL}/functions/v1/smooth-handler`; },
  /* ce que la personne connectée a choisi ici : { messages, commentaires, adresse } */
  get choix() { return (Store.db.notifs || {})[Store.moi] || null; },
  noter(v) { const n = Store.db.notifs = Store.db.notifs || {}; if (v) n[Store.moi] = v; else delete n[Store.moi]; Store.sauver(); },

  /* la base a pu mettre une notification en attente : on demande son envoi, sans attendre ni rien dire si cela échoue */
  reveiller() { fetch(this.adresse, { method: "POST", keepalive: true }).catch(() => {}); },

  async cle() {
    let r;
    try { r = await fetch(this.adresse); } catch (e) { throw new Error("Le serveur des notifications ne répond pas. Vérifie ta connexion, puis réessaie."); }
    const d = r.ok ? await r.json().catch(() => null) : null;
    if (!d || !d.publique) throw new Error("Les notifications ne sont pas encore activées sur le site : préviens la développeuse.");
    return Uint8Array.from(atob(d.publique.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  },
  async abonnement() { const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; },

  /* à appeler juste après un geste : le navigateur pose alors sa question */
  async activer(voulu) {
    if (await Notification.requestPermission() !== "granted") throw new Error("Ton appareil bloque les notifications de ce site. Autorise-les dans les réglages de l'appli ou du navigateur, puis réessaie.");
    await this.abonner(voulu);
  },
  async abonner(voulu) {
    const cle = await this.cle(), service = await navigator.serviceWorker.ready;
    let a = await service.pushManager.getSubscription();
    const sienne = a && a.options.applicationServerKey && new Uint8Array(a.options.applicationServerKey);
    if (sienne && sienne.join() !== cle.join()) { await a.unsubscribe(); a = null; }
    try { a = a || await service.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle }); }
    catch (e) {
      console.error(e);
      throw new Error(navigator.brave ? "Brave bloque les notifications. Dans ses réglages, « Confidentialité et sécurité », active « Utiliser les services Google pour la messagerie push », relance Brave et réessaie ; ou installe l'appli depuis Chrome."
        : "Ce navigateur n'a pas pu s'abonner aux notifications. Réessaie, ou installe l'appli depuis Chrome.");
    }
    const { endpoint, keys } = a.toJSON();
    try { await Base.rpc("push_abonner", { adresse: endpoint, p256dh: keys.p256dh, secret: keys.auth, messages: !!voulu.messages, commentaires: !!voulu.commentaires }); }
    catch (e) { throw e.status === 404 ? new Error("Les notifications ne sont pas encore activées sur le site : préviens la développeuse.") : e; }
    this.noter({ messages: !!voulu.messages, commentaires: !!voulu.commentaires, adresse: endpoint });
  },
  /* la base d'abord : si elle ne répond pas, l'appareil se tait quand même, et la base l'apprendra au prochain envoi */
  async couper() {
    if (!this.possible) return;
    const a = await this.abonnement();
    if (a) { if (Base.connecte) await Base.rpc("push_desabonner", { ou: a.endpoint }).catch(() => {}); await a.unsubscribe(); }
  },
  /* le navigateur change parfois l'adresse d'un appareil : on le redit à la base, sans rien demander */
  async entretenir() {
    const c = this.choix;
    if (!this.possible || !Base.connecte) return;
    const a = await this.abonnement();
    /* resté d'une autre personne dont la connexion a expiré ici : cet appareil se tait */
    if (!c) { if (a) await a.unsubscribe(); return; }
    if (Notification.permission !== "granted") return;
    if (!a || a.endpoint !== c.adresse) await this.abonner(c);
  },

  carte() {
    if (!Base.connecte) return "";
    const c = this.choix || {}, pomme = Appli.pomme && !Appli.installee;
    const corps = pomme ? `<p>Sur iPhone et iPad, installe d'abord l'appli : dans Safari, touche Partager, puis « Sur l'écran d'accueil ». Ouvre-la ensuite et reviens ici.</p>`
      : !this.possible ? `<p>Ce navigateur ne permet pas les notifications.</p>`
      : `<p>Me prévenir sur cet appareil, même quand l'appli est fermée :</p>${Object.entries(this.GENRES).map(([k, nom]) => `<label class="case"><input type="checkbox" name="${k}"${c[k] ? " checked" : ""}> ${nom}</label>`).join("")}` +
        `<p class="erreur" aria-live="polite"></p><p id="notif-essai"${c.adresse ? "" : " hidden"}><button type="button">M'envoyer un essai</button></p>`;
    return `<form class="carte" id="notifs"><h3>Notifications ${bulle("Elles disent seulement qu'il y a du nouveau : jamais de nom, de titre ni de texte. Elles passent par le service de Google, d'Apple ou de Mozilla, selon ton navigateur ; leur contenu est chiffré.")}</h3>${corps}</form>`;
  },
  brancher(page) {
    const f = $("#notifs", page);
    if (!f || !$("input", f)) return;
    const erreur = $(".erreur", f), cases = $$("input", f), essai = $("#notif-essai", f);
    const remettre = () => { const c = this.choix || {}; cases.forEach(x => { x.checked = !!c[x.name]; x.disabled = false; }); essai.hidden = !c.adresse; };
    const dire = e => { erreur.textContent = e instanceof ErreurBase ? Base.message(e) : e.message; };
    f.onsubmit = e => e.preventDefault();
    f.onchange = async () => {
      const voulu = Object.fromEntries(cases.map(x => [x.name, x.checked]));
      cases.forEach(x => { x.disabled = true; }); erreur.textContent = "";
      try {
        if (voulu.messages || voulu.commentaires) { await this.activer(voulu); toast("Notifications réglées."); }
        else { await this.couper(); this.noter(null); toast("Notifications coupées."); }
      } catch (e) { dire(e); }
      remettre();
    };
    $("button", essai).onclick = async e => {
      e.target.disabled = true; erreur.textContent = "";
      try { await Base.rpc("push_essai"); this.reveiller(); toast("Essai envoyé : il arrive dans quelques secondes."); } catch (x) { dire(x); }
      setTimeout(() => { e.target.disabled = false; }, 4000);
    };
  }
};

/* une notification touchée, alors que l'appli était déjà ouverte : sw.js dit où aller */
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => {
  if (!e.data || typeof e.data.aller !== "string" || !/^#\/[\w/-]*$/.test(e.data.aller)) return;
  if (Base.connecte) Base.rafraichir().then(() => { if (location.hash === e.data.aller) router(); else location.hash = e.data.aller; }).catch(() => { location.hash = e.data.aller; });
});
