"use strict";
/* Archive d'un cas : un seul fichier à ouvrir dans le navigateur (textes, photos et notes vocales compris), imprimable en
   PDF. Les pièces qui y figurent peuvent ensuite être retirées de la plateforme pour gagner de la place ; les textes restent. */
const Archive = {
  STYLE: ".marque{padding:1px 5px;border-radius:5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.mieux{background:#b5f0c0;color:#08361a}.pire{background:#ffc4b0;color:#561203}body{font:15px/1.55 system-ui,sans-serif;max-width:820px;margin:0 auto;padding:20px;color:#111c3d}h1,h2{line-height:1.25}h2{border-bottom:1px solid #c9cde0;padding-bottom:3px;margin-top:28px}dt{font-weight:600;margin-top:8px}dd{margin:0}.meta{color:#555d7c;font-size:.86rem}.com{border-left:3px solid #c9cde0;padding-left:12px;margin:12px 0}img{max-width:100%;max-height:420px;display:block;margin:8px 0;border-radius:8px}audio{display:block;margin:8px 0;max-width:100%}@media print{audio{display:none}img{break-inside:avoid}}",
  dataURL: blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(blob); }),

  /* le fichier, avec la liste des pièces qu'il contient et le nombre de celles qui n'ont pas pu être lues */
  async fichier(c, t) {
    const cle = cleDe(c), dedans = new Set();
    let manquantes = 0, voix = 0;
    const pieces = async liste => {
      let h = "";
      for (const p of liste || []) {
        const b = await Medias.lire(p.id, cle);
        if (!b) { manquantes++; continue; }
        const url = await this.dataURL(b);
        dedans.add(p.id);
        if (p.type === "photo") h += `<img src="${url}" alt="Photo jointe">`;
        else h += `<p class="meta">Note vocale ${++voix} (à écouter à l'écran : le son ne s'imprime pas)</p><audio controls src="${url}"></audio>`;
      }
      return h;
    };
    const champs = (valeurs, marques = {}) => valeurs.length ? `<dl>${valeurs.map(([k, v]) => `<dt>${esc(Modeles.def(k).nom)}</dt><dd>${Champ.afficher(Modeles.def(k), v, marques[k])}</dd>`).join("")}</dl>` : "";
    const partie = (titre, texte) => texte ? `<h2>${titre}</h2><p>${paragraphe(texte)}</p>` : "";
    const cibles = new Map(Object.keys(t.terrain).map(k => [`terrain.${k}`, Modeles.def(k).nom]));
    let seances = "";
    for (const [i, s] of t.seances.entries()) {
      const blocs = blocsSeance(s).map(b => { const l = b.champs.filter(k => s.champs[k]).map(k => { cibles.set(`${s.id}.${k}`, `Séance ${i + 1} : ${Modeles.def(k).nom}`); return [k, s.champs[k]]; }); return l.length ? `<h3>${esc(b.nom)}</h3>${champs(l, s.marques)}` : ""; }).join("");
      seances += `<h2>Séance ${i + 1}${s.delai ? `, ${esc(s.delai)}` : ""}</h2>${i && Bilan.nom(s) ? `<p><strong>Dans l'ensemble : ${Bilan.nom(s).toLowerCase()}</strong> par rapport à la séance précédente.</p>` : ""}${blocs}${await pieces(s.medias)}`;
    }
    let commentaires = "";
    for (const m of t.commentaires.filter(m => !m.signale || m.auteur === Store.moi))
      commentaires += `<div class="com"><p class="meta">${esc(Store.nom(m.auteur))}, le ${new Date(m.date).toLocaleDateString("fr-FR")}${cibles.has(m.cible) ? ` · ${esc(cibles.get(m.cible))}` : ""}</p><p>${paragraphe(m.texte)}</p>${await pieces(m.medias)}</div>`;
    const hypotheses = Object.entries(t.hypotheses).map(([qui, h]) => `<p><strong>${esc(Store.nom(qui))}</strong> : ${paragraphe(h.texte)}</p>`).join("");
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(c.titre)}</title><style>${this.STYLE}</style></head><body>` +
      `<h1>${esc(c.titre)}</h1><p class="meta">${esc(quiEst(c))}${morpho(t) ? ` · ${esc(morpho(t))}` : ""} · déposé par ${esc(Store.nom(c.auteur))} le ${new Date(c.date).toLocaleDateString("fr-FR")} · ${esc(STATUTS[c.statut])} · archivé le ${new Date().toLocaleDateString("fr-FR")}</p>` +
      partie("Motif de consultation", t.motif) + partie("J'ai besoin de votre aide pour :", t.question) + partie("Ce qu'on retient", t.synthese) +
      (Object.keys(t.terrain).length ? `<h2>Terrain</h2>${champs(Object.entries(t.terrain))}` : "") + seances +
      (hypotheses ? `<h2>Propositions de diag</h2>${hypotheses}` : "") + (commentaires ? `<h2>Commentaires</h2>${commentaires}` : "") + `</body></html>`;
    const nom = `cas-${normaliser(c.titre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "clinique"}-${new Date().toISOString().slice(0, 10)}.html`;
    return { html, nom, dedans, manquantes };
  },

  telecharger(nom, html) {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" })), a = document.createElement("a");
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },

  /* retire de la plateforme les pièces qui sont dans le fichier, et le note sur le cas */
  async retirer(c, t, dedans) {
    for (const x of [...t.seances, ...t.commentaires]) if (x.medias) x.medias = x.medias.filter(p => !dedans.has(p.id));
    for (const id of dedans) await Medias.supprimer(id);
    /* la liste des pièces retirées les efface aussi des commentaires des autres, que l'auteur ne réécrit pas */
    t.archive = { date: Date.now(), par: Store.moi, nb: (t.archive ? t.archive.nb : 0) + dedans.size, pieces: [...((t.archive || {}).pieces || []), ...dedans] };
    await sauverCas(c);
  },

  /* vrai si des pièces ont été retirées */
  async lancer(c, t) {
    if (c.protege && !await demander({ titre: "Archiver un cas protégé ?", texte: "Le fichier ne sera pas protégé par le mot de passe : garde-le en lieu sûr.", ok: "Créer le fichier" })) return false;
    const { html, nom, dedans, manquantes } = await this.fichier(c, t);
    this.telecharger(nom, html);
    if (manquantes) toast(manquantes > 1 ? `${manquantes} photos ou notes vocales n'ont pas pu être lues : elles manquent dans le fichier.` : "Une photo ou une note vocale n'a pas pu être lue : elle manque dans le fichier.");
    if (!dedans.size) { if (!manquantes) toast("Fichier enregistré."); return false; }
    const n = dedans.size, s = n > 1 ? "s" : "";
    if (!await demander({ titre: "Retirer les photos et notes vocales ?", texte: `Ouvre d'abord « ${nom} » et vérifie qu'il est complet. Si tu retires ${n > 1 ? `ces ${n} photos ou notes vocales` : "cette photo ou note vocale"} du site, ce fichier en devient la seule copie. Les textes et les commentaires restent.`, ok: "Retirer", non: "Les garder" })) return false;
    await this.retirer(c, t, dedans);
    return true;
  },

  note: t => t.archive ? `<p class="meta">${t.archive.nb} photo${t.archive.nb > 1 ? "s ou notes vocales archivées" : " ou note vocale archivée"} le ${new Date(t.archive.date).toLocaleDateString("fr-FR")}, dans un fichier gardé par ${esc(Store.nom(t.archive.par))}.</p>` : ""
};
