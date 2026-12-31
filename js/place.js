"use strict";
/* La place des photos et notes vocales dans la base (supabase/008_champs_place.sql). Les textes restent toujours. */
const Place = {
  SEUIL: 0.7,
  REGLE: "Le stockage des photos et notes vocales est limité. Quand il est occupé à 70 %, les auteurs des cas clos ou sans activité depuis 12 mois sont prévenus sur le site et ont 60 jours pour archiver ces cas. Passé ce délai, les photos et notes vocales de ces cas peuvent être effacées, les plus anciennes d'abord, et seulement jusqu'à ce que le stockage occupé repasse sous 70 %. Les textes restent.",
  get etat() { return Base.connecte ? Store.db.place || null : null; },
  get part() { const p = this.etat; return p ? p.octets / p.quota : 0; },
  pourcent(x) { const n = x * 100; return `${n && n < 10 ? n.toFixed(1).replace(".", ",") : Math.round(n)} %`; },
  date: t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er "),

  recevoir(p) {
    const effacees = {};
    for (const e of p ? p.effacees : []) (effacees[e.cas] = effacees[e.cas] || []).push([e.piece, Date.parse(e.le)]);
    Store.db.place = p ? { octets: p.octets, quota: p.quota, echues: p.echues, effacees,
      miens: Object.fromEntries(p.miens.map(m => [m.cas, { clos: m.clos, fin: m.fin && Date.parse(m.fin) }])) } : null;
  },
  /* la base ne lit pas le statut, chiffré : l'appareil de l'auteur lui dit si le cas est clos */
  async noterClos() {
    const p = this.etat;
    if (!p) return;
    for (const c of Store.db.cas) {
      const m = c.enligne && p.miens[c.id], clos = c.statut === "clos";
      if (!m || m.clos === clos) continue;
      await Base.rpc("noter_clos", { identifiant: c.id, oui: clos });
      m.clos = clos;
    }
    Store.sauver();
  },
  effacees(cas) { return new Set((((this.etat || {}).effacees || {})[cas] || []).map(x => x[0])); },
  /* mes cas sous préavis, le plus pressé d'abord */
  preavis() {
    const p = this.etat;
    return p ? Store.db.cas.filter(c => c.enligne && p.miens[c.id] && p.miens[c.id].fin).map(c => ({ c, fin: p.miens[c.id].fin })).sort((a, b) => a.fin - b.fin) : [];
  },

  /* en tête de la liste des cas : seulement quand il y a quelque chose à faire ou à savoir */
  htmlAlerte() {
    const p = this.etat;
    if (!p || this.part < this.SEUIL) return "";
    const miens = this.preavis(), echues = p.echues.length;
    return `<div class="carte alerte-place"><p><strong>Stockage des photos et notes vocales : ${this.pourcent(this.part)}</strong> ${bulle(this.REGLE)}</p>` +
      (miens.length ? `<p>À archiver (ouvre le cas, puis touche ${ico("archiver")}) :</p><ul>${miens.map(x => `<li><a href="#/cas/${x.c.id}">${esc(x.c.titre)}</a> ${Date.now() < x.fin ? `avant le ${this.date(x.fin)}` : "délai passé"}</li>`).join("")}</ul>` : "") +
      (echues ? `<p><a href="#/profil">${echues} photo${echues > 1 ? "s ou notes vocales ont" : " ou note vocale a"} dépassé le délai</a></p>` : "") + `</div>`;
  },
  /* sur un cas : son préavis, et ce qui en a été effacé */
  htmlCas(c) {
    const p = this.etat;
    if (!p || !c.enligne) return "";
    const m = p.miens[c.id], parties = p.effacees[c.id] || [], n = parties.length;
    return (m && m.fin ? `<p class="alerte">Le stockage manque : archive ce cas ${Date.now() < m.fin ? `avant le ${this.date(m.fin)}` : "sans tarder"}, sinon ses photos et notes vocales pourront être effacées. ${bulle(this.REGLE)}</p>` : "") +
      (n ? `<p class="meta">${n} photo${n > 1 ? "s ou notes vocales effacées" : " ou note vocale effacée"} le ${this.date(Math.max(...parties.map(x => x[1])))} pour libérer du stockage.</p>` : "");
  },
  /* sur « Mon profil » : la jauge ; la développeuse y efface ce dont le délai est passé */
  htmlJauge() {
    const p = this.etat;
    if (!p) return "";
    const n = p.echues.length;
    return `<h3>Stockage des photos et notes vocales ${bulle(this.REGLE)}</h3><div class="carte"><div class="jauge" role="meter" aria-label="Stockage occupé" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(this.part * 100)}"><span style="width:${Math.min(100, this.part * 100)}%"></span><i style="left:${this.SEUIL * 100}%"></i></div>` +
      `<p class="meta">${p.octets ? poids(p.octets) : "0 Ko"} sur ${Math.round(p.quota / 1e9)} Go · ${this.pourcent(this.part)}</p>` +
      (n ? `<p><button type="button" class="danger" id="effacer-echues">Supprimer ${n} photo${n > 1 ? "s ou notes vocales" : " ou note vocale"} hors délai</button></p>` : "") + `</div>`;
  },
  brancher(zone, refaire) {
    const b = $("#effacer-echues", zone);
    if (!b) return;
    b.onclick = async () => {
      const noms = this.etat.echues, n = noms.length;
      if (!await demander({ titre: `Supprimer ${n} photo${n > 1 ? "s ou notes vocales" : " ou note vocale"} ?`, texte: "Ces photos et notes vocales, de cas clos ou inactifs dont les auteurs ont été prévenus il y a plus de 60 jours, seront effacées définitivement. Les textes restent.", ok: "Supprimer" })) return;
      b.disabled = true;
      await tenter(async () => {
        await Base.appel("/storage/v1/object/pieces", { methode: "DELETE", corps: { prefixes: noms }, jeton: await Base.jeton() });
        await Base.faire(() => Base.rpc("noter_effacees", { noms }));
      });
      refaire();
    };
  }
};
