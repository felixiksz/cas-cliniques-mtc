"use strict";
/* Photos : recadrage, réduction à 1600 px, conversion en WebP (JPEG sur les navigateurs qui ne savent pas écrire le WebP).
   Redessiner l'image efface aussi ses données cachées (lieu, date, appareil). */
const Photo = {
  MAX: 1600,
  charger(fichier) {
    return new Promise((ok, ko) => {
      const url = URL.createObjectURL(fichier), image = new Image();
      image.onload = () => { URL.revokeObjectURL(url); ok(image); };
      image.onerror = () => { URL.revokeObjectURL(url); ko(new Error("Image illisible par ce navigateur.")); };
      image.src = url;
    });
  },
  async encoder(canvas) {
    const vers = (type, q) => new Promise(r => canvas.toBlob(r, type, q));
    const b = await vers("image/webp", 0.75);
    return b && b.type === "image/webp" ? b : vers("image/jpeg", 0.78);
  },
  async convertir(image, zone) {
    const z = zone || { x: 0, y: 0, l: image.naturalWidth, h: image.naturalHeight };
    const k = Math.min(1, this.MAX / Math.max(z.l, z.h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(z.l * k)); c.height = Math.max(1, Math.round(z.h * k));
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(image, z.x, z.y, z.l, z.h, 0, 0, c.width, c.height);
    return this.encoder(c);
  },
  /* fenêtre de recadrage ; rend le fichier allégé ou null */
  async preparer(fichier) {
    const image = await this.charger(fichier), d = $("#dlg-photo");
    d.innerHTML = `<h2>Recadrer la photo ${bulle("Trace un cadre avec le doigt ou la souris. Ne garde rien qui permette de reconnaître la personne.")}</h2>` +
      `<canvas></canvas><div class="rang fin"><button type="button" data-a="non">Annuler</button><button type="button" data-a="tout">Garder toute l'image</button><button type="button" class="principal" data-a="cadre">Garder le cadre</button></div><p class="erreur"></p>`;
    d.showModal();
    const c = $("canvas", d), largeur = Math.min(520, window.innerWidth - 72), k = Math.min(largeur / image.naturalWidth, (window.innerHeight * 0.55) / image.naturalHeight, 1);
    c.width = Math.round(image.naturalWidth * k); c.height = Math.round(image.naturalHeight * k);
    const g = c.getContext("2d");
    let depart = null, cadre = null;
    const dessiner = () => {
      g.drawImage(image, 0, 0, c.width, c.height);
      if (!cadre) return;
      g.fillStyle = "rgba(0,0,0,.55)";
      g.fillRect(0, 0, c.width, cadre.y); g.fillRect(0, cadre.y + cadre.h, c.width, c.height - cadre.y - cadre.h);
      g.fillRect(0, cadre.y, cadre.x, cadre.h); g.fillRect(cadre.x + cadre.l, cadre.y, c.width - cadre.x - cadre.l, cadre.h);
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.strokeRect(cadre.x, cadre.y, cadre.l, cadre.h);
    };
    const position = e => { const r = c.getBoundingClientRect(); return { x: Math.max(0, Math.min(c.width, (e.clientX - r.left) * c.width / r.width)), y: Math.max(0, Math.min(c.height, (e.clientY - r.top) * c.height / r.height)) }; };
    c.onpointerdown = e => { depart = position(e); cadre = null; c.setPointerCapture(e.pointerId); };
    c.onpointermove = e => { if (!depart) return; const p = position(e); cadre = { x: Math.min(p.x, depart.x), y: Math.min(p.y, depart.y), l: Math.abs(p.x - depart.x), h: Math.abs(p.y - depart.y) }; dessiner(); };
    c.onpointerup = () => { depart = null; };
    dessiner();
    return new Promise(resoudre => {
      const finir = v => { d.close(); resoudre(v); };
      d.oncancel = () => resoudre(null);
      $$("button[data-a]", d).forEach(b => b.onclick = async () => {
        if (b.dataset.a === "non") return finir(null);
        if (b.dataset.a === "tout") return finir(await this.convertir(image));
        if (!cadre || cadre.l < 10 || cadre.h < 10) { $(".erreur", d).textContent = "Trace d'abord un cadre sur la photo."; return; }
        finir(await this.convertir(image, { x: cadre.x / k, y: cadre.y / k, l: cadre.l / k, h: cadre.h / k }));
      });
    });
  }
};

/* Notes vocales : 2 minutes au plus, débit réduit */
const Voix = {
  DUREE: 120,
  async demarrer(chaqueSeconde, termine) {
    const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(flux, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 });
    const morceaux = [], debut = Date.now();
    const minuteur = setInterval(() => { const s = Math.round((Date.now() - debut) / 1000); chaqueSeconde(s); if (s >= this.DUREE && rec.state === "recording") rec.stop(); }, 500);
    rec.ondataavailable = e => morceaux.push(e.data);
    const fini = new Promise(ok => { rec.onstop = () => { clearInterval(minuteur); flux.getTracks().forEach(t => t.stop()); termine(new Blob(morceaux, { type: rec.mimeType }), Math.min(this.DUREE, Math.round((Date.now() - debut) / 1000))); ok(); }; });
    rec.start();
    return () => { if (rec.state === "recording") rec.stop(); return fini; };
  }
};

