"use strict";
/* Ce qui reste sous les yeux : le panneau épinglé, et les séances côte à côte pour suivre l'évolution. */

/* L'auteur épingle pour tous ceux qui ouvrent le cas ; un lecteur n'épingle que pour lui.
   Clés : « terrain.x » pour une information de terrain (épinglée d'office), « x » pour un champ des séances. */
const Epingles = {
  est(c, t, cle) {
    const perso = c.auteur === Store.moi ? {} : (Store.db.epingles || {})[`${Store.moi}:${c.id}`] || {};
    for (const choix of [perso, t.epingles || {}]) if (cle in choix) return choix[cle];
    return cle.startsWith("terrain.");
  },
  async basculer(c, t, cle) {
    const v = !this.est(c, t, cle);
    if (c.auteur === Store.moi) { (t.epingles = t.epingles || {})[cle] = v; await sauverCas(c); return; }
    const tout = Store.db.epingles = Store.db.epingles || {}, ici = `${Store.moi}:${c.id}`;
    (tout[ici] = tout[ici] || {})[cle] = v;
    Store.sauver();
  },
  bouton(c, t, cle, nom) {
    const oui = this.est(c, t, cle), action = oui ? "désépingler" : "épingler";
    return boutonIco(oui ? "desepingler" : "epingler", `${action[0].toUpperCase() + action.slice(1)} : ${nom}`, `data-epingle="${esc(cle)}"`);
  }
};

/* les séances telles que ce lecteur peut les voir */
const seancesVues = (c, t, ouvert) => t.seances.map((s, i) => {
  const cachee = !!s.signale && c.auteur !== Store.moi;
  return { s, n: i + 1, cachee, blocs: cachee ? [] : blocsSeance(s).filter(b => ouvert || !b.masquable).map(b => ({ ...b, champs: b.champs.filter(k => s.champs[k]) })).filter(b => b.champs.length) };
});

/* réunit les rubriques de toutes les séances : un même champ n'occupe qu'une ligne. Le traitement vient en premier. */
function lignesCommunes(vues) {
  const blocs = [], places = new Set();
  for (const v of vues) {
    let apres = -1;
    for (const b of v.blocs) {
      let i = blocs.findIndex(x => x.id === b.id);
      if (i < 0) { i = apres + 1; blocs.splice(i, 0, { id: b.id, nom: b.nom, champs: [] }); }
      apres = i;
      for (const k of b.champs) if (!places.has(k)) { places.add(k); blocs[i].champs.push(k); }
    }
  }
  const rang = b => b.id === "traitement" ? 0 : b.id === "pharma" ? 1 : b.id.startsWith("autres") ? 3 : 2;
  return blocs.filter(b => b.champs.length).sort((a, b) => rang(a) - rang(b));
}
const valeurDe = (v, k) => v.blocs.some(b => b.champs.includes(k)) ? v.s.champs[k] : "";

/* pour une échelle ou un nombre : l'écart avec la dernière séance qui renseigne le champ */
function ecart(vues, i, k) {
  const d = Modeles.def(k);
  if (d.type !== "echelle" && d.type !== "nombre") return "";
  const avant = vues.slice(0, i).reverse().find(v => valeurDe(v, k));
  if (!avant) return "";
  const x = Math.round((parseFloat(valeurDe(vues[i], k)) - parseFloat(valeurDe(avant, k))) * 100) / 100;
  if (!Number.isFinite(x)) return "";
  return ` <span class="ecart">${x > 0 ? "+" : x < 0 ? "−" : "="}${x ? String(Math.abs(x)).replace(".", ",") : ""}</span>`;
}

