"use strict";
/* Lire les séances exportées en PDF par Itiaki. Tout se passe sur l'appareil : le PDF n'est envoyé nulle part, ni gardé.
   Le nom de la personne et celui du praticien servent seulement à les retirer des textes, puis sont oubliés.
   Dans ces PDF, la couleur et la place disent tout : gros bleu nuit, une rubrique ; gris à gauche, un champ ; le reste, sa valeur. */
const Itiaki = {
  _pdf: null,
  outil() {
    return this._pdf || (this._pdf = import("../pdfjs/pdf.min.mjs").then(p => {
      p.GlobalWorkerOptions.workerSrc = new URL("pdfjs/pdf.worker.min.mjs", document.baseURI).href;
      return p;
    }).catch(e => { this._pdf = null; throw e; }));
  },

  /* ---------- du PDF à des bouts de texte : { page, x, y, fin, taille, gris, texte }, dans l'ordre d'écriture ---------- */
  async bouts(octets) {
    const p = await this.outil(), O = p.OPS, tache = p.getDocument({ data: octets, isEvalSupported: false, verbosity: 0 }), doc = await tache.promise, l = [];
    const fois = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n), haut = page.view[3], { fnArray, argsArray } = await page.getOperatorList();
        let etat = { m: [1, 0, 0, 1, 0, 0], c: [0, 0, 0], t: 1 }, pile = [], ligne = [1, 0, 0, 1, 0, 0], avance = 0;
        fnArray.forEach((f, i) => {
          const a = argsArray[i];
          if (f === O.save) pile.push({ ...etat });
          else if (f === O.restore) etat = pile.pop() || etat;
          else if (f === O.transform) etat.m = fois(etat.m, a);
          else if (f === O.setFillRGBColor) etat.c = [a[0], a[1], a[2]];
          else if (f === O.setFont) etat.t = a[1];
          else if (f === O.beginText) { ligne = [1, 0, 0, 1, 0, 0]; avance = 0; }
          else if (f === O.setTextMatrix) { ligne = [...(a.length === 1 ? a[0] : a)]; avance = 0; }
          else if (f === O.moveText) { ligne = fois(ligne, [1, 0, 0, 1, a[0], a[1]]); avance = 0; }
          else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) l.push({ image: true });
          else if (f === O.showText) {
            const m = fois(etat.m, ligne), k = Math.hypot(m[0], m[1]), debut = avance;
            let texte = "";
            for (const g of a[0]) {
              if (typeof g === "number") avance -= g * etat.t / 1000;
              else if (g) { texte += g.unicode || ""; avance += (g.width || 0) * etat.t / 1000; }
            }
            const [r, v, b] = etat.c;
            if (texte) l.push({ page: n, x: m[4] + debut * k, fin: m[4] + avance * k, y: haut - m[5], taille: etat.t * k, gris: Math.max(r, v, b) - Math.min(r, v, b) < 12 && r > 60 && r < 200, texte });
          }
        });
        page.cleanup();
      }
    } finally { tache.destroy(); }
    return l;
  },

  /* ---------- des bouts aux lignes, puis aux rubriques et aux champs ---------- */
  COLONNE: 120, BORD: 543,        // en points : où commence la colonne des réponses courtes ; où finit une ligne pleine
  lignes(bouts) {
    const l = [];
    for (const b of bouts) {
      if (b.image) { l.push(b); continue; }
      const d = l.at(-1);
      if (d && !d.image && d.page === b.page && Math.abs(d.y - b.y) < 2 && d.gris === b.gris && b.x >= d.fin - 2 && b.x - d.fin < 12) {
        d.texte += (b.x - d.fin > b.taille * .2 && !/\s$/.test(d.texte) ? " " : "") + b.texte; d.fin = b.fin;
      } else l.push({ ...b });
    }
    return l.filter(x => x.image || x.texte.trim());
  },
  /* une ligne pleine que la suivante prolonge est un seul et même paragraphe */
  coller(lignes) {
    let t = "", d = null;
    for (const b of lignes) {
      const mot = b.texte.trim().split(/\s+/)[0], large = (b.fin - b.x) / Math.max(1, b.texte.length) * (mot.length + 1);
      t += !d ? "" : d.fin + large > this.BORD ? " " : "\n";
      t += b.texte.trim().replace(/\s+/g, " "); d = b;
    }
    return t;
  },
  MOIS: ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"],
  async lire(fichier) {
    const l = this.lignes(await this.bouts(new Uint8Array(await fichier.arrayBuffer())));
    const premiere = l.findIndex(x => !x.image && /S[ée]ance du/i.test(x.texte.normalize("NFC")));
    const entete = premiere < 0 || premiere > 3 ? "" : l.slice(0, premiere + 1).filter(x => !x.image).map(x => x.texte).join(" ").normalize("NFC").replace(/\s+/g, " ").trim();
    const m = entete.match(/^(.*?)\s*[-–]\s*S[ée]ance du (\d{1,2})(?:er)? (\p{L}+) (\d{4})/iu), mois = m ? this.MOIS.indexOf(normaliser(m[3])) : -1;
    if (mois < 0) return null;
    const s = { personne: m[1], date: Date.UTC(+m[4], mois, +m[2]), noms: [m[1]], motifs: [], formulaire: "", champs: [], images: 0 };
    let rubrique = null, cle = null, champ = null;
    for (const b of l.slice(premiere + 1)) {
      if (b.image) { s.images++; continue; }
      const texte = b.texte.normalize("NFC").trim();
      if (/^\d+\/\d+$/.test(texte) && b.taille < 10) continue;
      if (b.taille > 13) { rubrique = texte; champ = null; continue; }
      if (rubrique === null) {
        /* l'en-tête : qui a vu la personne, le motif du rendez-vous, le formulaire */
        if (b.x < this.COLONNE) { cle = normaliser(texte); continue; }
        if (cle === "vu par") s.noms.push(texte); else if (/^motif/.test(cle)) s.motifs.push(texte); else if (cle === "formulaire") s.formulaire = texte;
        continue;
      }
      if (b.gris && b.x >= this.COLONNE) continue;            // la légende d'une image
      if (b.gris) {
        /* un intitulé trop long continue à la ligne ; un écart plus grand annonce un autre champ */
        if (champ && !champ.lignes.length && champ.page === b.page && b.y - champ.y < 20) { champ.nom += " " + texte; champ.y = b.y; }
        else { champ = { rubrique, nom: texte, page: b.page, y: b.y, lignes: [] }; s.champs.push(champ); }
        continue;
      }
      if (!champ) { champ = { rubrique, nom: rubrique, lignes: [] }; s.champs.push(champ); }
      champ.lignes.push({ ...b, texte });
    }
    s.champs = s.champs.map(c => ({ rubrique: c.rubrique, nom: c.nom.replace(/\s+/g, " "), texte: this.coller(c.lignes) })).filter(c => /[\p{L}\p{N}]/u.test(c.texte));
    return s;
  },

  /* ---------- les noms ---------- */
  /* des prénoms qui sont aussi des mots de tous les jours, ou d'une observation : à relire plutôt qu'à remplacer */
  AMBIGUS: new Set("rose claire clair blanche blanc violette violet pierre marine aurore olive prune jade france rouge brun roux petit grand gros long moreau legrand lebrun leblanc leroux roy roi bois terre feu metal eau fleur cerise ambre iris perle victoire constance prudence aime desire juste franc noel pascal avril mai juin martin marin bonnet boulanger berger marchand mercier poulain colin renard loup blond bon ange cher gay sage doux".split(" ")),
  sansNoms(seance) {
    const [personne, ...soignants] = seance.noms, retire = new Map(), douteux = new Set();
    const mots = (nom, par) => normaliser(nom).split(/[^\p{L}-]+/u).flatMap(x => [x, ...x.split("-")]).filter(x => x.length > 2 && !/^(mme|mlle|monsieur|madame|des|del|van|von|les)$/.test(x)).forEach(x => { if (!retire.has(x)) retire.set(x, par); });
    mots(personne, "[patient]"); soignants.forEach(n => mots(n, "[praticien]"));
    let nb = 0;
    const net = t => t.normalize("NFC").replace(/\p{L}+(?:-\p{L}+)*/gu, mot => {
      const n = normaliser(mot), par = retire.get(n) || n.split("-").map(x => retire.get(x)).find(Boolean);
      if (!par) return mot;
      if (this.AMBIGUS.has(n)) { douteux.add(mot); return mot; }
      nb++; return par;
    }).replace(/(\[patient\]|\[praticien\])(?:[ -]\1)+/g, "$1");
    seance.champs.forEach(c => { c.texte = net(c.texte); c.nom = net(c.nom); c.rubrique = net(c.rubrique); });
    seance.formulaire = net(seance.formulaire);
    seance.motifs = seance.motifs.map(net);
    return { nb, douteux: [...douteux] };
  },

  /* ---------- les champs d'Itiaki et ceux du site ---------- */
  epure: n => normaliser(n).replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim(),
  /* par intitulé, les champs du site qui disent la même chose ; un champ du même nom passe avant */
  VERS: { "histoire": "histoire", "mode de vie": "mode_de_vie", "grossesses": "grossesses", "traitement medical complements alimentaires contraception": "traitements", "consommation": "consommation",
    "alimentation": "alimentation", "antecedents medicaux": "antecedents", "constitution": "constitution", "pouls description": "pouls", "pouls": "pouls", "langue description": "langue", "langue": "langue", "abdomen": "abdomen",
    "digestion": "digestion", "soif et bouche": "soif", "selles": "selles", "urines": "urines", "etat emotionnel": "emotions", "sommeil": "sommeil", "vertige acouphenes": "vertiges", "menstruation": "menstruations",
    "diag": "diagnostic", "diagnostic": "diagnostic", "principe de traitement": "principe", "choix de canaux logique": "canaux", "selection de points zones": "points", "prescription": "prescription",
    "conseils dieto": "dietetique", "conseils mode de vie": "conseils", "notes pour une prochaine seance": "prochaine" },
  /* le même champ, ou la même rubrique, sous un autre intitulé */
  AUTREMENT: { "ce patient m apprend": "ce que ce cas m apprend" },
  RUBRIQUES: { "motif": "histoire", "allergies respiration et immunite": "respiration et immunite" },
  MOTIF: "motif de consultation principal",
  INUTILES: new Set(["reprise de rdv"]),
  /* ce que l'avis demandé au lecteur ne doit pas laisser voir avant l'heure */
  MASQUE: /hypothese|diag|traitement|pharma|suivi/,
  /* où va un champ : { id, ajout } ; ce que le site n'a pas garde son intitulé d'Itiaki */
  place(champ, plan) {
    const nom = this.epure(champ.nom), rubrique = this.epure(champ.rubrique), dansPlan = plan.flatMap(b => b.champs), connu = id => Modeles.fixes.has(id);
    const memeNom = ids => ids.find(id => [nom, this.AUTREMENT[nom]].includes(this.epure(Modeles.def(id).nom))), sienne = plan.filter(b => this.epure(b.nom) === rubrique).flatMap(b => b.champs), seul = nom === rubrique && nom === "observations", vague = seul || nom === "autre" || nom === "observations";
    /* « Autre » ne veut rien dire hors de sa rubrique */
    let id = seul ? null : vague ? memeNom(sienne) : memeNom([...dansPlan, ...Modeles.terrain]) || (connu(this.VERS[nom]) ? this.VERS[nom] : null) || memeNom([...Modeles.champsDisponibles(), ...champsPartages()].map(c => c.id));
    if (!id) {
      /* une rubrique « Observations » sans champ : ce que le praticien note après la séance */
      const titre = seul ? "Observations après la séance" : vague ? `${champ.nom} (${champ.rubrique})` : champ.nom.replace(/\s*[?:]+$/, "");
      id = "it-" + this.epure(vague && !seul ? `${rubrique} ${nom}` : nom).replace(/ /g, "-").slice(0, 60);
      (Store.db.champsImportes = Store.db.champsImportes || {})[id] = { id, nom: titre, type: "long", aide: "", options: [] };
    }
    if (Modeles.terrain.includes(id)) return { id, terrain: true };
    if (dansPlan.includes(id)) return { id };
    const masque = this.MASQUE.test(rubrique) || seul, bloc = plan.find(b => { const n = this.epure(b.nom); return (n === rubrique || n === this.RUBRIQUES[rubrique]) && !!b.masquable === masque; });
    return { id, ajout: { c: id, bloc: bloc ? bloc.id : "autres", masque } };
  },

  delai(jours) {
    if (jours < 1) return "le même jour";
    if (jours === 1) return "le lendemain";
    if (jours < 12) return jours === 7 ? "une semaine après" : `${jours} jours après`;
    if (jours < 60) return `${Math.round(jours / 7)} semaines après`;
    return `${Math.round(jours / 30.4)} mois après`;
  },

  /* plusieurs PDF d'une même personne : des séances dans l'ordre, sans nom ni date */
  async lot(fichiers) {
    const seances = [], refuses = [], vues = new Set();
    let personne = null, doubles = 0;
    for (const f of fichiers) {
      let s = null;
      try { s = await this.lire(f); } catch (e) { console.error(e); }
      if (!s) { refuses.push(f.name || "PDF partagé"); continue; }
      const qui = normaliser(s.personne).split(/\s+/).sort().join(" "), signe = JSON.stringify([s.date, s.champs]);
      if (personne !== null && qui !== personne) throw new Error("plusieurs");
      personne = qui;
      if (vues.has(signe)) { doubles++; continue; }
      vues.add(signe); seances.push(s);
    }
    if (!seances.length) return { seances: [], refuses };
    seances.sort((a, b) => a.date - b.date);
    let noms = 0, images = 0, motif = "";
    const douteux = new Set(), brutes = seances.map((x, i) => {
      const net = this.sansNoms(x);
      noms += net.nb; net.douteux.forEach(y => douteux.add(y)); images += x.images;
      return { formulaire: x.formulaire, champs: x.champs.filter(c => !this.INUTILES.has(this.epure(c.nom))), delai: i ? this.delai(Math.round((x.date - seances[i - 1].date) / 864e5)) : "" };
    });
    /* le motif du cas : celui de la première séance qui en donne un */
    for (const b of brutes) {
      const m = b.champs.find(c => this.epure(c.nom) === this.MOTIF);
      if (m) { motif = m.texte; m.duCas = true; break; }
    }
    if (!motif) motif = seances.flatMap(x => x.motifs).find(x => !/^(consultation|premi[eè]re|suivi)/i.test(x)) || "";
    return this.ranger({ brutes, motif, refuses, doubles, noms, images, douteux: [...douteux] });
  },

  /* ---------- quel formulaire du site convient ---------- */
  cle(c) { const n = this.epure(c.nom), r = this.epure(c.rubrique); return ["autre", "observations"].includes(n) ? `${r} ${n}` : n; },
  /* les champs du PDF qu'un formulaire n'a pas, une fois chacun */
  manquants(brutes, m) {
    const l = new Map();
    for (const c of brutes.flatMap(b => b.champs)) if (!c.duCas && !l.has(this.cle(c)) && this.place(c, m.blocs).ajout) l.set(this.cle(c), c);
    return [...l.values()];
  },
  /* chaque séance va dans le formulaire auquel il manque le moins de champs ; à égalité, celui du même nom qu'à Itiaki */
  ranger(lot) {
    const groupes = new Map();
    lot.brutes.forEach(b => { const k = this.epure(b.formulaire); if (!groupes.has(k)) groupes.set(k, { nom: b.formulaire, brutes: [] }); groupes.get(k).brutes.push(b); });
    lot.formulaires = [...groupes].map(([k, g]) => {
      const essais = Modeles.disponibles().map(m => ({ m, manque: this.manquants(g.brutes, m), autre: this.epure(m.nom) === k ? 0 : 1 }));
      return { ...g, ...essais.sort((a, b) => a.manque.length - b.manque.length || a.autre - b.autre)[0] };
    });
    lot.seances = lot.brutes.map(b => {
      const { m } = lot.formulaires.find(g => g.brutes.includes(b)), r = { delai: b.delai, modele: m.id, champs: {}, ajouts: [], terrain: {} };
      const poser = (cible, id, v) => { cible[id] = cible[id] ? `${cible[id]}\n${v}` : v; };
      for (const c of b.champs) {
        if (c.duCas) continue;
        const p = this.place(c, m.blocs);
        if (p.terrain) { poser(r.terrain, p.id, c.texte); continue; }
        poser(r.champs, p.id, c.texte);
        if (p.ajout && !r.ajouts.some(a => a.c === p.id)) r.ajouts.push(p.ajout);
      }
      return r;
    });
    return lot;
  },
  /* le formulaire que dessinent ces PDF : leurs rubriques et leurs champs, dans leur ordre. Un champ que le site connaît
     déjà est repris tel quel, pour que la recherche et l'évolution continuent de le suivre ; les autres sont créés. */
  dessiner(g) {
    const rubriques = [], epingles = new Map(), pris = new Set();
    /* une séance n'a que ses champs remplis : ce que l'une ajoute se glisse après ce qui le précède chez elle */
    const inserer = (liste, x, apres) => { const deja = liste.find(y => y.cle === x.cle); if (deja) return deja; liste.splice(apres ? liste.indexOf(apres) + 1 : 0, 0, x); return x; };
    for (const b of g.brutes) {
      let rub = null, avant = null;
      for (const c of b.champs) {
        const p = this.place(c, g.m.blocs), d = Modeles.def(p.id);
        if (p.terrain) { epingles.set(p.id, d.nom); continue; }
        const seul = this.epure(c.nom) === "observations" && this.epure(c.rubrique) === "observations", nom = seul ? d.nom : c.rubrique.replace(/\s*[?:]+$/, ""), k = this.epure(nom);
        if (!rub || rub.cle !== k) { rub = inserer(rubriques, { cle: k, nom, masquable: seul || this.MASQUE.test(k), champs: [] }, rub); avant = null; }
        if (pris.has(p.id)) { avant = rub.champs.find(x => x.cle === p.id) || avant; continue; }
        pris.add(p.id);
        avant = inserer(rub.champs, { cle: p.id, nom: d.nom, neuf: p.id.startsWith("it-") && !Modeles.fixes.has(p.id) }, avant);
      }
    }
    /* un champ créé dont toutes les réponses sont « Oui » ou « Non » devient une liste */
    const valeurs = id => g.brutes.flatMap(b => b.champs.filter(c => this.place(c, g.m.blocs).id === id).map(c => c.texte));
    for (const c of rubriques.flatMap(r => r.champs)) if (c.neuf) c.type = valeurs(c.cle).every(v => /^(oui|non)$/i.test(v)) ? "ouinon" : "long";
    return { rubriques: rubriques.filter(r => r.champs.length), epingles: [...epingles.values()] };
  },
  /* les informations épinglées sont celles du cas : ce qui change d'une séance à l'autre s'y ajoute, avec son numéro */
  epingler(terrain, seances, premier) {
    const r = { ...terrain }, net = x => normaliser(x).replace(/\s+/g, " ").trim(), vus = {};
    seances.forEach((s, i) => Object.entries(s.terrain).forEach(([k, v]) => {
      vus[k] = vus[k] || [net(r[k])];
      if (vus[k].some(x => x.includes(net(v)))) return;
      const seul = !r[k] && !seances.some((a, j) => j !== i && a.terrain[k] && net(a.terrain[k]) !== net(v));
      vus[k].push(net(v));
      r[k] = [r[k], seul ? v : `Séance ${premier + i} : ${v}`].filter(Boolean).join("\n");
    }));
    return r;
  }
};

