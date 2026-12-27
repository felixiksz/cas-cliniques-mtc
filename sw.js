"use strict";
/* Ce qui fait du site une appli : elle s'ouvre sans réseau, et reçoit les PDF qu'on lui partage depuis le téléphone.
   Le réseau passe toujours en premier : une nouvelle version publiée s'affiche dès l'ouverture suivante. La base
   (Supabase) n'est jamais mise en réserve ici. L'adresse du site est partagée avec d'autres : on ne touche qu'à nos réserves. */
const RESERVE = "cas-cliniques-site", RECUS = "cas-cliniques-recus", POLICES = "cas-cliniques-polices";
const RACINE = new URL("./", self.location).href;

/* garde la page et tout ce qu'elle appelle, puis retire les fichiers des versions précédentes */
async function garder(reponse) {
  const c = await caches.open(RESERVE), html = await reponse.clone().text();
  const appelles = [...html.matchAll(/(?:src|href)="((?!https?:|#|data:)[^"]+)"/g)].map(m => new URL(m[1], RACINE).href);
  const utiles = new Set([RACINE, ...appelles]);
  await Promise.all(appelles.map(async u => { if (!await c.match(u)) { const r = await fetch(u, { cache: "no-cache" }); if (r.ok) await c.put(u, r); } }));
  await c.put(RACINE, reponse);
  for (const r of await c.keys()) if (!utiles.has(r.url) && /\?v=/.test(r.url)) await c.delete(r);
}

self.addEventListener("install", e => e.waitUntil((async () => {
  const r = await fetch(RACINE, { cache: "no-cache" });
  if (r.ok) await garder(r);
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

/* un PDF partagé depuis une autre appli : il attend sur l'appareil, le temps que la page le lise et l'efface */
async function recevoir(requete) {
  try {
    const fichiers = (await requete.formData()).getAll("pdf").filter(f => f && f.size);
    const c = await caches.open(RECUS);
    for (const k of await c.keys()) await c.delete(k);
    await Promise.all(fichiers.map((f, i) => c.put(`${RACINE}recu/${Date.now()}-${i}`, new Response(f))));
  } catch (x) { console.error(x); }
  return Response.redirect(`${RACINE}?partage=1`, 303);
}

async function page(e) {
  const reseau = fetch(e.request).then(r => { if (r.ok) e.waitUntil(garder(r.clone()).catch(() => {})); return r; });
  const attente = new Promise((_, ko) => setTimeout(ko, 5000));
  try { return await Promise.race([reseau, attente]); }
  catch (x) { return await caches.match(RACINE) || reseau; }
}
async function fichier(e) {
  const c = await caches.open(RESERVE), garde = await c.match(e.request);
  /* une adresse qui porte sa version ne change jamais */
  if (garde && /\?v=/.test(e.request.url)) return garde;
  try { const r = await fetch(e.request); if (r.ok && r.status === 200) e.waitUntil(c.put(e.request, r.clone())); return r; }
  catch (x) { if (garde) return garde; throw x; }
}
async function police(e) {
  const c = await caches.open(POLICES), garde = await c.match(e.request);
  const neuf = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
  if (garde) { e.waitUntil(neuf.catch(() => {})); return garde; }
  return neuf;
}

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method === "POST" && u.href === `${RACINE}partage`) return e.respondWith(recevoir(e.request));
  if (e.request.method !== "GET") return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(police(e));
  if (!u.href.startsWith(RACINE)) return;
  if (e.request.mode === "navigate") { if (u.pathname === new URL(RACINE).pathname || u.pathname.endsWith("/index.html")) e.respondWith(page(e)); return; }
  e.respondWith(fichier(e));
});

/* une notification : elle dit seulement qu'il y a du nouveau (supabase/functions/notifier) */
const ANNONCES = {
  message: ["Nouveau message", "Ouvre l'appli pour le lire.", () => "#/contact"],
  commentaire: ["Du nouveau sur un de tes cas", "Un membre a laissé un commentaire ou un avis.", cas => cas ? `#/cas/${cas}` : "#/cas"],
  essai: ["C'est un essai", "Les notifications marchent sur cet appareil.", () => "#/profil"]
};
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch (x) {}
  const [titre, corps, ou] = ANNONCES[d.genre] || ["Cas cliniques", "Il y a du nouveau.", () => "#/cas"];
  const cas = /^[A-Za-z0-9_-]{1,60}$/.test(d.cas || "") ? d.cas : "";
  e.waitUntil(self.registration.showNotification(titre, { body: corps, icon: "icone.png", badge: "icone-barre.png", lang: "fr", tag: d.genre || "nouveau", renotify: true, data: { aller: ou(cas) } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const aller = (e.notification.data || {}).aller || "#/cas";
  e.waitUntil((async () => {
    const page = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find(c => c.url.startsWith(RACINE));
    if (page) { page.postMessage({ aller }); await page.focus().catch(() => {}); }
    else await self.clients.openWindow(RACINE + aller);
  })());
});
