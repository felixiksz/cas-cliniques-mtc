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
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); Appli.offre = e; });
window.addEventListener("appinstalled", () => { $$("#installer").forEach(b => b.parentNode.remove()); toast("Appli installée."); });
Appli.preparer();