/* ---------- les PDF partagés depuis le téléphone, gardés par sw.js jusqu'à leur lecture ---------- */
const Recus = {
  NOM: "cas-cliniques-recus",
  async prendre() {
    if (!window.caches) return [];
    const c = await caches.open(this.NOM), l = [];
    for (const k of await c.keys()) { l.push(await (await c.match(k)).blob()); await c.delete(k); }
    return l;
  },
  /* un PDF jamais ouvert ne reste pas : une journée au plus */
  async epurer() {
    if (!window.caches || !await caches.has(this.NOM)) return;
    const c = await caches.open(this.NOM);
    for (const k of await c.keys()) if (Date.now() - (+(k.url.match(/recu\/(\d+)/) || [])[1] || 0) > 864e5) await c.delete(k);
  }
};

/* ---------- l'écran d'import ---------- */
const Import = {
  lot: null,       // les séances lues, en attente d'être relues puis enregistrées ; rien n'est gardé si on quitte la page
  resume(l) {
    const n = l.seances.length, s = x => x > 1 ? "s" : "";
    return `<div class="carte question" id="resume-import"><h3>${n} séance${s(n)} lue${s(n)}</h3><ul>` +
      `<li>Le nom de la personne, celui du praticien et les dates ne sont pas repris.${l.noms ? ` Trouvés aussi ${l.noms} fois dans les notes, et remplacés par « [patient] » ou « [praticien] ».` : ""}</li>` +
      (l.douteux.length ? `<li><strong>À vérifier :</strong> ${l.douteux.map(x => `« ${esc(x)} »`).join(", ")} peut être un nom ou un mot ordinaire ; laissé tel quel.</li>` : "") +
      (l.images ? `<li>${l.images} image${s(l.images)} (schéma du pouls, dessin) non reprise${s(l.images)} : ajoute une photo si besoin.</li>` : "") +
      (l.doubles ? `<li>${l.doubles} PDF en double ignoré${s(l.doubles)}.</li>` : "") +
      (l.refuses.length ? `<li>${l.refuses.length} fichier${s(l.refuses.length)} non reconnu${s(l.refuses.length)} comme séance Itiaki.</li>` : "") +
      `</ul><p class="alerte">Relis tout avant d'enregistrer : un proche cité, un lieu ou un événement rare peut suffire à reconnaître quelqu'un.</p></div>`;
  },
  /* une séance repliée par PDF, à corriger ou à écarter ; deja : les séances que le cas contient */
  zone(zone, l, deja = []) {
    const suite = deja.length, net = x => normaliser(x).replace(/\s+/g, " ").trim();
    const connue = s => deja.some(d => { const v = Object.entries(s.champs).filter(([, x]) => x.length > 8); return v.length > 1 && v.filter(([k, x]) => net(d.champs[k]) === net(x)).length >= v.length * .7; });
    const etats = l.seances.map(s => ({ s, garde: !connue(s) }));
    zone.innerHTML = etats.map((e, i) => `<details class="carte import" data-i="${i}"${etats.length === 1 ? " open" : ""}><summary>Séance <span data-num></span></summary>` +
      `<label class="case"><input type="checkbox" data-garde${e.garde ? " checked" : ""}> Importer cette séance</label>${e.garde ? "" : `<p class="aide">Elle semble déjà dans ce cas.</p>`}` +
      `<div data-corps><label data-delai>Délai depuis la séance précédente<input placeholder="une semaine après" value="${esc(e.s.delai)}"></label><div data-zone></div></div></details>`).join("");
    const cartes = $$("[data-i]", zone), zones = etats.map((e, i) => zoneChamps($("[data-zone]", cartes[i]), { modele: e.s.modele, valeurs: e.s.champs, ajouts: e.s.ajouts, replie: true }));
    const gardee = i => $("[data-garde]", cartes[i]).checked;
    const numeroter = () => { let n = suite; cartes.forEach((c, i) => {
      const oui = gardee(i); if (oui) n++;
      $("[data-num]", c).textContent = oui ? `${n}${$("[data-delai] input", c).value && n > 1 ? ` · ${$("[data-delai] input", c).value}` : ""}` : "(écartée)";
      $("[data-corps]", c).hidden = !oui; $("[data-delai]", c).hidden = n < 2;
    }); };
    zone.oninput = e => { if (e.target.closest("[data-delai], [data-garde]")) numeroter(); };
    numeroter();
    return { lire: () => { const r = []; zones.forEach((z, i) => { if (gardee(i)) r.push({ id: uid(), delai: suite + r.length ? $("[data-delai] input", cartes[i]).value.trim() : "", ...z.lire(), medias: [] }); }); return r; } };
  }
};