/* contenu du panneau : terrain épinglé, puis champs des séances épinglés avec leur valeur à chaque séance */
function htmlPanneau(c, t, ouvert, boutonCommenter) {
  const vues = seancesVues(c, t, ouvert);
  const terrain = Modeles.champsTerrain(t.ajoutsTerrain, t.terrain).filter(k => t.terrain[k] && Epingles.est(c, t, `terrain.${k}`)).map(k => {
    const d = Modeles.def(k);
    return `<div class="epingle-champ"><dt>${esc(d.nom)}</dt><dd>${Champ.afficher(d, t.terrain[k])}</dd><div class="actions">${boutonCommenter(`terrain.${k}`)}${Epingles.bouton(c, t, `terrain.${k}`, d.nom)}</div></div>`;
  });
  const suivis = lignesCommunes(vues).flatMap(b => b.champs).filter(k => Epingles.est(c, t, k)).map(k => {
    const d = Modeles.def(k);
    const valeurs = vues.map((v, i) => valeurDe(v, k) ? `<dd><span class="num">S${v.n}</span> ${Champ.afficher(d, valeurDe(v, k))}${ecart(vues, i, k)}</dd>` : "").join("");
    return `<div class="epingle-champ"><dt>${Mouvements.champ(k)}${esc(d.nom)}</dt>${valeurs}<div class="actions">${Epingles.bouton(c, t, k, d.nom)}</div></div>`;
  });
  const tout = [...terrain, ...suivis].join("");
  return (tout ? `<dl>${tout}</dl>` : `<p class="aide">Rien d'épinglé pour l'instant.</p>`) +
    `<p>${bulle(`${ico("commenter")} commenter · ${ico("epingler")} épingler ici · ${ico("desepingler")} désépingler.<br>${c.auteur === Store.moi ? "Tes choix valent pour tous ceux qui ouvrent ce cas." : "Tes choix ne changent que ton affichage."}`)}</p>`;
}

/* le terrain désépinglé reste lisible dans le cas */
function htmlTerrainDetache(c, t, boutonCommenter) {
  const l = Modeles.champsTerrain(t.ajoutsTerrain, t.terrain).filter(k => t.terrain[k] && !Epingles.est(c, t, `terrain.${k}`));
  return l.length ? `<div class="carte"><h3>Autres informations de terrain</h3><dl>${l.map(k => {
    const d = Modeles.def(k);
    return `<dt>${esc(d.nom)} ${boutonCommenter(`terrain.${k}`)}${Epingles.bouton(c, t, `terrain.${k}`, d.nom)}</dt><dd>${Champ.afficher(d, t.terrain[k])}</dd>`;
  }).join("")}</dl></div>` : "";
}

/* une colonne par séance, une ligne par champ */
function htmlCoteACote(c, t, vues, { boutonCommenter, boutonSeance, ouvert }) {
  const diagnostic = v => {
    const d = valeurDe(v, "diagnostic");
    if (d) return `<span class="diag" title="${esc(d)}">${esc(d)}</span>`;
    return !ouvert && v.s.champs.diagnostic ? `<button type="button" class="discret" data-avis>Diagnostic masqué : donner mon avis</button>` : `<small>Diagnostic non renseigné</small>`;
  };
  const n = vues.length;
  const tete = vues.map(v => `<th scope="col"><span class="rang entre"><span>Séance ${v.n}</span>${v.cachee ? "" : boutonSeance(v.s)}</span>` +
    (v.s.delai && !v.cachee ? `<small>${esc(v.s.delai)}</small>` : "") +
    (v.cachee ? `<small>Signalée, en attente de correction</small>` : diagnostic(v)) +
    (v.s.signale && !v.cachee ? `<span class="alerte">Signalée : ${esc(v.s.signale.motif)}. Modifie-la pour la remettre en ligne.</span>` : "") + `</th>`).join("");
  const corps = lignesCommunes(vues).map(b => {
    const soin = b.id === "traitement" || b.id === "pharma" ? " soin" : "";
    return `<tr class="bloc${soin}"><th colspan="${n + 1}" scope="colgroup"><span>${esc(b.nom)}</span></th></tr>` + b.champs.map(k => {
      const d = Modeles.def(k);
      return `<tr class="${soin.trim()}"><th scope="row">${Mouvements.champ(k)}${esc(d.nom)}${Epingles.bouton(c, t, k, d.nom)}</th>` +
        vues.map((v, i) => valeurDe(v, k) ? `<td>${Champ.afficher(d, valeurDe(v, k))}${ecart(vues, i, k)}${boutonCommenter(`${v.s.id}.${k}`)}</td>` : `<td class="vide">—</td>`).join("") + `</tr>`;
    }).join("");
  }).join("");
  const pieces = vues.some(v => !v.cachee && v.s.medias.length) ? `<tr class="bloc"><th colspan="${n + 1}" scope="colgroup"><span>Photos et notes vocales</span></th></tr><tr><th scope="row"></th>${vues.map(v => `<td>${v.cachee ? "" : htmlPieces(v.s.medias)}</td>`).join("")}</tr>` : "";
  return `<div class="tableau"><table class="compare" style="--seances:${n}"><colgroup><col class="noms">${"<col>".repeat(n)}</colgroup><thead><tr><th scope="col">Champ ${bulle("Le traitement est en tête : sa réponse se lit dans les colonnes qui suivent.")}</th>${tete}</tr></thead><tbody>${corps}${pieces}</tbody></table></div>`;
}