/* zone « ajouter des pièces » d'un formulaire : rien n'est enregistré avant la publication */
function zonePieces(zone, existantes = []) {
  const nouvelles = [], retirees = [];
  let gardees = [...existantes], arreter = null;
  zone.innerHTML = `<div class="rang"><label class="bouton ajout">+ Photo<input type="file" accept="image/*" hidden></label><button type="button" class="ajout" data-voix>+ Note vocale</button>${bulle("Pas de visage ni de document nominatif. Note vocale : 2 minutes au plus, sans nommer personne.")}</div><ul class="pieces"></ul>`;
  const lister = () => {
    $(".pieces", zone).innerHTML = gardees.map((p, i) => `<li>${p.type === "photo" ? "Photo" : "Note vocale"} déjà jointe ${boutonIco("retirer", p.type === "photo" ? "Retirer cette photo" : "Retirer cette note vocale", `data-g="${i}"`)}</li>`).join("") +
      nouvelles.map((p, i) => `<li><span>${esc(p.info)}</span>${p.type === "photo" ? `<img alt="Aperçu" src="${p.url}">` : `<audio controls src="${p.url}"></audio>`}${boutonIco("retirer", p.type === "photo" ? "Retirer cette photo" : "Retirer cette note vocale", `data-n="${i}"`)}</li>`).join("");
    $$("[data-g]", zone).forEach(b => b.onclick = () => { retirees.push(...gardees.splice(+b.dataset.g, 1)); lister(); });
    $$("[data-n]", zone).forEach(b => b.onclick = () => { nouvelles.splice(+b.dataset.n, 1); lister(); });
  };
  $("input[type=file]", zone).onchange = async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const blob = await Photo.preparer(f);
      if (!blob) return;
      nouvelles.push({ type: "photo", blob, url: URL.createObjectURL(blob), info: `${poids(f.size)} → ${poids(blob.size)} (${blob.type === "image/webp" ? "WebP" : "JPEG"})` });
      lister();
    } catch (err) { toast(err.message); }
  };
  const bouton = $("[data-voix]", zone);
  bouton.onclick = async () => {
    if (arreter) { arreter(); return; }
    try {
      arreter = await Voix.demarrer(s => { bouton.textContent = `Arrêter (${s} s)`; }, (blob, duree) => {
        arreter = null; bouton.textContent = "+ Note vocale";
        nouvelles.push({ type: "voix", blob, duree, url: URL.createObjectURL(blob), info: `${duree} s, ${poids(blob.size)}` });
        lister();
      });
    } catch (err) { toast("Micro indisponible, ou accès refusé."); }
  };
  lister();
  return {
    async arreter() { if (arreter) await arreter(); },
    async enregistrer(cle) {
      const ajoutees = [];
      for (const p of nouvelles) { const id = uid(); await Medias.ecrire(id, p.blob, cle); ajoutees.push({ id, type: p.type, duree: p.duree, mime: p.blob.type }); }
      for (const p of retirees) await Medias.supprimer(p.id);
      return [...gardees, ...ajoutees];
    }
  };
}

const htmlPieces = liste => (liste || []).length ? `<div class="medias">${liste.map(p => p.type === "photo" ? `<img data-media="${esc(p.id)}" alt="Photo jointe">` : `<audio controls data-media="${esc(p.id)}"></audio>`).join("")}</div>` : "";
async function afficherPieces(zone, cle) {
  for (const e of $$("[data-media]", zone)) {
    const b = await Medias.lire(e.dataset.media, cle);
    if (b) e.src = URL.createObjectURL(b);
  }
}
