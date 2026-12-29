"use strict";
/* Le site comme une appli : l'installer sur l'écran d'accueil, l'ouvrir sans réseau (sw.js), y partager des PDF. */
const Appli = {
  offre: null,
  get installee() { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; },
  get pomme() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); },
  html() { return this.installee ? "" : `<p class="tuto-lien"><button type="button" class="ajout" id="installer">Installer l'appli</button></p>`; },
  brancher(page) { const b = $("#installer", page); if (b) b.onclick = () => this.installer(); },
  async installer() {
    if (this.offre) { const o = this.offre; this.offre = null; await o.prompt(); return; }
    await demander({ titre: "Installer l'appli", texte: this.pomme ? "Dans Safari, touche le bouton Partager, puis « Sur l'écran d'accueil »."
      : /Android/i.test(navigator.userAgent) ? "Ouvre le menu ⋮ de Chrome, puis « Ajouter à l'écran d'accueil » et « Installer »." : "Dans Chrome ou Edge, clique sur l'icône d'installation à droite de la barre d'adresse.", ok: "Compris", non: "Fermer" });
  },
  preparer() {
    /* un PDF vient d'être partagé avec l'appli : sw.js l'a mis de côté, la page d'import le prend */
    if (new URLSearchParams(location.search).has("partage")) history.replaceState(null, "", location.pathname + "#/importer");
    Recus.epurer().catch(e => console.error(e));
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(e => console.error(e));
  }
};
/* une nouveauté annoncée en haut des cas, jusqu'à ce que la personne la ferme ; retenu par personne, sur cet appareil */
const Annonce = {
  ID: "appli-notifications",
  vue() { return ((Store.db.annonces || {})[Store.moi] || []).includes(this.ID); },
  fermer() { const a = Store.db.annonces = Store.db.annonces || {}; (a[Store.moi] = a[Store.moi] || []).push(this.ID); Store.sauver(); },
  html() {
    if (!Base.connecte || this.vue()) return "";
    return `<div class="carte tuto-invite" id="annonce"><p><strong>Nouveau : l'appli et les notifications</strong></p>` +
      `<p>Le site s'installe comme une appli sur l'écran d'accueil (téléphone, tablette ou ordinateur) et s'ouvre même sans réseau. Sur iPhone et iPad : dans Safari, touche Partager, puis « Sur l'écran d'accueil ».</p>` +
      `<p>Tu peux aussi recevoir une notification pour un message privé ou un commentaire sur un de tes cas : c'est à régler dans « Mon profil » (sur iPhone et iPad, une fois l'appli installée, avec iOS 16.4 ou plus récent).</p>` +
      `<div class="rang">${Appli.installee ? "" : `<button type="button" class="principal" id="annonce-installer">Installer l'appli</button>`}<button type="button" id="annonce-profil">Régler les notifications</button><button type="button" class="discret" id="annonce-fermer">Fermer</button></div></div>`;
  },
  brancher(refaire) {
    const i = $("#annonce-installer"), p = $("#annonce-profil"), f = $("#annonce-fermer");
    if (i) i.onclick = () => Appli.installer();
    if (p) p.onclick = () => { this.fermer(); location.hash = "#/profil"; };
    if (f) f.onclick = () => { this.fermer(); refaire(); };
  }
};
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); Appli.offre = e; });
window.addEventListener("appinstalled", () => { $$("#installer").forEach(b => b.parentNode.remove()); toast("Appli installée."); });
Appli.preparer();