/* #/importer : choisir les PDF ; #/importer/groupe/… et #/importer/cas/… : où ils vont */
function pageImporter(page, quoi, id) {
  const vise = quoi === "cas" ? Store.cas(id) : null, miens = Store.db.cas.filter(c => c.auteur === Store.moi && !estEssai(c) && contenuDe(c)).sort((a, b) => b.activite - a.activite);
  if (quoi === "cas" && !miens.includes(vise)) { location.hash = "#/cas/" + id; return; }
  const versNouveau = "#/nouveau" + (quoi === "groupe" && id ? "/" + id : "");
  Import.lot = null;
  page.innerHTML = `<p><a href="${vise ? `#/cas/${vise.id}` : "#/cas"}">‹ ${vise ? esc(vise.titre) : "Cas"}</a></p><h2>Importer depuis Itiaki</h2>` +
    `<div class="carte"><p>Choisis les PDF d'une seule personne : un PDF par séance, plusieurs à la fois si tu veux. Ils sont lus sur cet appareil, sans être envoyés ni gardés.</p>` +
    `<label class="bouton principal choisir-pdf">Choisir les PDF<input type="file" accept="application/pdf,.pdf" multiple></label>` +
    `<p class="aide">${/Android/i.test(navigator.userAgent) ? "Avec l'appli installée, tu peux aussi toucher « Partager » sur un PDF, puis « Cas cliniques »." : "Tu peux aussi les faire glisser ici."}</p><p class="erreur" aria-live="polite"></p></div><div id="suite-import"></div>`;
  const erreur = $(".erreur", page), suite = $("#suite-import"), champ = $("input[type=file]", page), adresse = location.hash;
  const lire = async fichiers => {
    if (!fichiers.length) return;
    erreur.textContent = ""; suite.innerHTML = `<p class="aide">Lecture de ${fichiers.length} PDF…</p>`; champ.disabled = true;
    let l = null;
    try { l = await Itiaki.lot(fichiers); if (!l.seances.length) erreur.textContent = "Aucune séance Itiaki reconnue dans ces fichiers."; }
    catch (e) { if (e.message !== "plusieurs") console.error(e); erreur.textContent = e.message === "plusieurs" ? "Ces PDF concernent plusieurs personnes : importe-les une personne à la fois." : "La lecture a échoué. Vérifie ta connexion, puis réessaie."; }
    champ.disabled = false; champ.value = ""; suite.innerHTML = "";
    if (location.hash !== adresse || !l || !l.seances.length) return;
    Store.sauver();
    proposerFormulaires(suite, l, () => { if (location.hash === adresse) destination(l); });
  };
  const destination = l => {
    if (vise) return ouvrir(vise.id, l);
    if (!miens.length) { Import.lot = l; location.hash = versNouveau; return; }
    suite.innerHTML = `<div class="carte question"><h3>${l.seances.length} séance${l.seances.length > 1 ? "s" : ""} : où les ranger ?</h3><button type="button" class="principal" id="vers-nouveau">Dans un nouveau cas</button>` +
      `<label>Ou à la suite d'un de tes cas<select id="vers-cas"><option value="">Choisir un cas</option>${miens.map(c => `<option value="${esc(c.id)}">${esc(c.titre)}</option>`).join("")}</select></label></div>`;
    $("#vers-nouveau").onclick = () => { Import.lot = l; location.hash = versNouveau; };
    $("#vers-cas").onchange = e => { if (e.target.value) ouvrir(e.target.value, l); };
  };
  const ouvrir = (cas, l) => { document.body.classList.remove("large"); Import.lot = null; relireImport(page, Store.cas(cas), l); };
  champ.onchange = () => lire([...champ.files]);
  const carte = $(".carte", page);
  carte.ondragover = e => e.preventDefault();
  carte.ondrop = e => { e.preventDefault(); lire([...e.dataTransfer.files].filter(f => /pdf$/i.test(f.type || f.name))); };
  Recus.prendre().then(l => { if (l.length && location.hash === adresse) lire(l); }).catch(e => console.error(e));
}

