"use strict";
const $ = (s, z = document) => z.querySelector(s);
const $$ = (s, z = document) => [...z.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const paragraphe = s => esc(s).replace(/\n/g, "<br>");
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const normaliser = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, " ");
const poids = n => n > 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " Mo" : Math.max(1, Math.round(n / 1000)) + " Ko";

function quand(t) {
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 2) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 1440) return `il y a ${Math.round(min / 60)} h`;
  const j = Math.round(min / 1440);
  return j < 31 ? `il y a ${j} jour${j > 1 ? "s" : ""}` : "en " + new Date(t).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function toast(message) {
  const z = $("#toast");
  z.textContent = message; z.classList.add("visible");
  clearTimeout(toast._t); toast._t = setTimeout(() => z.classList.remove("visible"), 3500);
}

/* les actions répétées sont des icônes ; leur nom reste lu et affiché au survol */
const ICONES = {
  commenter: '<path d="M4 5.5h16v10.500H11l-4.500 3.500V16H4z"/>',
  epingler: '<path d="M9 4h6l-.8 6 2.8 3.500H7L9.800 10zM12 13.500V20"/>',
  desepingler: '<path d="M9 4h6l-.8 6 2.8 3.500H7L9.800 10zM12 13.500V20M4 4l16 16"/>',
  modifier: '<path d="M5 19l1-4.500L15.500 5 19 8.500 9.500 18zM13.500 7l3.500 3.500"/>',
  supprimer: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.200 10.500v5.500M13.800 10.500v5.500"/>',
  signaler: '<path d="M6 21V4M6 5h11.500L15 8.500l2.500 3.500H6"/>',
  lien: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700L11.800 6.500M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1.200-1.200"/>',
  comparer: '<rect x="3.500" y="4" width="7" height="16" rx="2"/><rect x="13.500" y="4" width="7" height="16" rx="2"/>',
  archiver: '<path d="M4 4.500h16V9H4zM5.500 9v10.500h13V9M12 11.500v5M9.500 14.500 12 17l2.500-2.500"/>',
  surligner: '<path d="M8.500 14.500 16 5l4 3.500-7.500 9H8.500zM8.500 17.500 6 20H3.500l3.500-4M13 20h7.500"/>',
  retirer: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  profil: '<circle cx="12" cy="8" r="3.800"/><path d="M4.500 20c.800-4 3.800-6 7.500-6s6.700 2 7.500 6"/>',
  ecrire: '<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><path d="m4 7.500 8 6 8-6"/>',
  dupliquer: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.500v-.5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h.5M14.500 12v5M12 14.500h5"/>',
  voir: '<path d="M2.500 12s3.500-6 9.500-6 9.500 6 9.500 6-3.500 6-9.500 6-9.500-6-9.500-6z"/><circle cx="12" cy="12" r="2.800"/>',
  cacher: '<path d="M2.500 12s3.500-6 9.500-6 9.500 6 9.500 6-3.500 6-9.500 6-9.500-6-9.500-6zM4 4l16 16"/>'
};
const ico = n => `<svg class="trace" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`;
const boutonIco = (n, libelle, attrs = "", classe = "", plus = "") => `<button type="button" class="ico ${classe}" aria-label="${esc(libelle)}" title="${esc(libelle)}" ${attrs}>${ico(n)}${plus}</button>`;
const lienIco = (n, libelle, href) => `<a class="ico" href="${href}" aria-label="${esc(libelle)}" title="${esc(libelle)}">${ico(n)}</a>`;

/* l'aide reste repliée derrière un petit « ? » ; le contenu est du HTML déjà échappé */
const bulle = html => html ? `<button type="button" class="q" aria-label="Aide" aria-expanded="false">?</button><span class="bulle" hidden>${html}</span>` : "";
document.addEventListener("click", e => {
  const b = e.target.closest(".q");
  if (!b) return;
  e.preventDefault();
  const z = b.nextElementSibling;
  z.hidden = !z.hidden;
  b.setAttribute("aria-expanded", !z.hidden);
});

/* chaque mot de passe peut s'afficher, le temps de vérifier ce qu'on écrit ; il se recache à l'envoi */
function montrerPasse(champ, voir) {
  const b = champ.nextElementSibling, nom = voir ? "Cacher le mot de passe" : "Afficher le mot de passe";
  champ.type = voir ? "text" : "password";
  b.setAttribute("aria-label", nom); b.setAttribute("aria-pressed", voir); b.title = nom; b.innerHTML = ico(voir ? "cacher" : "voir");
}
new MutationObserver(() => $$("input[type=password]:not([data-passe])").forEach(champ => {
  const boite = document.createElement("span"), b = document.createElement("button");
  boite.className = "passe"; b.type = "button"; b.className = "ico oeil";
  champ.dataset.passe = ""; champ.autocapitalize = "off"; champ.spellcheck = false; champ.setAttribute("autocorrect", "off");
  champ.before(boite); boite.append(champ, b);
  montrerPasse(champ, false);
})).observe(document.body, { childList: true, subtree: true });
document.addEventListener("click", e => {
  const b = e.target.closest(".oeil");
  if (!b) return;
  e.preventDefault();
  const champ = b.previousElementSibling;
  montrerPasse(champ, champ.type === "password");
});
document.addEventListener("submit", e => $$("input[data-passe]", e.target).forEach(c => montrerPasse(c, false)), true);

/* petite fenêtre de question ; rend le texte saisi, true (confirmation simple) ou null (annulé) */
function demander({ titre, texte = "", html = "", champ = null, valeur = "", ok = "Valider", non = "Annuler" }) {
  const d = $("#dlg");
  d.innerHTML = `<form method="dialog"><h2>${esc(titre)}</h2>${texte ? `<p class="aide">${esc(texte)}</p>` : ""}${html}` +
    (champ === "zone" ? `<textarea name="v" rows="4" aria-label="${esc(titre)}">${esc(valeur)}</textarea>` : champ ? `<input name="v" type="${champ}" aria-label="${esc(titre)}">` : "") +
    `<p class="erreur"></p><div class="rang fin"><button value="non" type="button" data-non>${esc(non)}</button><button class="principal${/^(Supprimer|Refuser|Désactiver|Retirer|Réinitialiser|Quitter)/.test(ok) ? " danger" : ""}">${esc(ok)}</button></div></form>`;
  return new Promise(resoudre => {
    const finir = v => { d.close(); resoudre(v); };
    $("[data-non]", d).onclick = () => finir(null);
    d.oncancel = () => resoudre(null);
    $("form", d).onsubmit = e => {
      e.preventDefault();
      if (!champ) return finir(true);
      const v = e.target.v.value.trim();
      if (!v) { $(".erreur", d).textContent = "Ce champ est vide."; return; }
      finir(v);
    };
    d.showModal();
  });
}

async function signalement() {
  const motif = await demander({ titre: "Signaler", texte: "Indique pourquoi. Le contenu sera masqué tout de suite, jusqu'à sa correction.", champ: "text", ok: "Signaler" });
  return motif ? { par: Store.moi, motif, date: Date.now() } : null;
}
