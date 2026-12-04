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
  return j < 31 ? `il y a ${j} jour${j > 1 ? "s" : ""}` : new Date(t).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function toast(message) {
  const z = $("#toast");
  z.textContent = message; z.classList.add("visible");
  clearTimeout(toast._t); toast._t = setTimeout(() => z.classList.remove("visible"), 3500);
}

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

/* petite fenêtre de question ; rend le texte saisi, true (confirmation simple) ou null (annulé) */
function demander({ titre, texte = "", champ = null, valeur = "", ok = "Valider" }) {
  const d = $("#dlg");
  d.innerHTML = `<form method="dialog"><h2>${esc(titre)}</h2>${texte ? `<p class="aide">${esc(texte)}</p>` : ""}` +
    (champ === "zone" ? `<textarea name="v" rows="4" aria-label="${esc(titre)}">${esc(valeur)}</textarea>` : champ ? `<input name="v" type="${champ}" aria-label="${esc(titre)}">` : "") +
    `<p class="erreur"></p><div class="rang fin"><button value="non" type="button" data-non>Annuler</button><button class="principal${/^(Supprimer|Refuser|Désactiver|Retirer|Réinitialiser)/.test(ok) ? " danger" : ""}">${esc(ok)}</button></div></form>`;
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