/* il manque des champs au formulaire du site : proposer d'en créer un d'après le PDF, avant de ranger les séances */
function proposerFormulaires(zone, l, suite) {
  const g = l.formulaires.find(x => x.manque.length && !x.vu);
  if (!g || !Base.connecte) { zone.innerHTML = ""; return suite(); }
  const noms = [...new Set(g.manque.map(c => Modeles.def(Itiaki.place(c, g.m.blocs).id).nom))], n = noms.length;
  /* un formulaire déjà créé d'après les mêmes PDF se complète, plutôt que d'en créer un second */
  const mien = Modeles.disponibles().find(m => m.id.startsWith("i-") && m.enLigne && m.auteur === Store.moi && m.source === Itiaki.epure(g.nom)), ces = l.brutes.length > 1 ? "ces" : "ce";
  const continuer = () => { g.vu = true; proposerFormulaires(zone, l, suite); };
  zone.innerHTML = `<div class="carte question" id="propose-form"><h3>${n > 1 ? `${n} champs de ${ces} PDF n'ont` : `Un champ de ${ces} PDF n'a`} pas leur place dans « ${esc(g.m.nom)} »</h3><p>${noms.map(esc).join(", ")}</p>` +
    `<p class="aide">« ${esc(g.m.nom)} » est le formulaire du site le plus proche${g.nom && Itiaki.epure(g.nom) !== Itiaki.epure(g.m.nom) ? ` de « ${esc(g.nom)} », celui d'Itiaki` : ""}.</p>` +
    `<div class="rang">${mien ? `<button type="button" class="principal" data-a="completer">Compléter « ${esc(mien.nom)} »</button><button type="button" data-a="creer">Créer un autre formulaire</button>` : `<button type="button" class="principal" data-a="creer">Créer un formulaire d'après ${ces} PDF</button>`}` +
    `<button type="button" data-a="non">Continuer avec « ${esc(g.m.nom)} »</button></div><p class="aide">Si tu continues, rien n'est perdu : ces champs s'ajoutent aux séances avec leur nom.</p></div>`;
  $("[data-a=non]", zone).onclick = continuer;
  $("[data-a=creer]", zone).onclick = () => creerFormulaire(zone, l, g, false, suite);
  if (mien) $("[data-a=completer]", zone).onclick = () => creerFormulaire(zone, l, { ...g, m: mien }, true, suite);
}

