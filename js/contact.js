"use strict";
/* L'enveloppe : écrire à la développeuse sans publier d'adresse. Elle lit les messages au même endroit.
   Dans la maquette, ils restent dans ce navigateur. */
const Contact = {
  SUJETS: ["Un problème", "Une idée", "Une question"],
  messages() { return Store.db.messages = Store.db.messages || []; },
  developpeuse() { const m = Store.membre(Store.moi); return Base.connecte ? !!(m && m.developpeuse) : Store.moi === (Modeles.proprietaire || {}).id; },
  nonLus() { return this.developpeuse() ? this.messages().filter(m => !m.lu).length : 0; },
  compter() {
    const n = this.nonLus(), z = $(".icones .non-lus");
    z.textContent = n; z.hidden = !n;
    z.parentElement.setAttribute("aria-label", this.developpeuse() ? `Messages reçus${n ? `, ${n} non lu${n > 1 ? "s" : ""}` : ""}` : "Contacter la développeuse");
  }
};

function pageContact(page) {
  const refaire = () => { Contact.compter(); pageContact(page); };
  if (Contact.developpeuse()) {
    const l = [...Contact.messages()].reverse();
    page.innerHTML = `<h2>Messages reçus ${bulle("Ce que les membres t'écrivent par l'enveloppe.")}</h2>` +
      (l.map(m => `<div class="carte${m.lu ? "" : " question"}"><p class="meta"><strong>${esc(Store.nom(m.auteur))}</strong> · ${esc(m.sujet)} · ${quand(m.date)}</p><p>${paragraphe(m.texte)}</p>` +
        `<div class="rang"><button type="button" data-a="lu" data-m="${m.id}">${m.lu ? "Marquer non lu" : "Marquer lu"}</button>${boutonIco("supprimer", "Supprimer le message", `data-a="effacer" data-m="${m.id}"`, "danger")}</div></div>`).join("") || `<p class="aide">Aucun message.</p>`);
    $$("[data-m]", page).forEach(b => b.onclick = async () => {
      const m = Contact.messages().find(x => x.id === b.dataset.m);
      if (b.dataset.a === "lu") m.lu = !m.lu;
      else { if (!await demander({ titre: "Supprimer ce message ?", ok: "Supprimer" })) return; Contact.messages().splice(Contact.messages().indexOf(m), 1); }
      Store.sauver(); refaire();
    });
    return;
  }
  /* les messages restent sur l'appareil : avec des comptes en ligne, ils n'arriveraient pas encore à destination */
  if (Base.connecte || !Modeles.proprietaire) { page.innerHTML = `<h2>Contacter la développeuse</h2><p class="aide">L'envoi de messages n'est pas encore actif dans cette version.</p>`; return; }
  page.innerHTML = `<h2>Contacter la développeuse ${bulle("Un problème, une idée, une question sur la plateforme. N'écris rien sur les personnes soignées.")}</h2>` +
    `<form class="carte" id="message"><label>Sujet<select name="sujet">${Contact.SUJETS.map(s => `<option>${s}</option>`).join("")}</select></label><label>Message<textarea name="t" rows="6"></textarea></label><p class="erreur"></p><button class="principal">Envoyer</button></form>`;
  $("#message").onsubmit = e => {
    e.preventDefault();
    const texte = e.target.t.value.trim();
    if (!texte) { $("#message .erreur").textContent = "Écris ton message d'abord."; return; }
    Contact.messages().push({ id: uid(), auteur: Store.moi, date: Date.now(), sujet: e.target.sujet.value, texte, lu: false });
    Store.sauver(); toast("Message envoyé."); refaire();
  };
}