/* relire le formulaire proposé : son nom, ses rubriques, qui peut l'utiliser */
function creerFormulaire(zone, l, g, completer, suite) {
  const { rubriques, epingles } = Itiaki.dessiner(g), dans = new Set(completer ? g.m.blocs.flatMap(b => b.champs) : []);
  const pris = n => Modeles.liste.some(m => normaliser(Modeles.actuel(m).nom).trim() === normaliser(n).trim()), base = (g.nom || "Formulaire").slice(0, 60);
  let nom = base;
  for (let i = 1; pris(nom); i++) nom = `${base} (Itiaki${i > 1 ? " " + i : ""})`;
  const vus = rubriques.map((r, i) => ({ ...r, i })).filter(r => r.champs.some(c => !dans.has(c.cle)));
  zone.innerHTML = `<form class="carte question" id="nouveau-form" novalidate><h3>${completer ? `Compléter « ${esc(g.m.nom)} »` : "Nouveau formulaire"}</h3>` +
    (completer ? "" : `<label>Nom<input name="nom" maxlength="80" value="${esc(nom)}"></label><p class="aide">Un PDF ne montre que les champs remplis : plus tu choisis de PDF à la fois, plus le formulaire est complet. Tu pourras en ajouter, ou changer l'ordre, dans « Formulaires ».</p>`) +
    vus.map(r => `<h4 class="rubrique">${esc(r.nom)}${r.masquable ? " <small>masquable</small>" : ""}</h4>${r.champs.filter(c => !dans.has(c.cle)).map(c => `<label class="case"><input type="checkbox" data-champ="${esc(c.cle)}" checked> <span>${esc(c.nom)}${c.neuf ? " <small>nouveau</small>" : ""}</span></label>`).join("")}`).join("") +
    (epingles.length && !completer ? `<p class="aide">Déjà dans les informations épinglées de chaque cas : ${epingles.map(esc).join(", ")}.</p>` : "") +
    (completer ? "" : `<h3>Qui peut l'utiliser ?</h3>${htmlPortee({ prive: true })}`) +
    `<p class="erreur" aria-live="polite"></p><div class="rang"><button class="principal">${completer ? "Ajouter ces champs" : "Créer le formulaire"}</button><button type="button" data-a="retour">Retour</button></div></form>`;
  const f = $("#nouveau-form");
  $("[data-a=retour]", f).onclick = () => proposerFormulaires(zone, l, suite);
  envoi(f, async () => {
    const gardes = new Set($$("[data-champ]:checked", f).map(x => x.dataset.champ)), titre = completer ? g.m.nom : f.nom.value.trim();
    if (!titre) return "Donne un nom au formulaire.";
    if (!completer && pris(titre)) return "Un formulaire porte déjà ce nom.";
    if (!gardes.size) return "Garde au moins un champ.";
    const neufs = rubriques.map((r, i) => ({ id: "b-" + uid(), nom: r.nom, masquable: r.masquable, cle: r.cle, champs: r.champs.map(c => c.cle).filter(c => gardes.has(c)) })).filter(b => b.champs.length);
    const trouves = identifiants([titre, ...neufs.flatMap(b => [b.nom, ...b.champs.map(c => Modeles.def(c).nom)])]);
    if (trouves.length) return "À retirer : " + trouves.join(", ");
    const types = new Map(rubriques.flatMap(r => r.champs).map(c => [c.cle, c.type]));
    const definitions = ids => Object.fromEntries(ids.map(c => { const d = Modeles.def(c); return [c, { nom: d.nom, type: types.get(c) || d.type, aide: d.aide || "", options: d.options || [] }]; }));
    const net = ({ cle, ...b }) => b;
    if (completer) {
      const blocs = Modeles.copie(g.m.blocs);
      for (const b of neufs) { const x = blocs.find(y => Itiaki.epure(y.nom) === b.cle && !!y.masquable === b.masquable); if (x) x.champs.push(...b.champs); else blocs.push(net(b)); }
      await enregistrerEnLigne(g.m.id, { nom: g.m.nom, quand: g.m.quand, aides: g.m.aides || {}, blocs, champs: definitions(blocs.flatMap(b => b.champs)) });
    } else {
      const portee = lirePortee(f), contenu = { nom: titre, quand: "Créé d'après une séance exportée d'Itiaki.", blocs: neufs.map(net), champs: definitions(neufs.flatMap(b => b.champs)), source: Itiaki.epure(g.nom) };
      try { await Base.faire(() => Base.rpc("creer_formulaire", { f: "i-" + uid(), contenu, ...portee })); }
      catch (e) { if (e.status === 404) return "La création de formulaires n'est pas encore activée : préviens la développeuse. Tu peux continuer sans."; throw e; }
    }
    /* les séances se rangent à nouveau, cette fois dans ce formulaire */
    const deja = l.formulaires.filter(x => x.vu).map(x => x.nom);
    Itiaki.ranger(l);
    l.formulaires.forEach(x => { if (deja.includes(x.nom) || x.nom === g.nom) x.vu = true; });
    toast(completer ? "Formulaire complété." : `Formulaire « ${titre} » créé.`);
    proposerFormulaires(zone, l, suite);
  });
  f.scrollIntoView({ block: "start" });
}

/* relire les séances lues, puis les ajouter à un cas qui existe */
function relireImport(page, c, l) {
  const t = contenuDe(c);
  page.innerHTML = `<p><a href="#/cas/${c.id}">‹ ${esc(c.titre)}</a></p><h2>Ajouter ${l.seances.length > 1 ? "des séances" : "une séance"}</h2>${Import.resume(l)}<form id="f" novalidate><div id="terrain"></div><div id="seances-import"></div>${htmlAccord}<p class="erreur fin"></p><button class="principal">Enregistrer</button></form>`;
  const f = $("#f"), z = Import.zone($("#seances-import"), l, t.seances), ajouts = [...(t.ajoutsTerrain || [])];
  const neuves = l.seances.filter((s, i) => $$("[data-garde]", f)[i].checked);
  const zTerrain = zoneChamps($("#terrain"), { terrain: true, valeurs: Itiaki.epingler(t.terrain, neuves, t.seances.length + 1), ajouts });
  let enCours = false;
  f.onsubmit = async e => {
    e.preventDefault();
    if (enCours) return;
    const seances = z.lire(), epingle = zTerrain.lire();
    if (!seances.length) { $(".erreur.fin", f).textContent = "Aucune séance à importer."; return; }
    if (!controler(f, [...Object.values(epingle.champs), ...seances.flatMap(s => [s.delai, ...Object.values(s.champs)])])) return;
    enCours = true;
    t.terrain = epingle.champs; t.ajoutsTerrain = epingle.ajouts;
    const ids = new Set(seances.map(s => s.id));
    t.seances.push(...seances);
    activite(c);
    if (!await sauverCas(c)) { t.seances = t.seances.filter(s => !ids.has(s.id)); enCours = false; $(".erreur.fin", f).textContent = "Non enregistré : réessaie."; return; }
    location.hash = "#/cas/" + c.id;
    toast(`${seances.length} séance${seances.length > 1 ? "s ajoutées" : " ajoutée"}.`);
  };
  window.scrollTo(0, 0);
}
