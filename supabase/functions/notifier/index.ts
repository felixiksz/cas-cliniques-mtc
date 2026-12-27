// Envoie les notifications qui attendent dans la base (supabase/014_notifications.sql).
// Dans Supabase : Edge Functions, nouvelle fonction nommée « notifier », coller tout, Deploy ; puis, dans ses réglages, couper
// la vérification du JWT. Rien d'autre à régler : la fonction crée elle-même sa paire de clés la première fois.
//
// GET rend la clé publique, dont l'appareil a besoin pour s'abonner. POST vide la file d'attente. N'importe qui peut frapper à
// la porte : il n'y a rien à lire, et rien ne part qui n'ait été mis en attente par la base.

const SITE = "https://felixiksz.github.io/cas-cliniques-mtc/";
const URL_BASE = Deno.env.get("SUPABASE_URL")!;
function cleSecrete(): string {
  try { const c = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); const v = c.default || Object.values(c)[0]; if (v) return v as string; } catch (_) { /* ancien projet */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const SECRET = cleSecrete();

async function base(chemin: string, corps?: unknown, prefer?: string) {
  const r = await fetch(`${URL_BASE}/rest/v1/${chemin}`, {
    method: corps === undefined ? "GET" : "POST", body: corps === undefined ? undefined : JSON.stringify(corps),
    // les nouvelles clés ne sont pas des JWT : elles ne vont que dans « apikey »
    headers: { apikey: SECRET, "Content-Type": "application/json", ...(SECRET.startsWith("sb_") ? {} : { Authorization: `Bearer ${SECRET}` }), ...(prefer ? { Prefer: prefer } : {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`base ${r.status} ${chemin.split("?")[0]}`);
  return t ? JSON.parse(t) : null;
}

const texte = new TextEncoder();
const b64 = (o: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(o as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const octets = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const coller = (...l: Uint8Array[]) => { const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };

type Cle = { publique: string; privee: JsonWebKey };
const lireCle = async (): Promise<Cle | undefined> => (await base("push_cle?select=publique,privee&id=eq.1"))[0];
let gardee: Cle | undefined;
async function laCle(): Promise<Cle> {
  if (gardee) return gardee;
  let c = await lireCle();
  if (!c) {
    const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    // deux appels en même temps : le premier l'emporte, et les deux relisent
    await base("push_cle", { id: 1, publique: b64(await crypto.subtle.exportKey("raw", p.publicKey)), privee: await crypto.subtle.exportKey("jwk", p.privateKey) }, "resolution=ignore-duplicates,return=minimal");
    c = await lireCle();
  }
  return gardee = c!;
}

// la signature qui dit au service de notifications d'où vient l'envoi (RFC 8292)
async function signer(cle: Cle, adresse: string) {
  const k = await crypto.subtle.importKey("jwk", cle.privee, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const j = (o: unknown) => b64(texte.encode(JSON.stringify(o)));
  const t = `${j({ typ: "JWT", alg: "ES256" })}.${j({ aud: new URL(adresse).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })}`;
  return `vapid t=${t}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, texte.encode(t)))}, k=${cle.publique}`;
}

// le contenu, chiffré pour l'appareil seul : le service qui le transporte ne peut pas le lire (RFC 8291)
async function chiffrer(p256dh: string, secret: string, clair: string) {
  const leur = octets(p256dh), sel = crypto.getRandomValues(new Uint8Array(16));
  const p = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const mien = new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey));
  const commun = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", leur, { name: "ECDH", namedCurve: "P-256" }, false, []) }, p.privateKey, 256);
  const hkdf = async (ikm: ArrayBuffer, salt: Uint8Array, info: Uint8Array, n: number) =>
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8);
  const ikm = await hkdf(commun, octets(secret), coller(texte.encode("WebPush: info\0"), leur, mien), 32);
  const cek = await crypto.subtle.importKey("raw", await hkdf(ikm, sel, texte.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = new Uint8Array(await hkdf(ikm, sel, texte.encode("Content-Encoding: nonce\0"), 12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cek, coller(texte.encode(clair), new Uint8Array([2]))));
  return coller(sel, new Uint8Array([0, 0, 16, 0, mien.length]), mien, data);
}

type Envoi = { adresse: string; p256dh: string; secret: string; genre: string; cas: string | null };
async function envoyer(cle: Cle, e: Envoi) {
  const r = await fetch(e.adresse, {
    method: "POST", body: await chiffrer(e.p256dh, e.secret, JSON.stringify({ genre: e.genre, cas: e.cas || undefined })),
    headers: { Authorization: await signer(cle, e.adresse), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal" },
  });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) await base("rpc/push_retirer", { ou: e.adresse });
  else if (!r.ok) console.error(`envoi refusé : ${r.status} par ${new URL(e.adresse).host}`);
  return r.ok;
}

const ENTETES = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: ENTETES });
  try {
    const cle = await laCle();
    if (req.method === "GET") return Response.json({ publique: cle.publique }, { headers: ENTETES });
    const liste: Envoi[] = await base("rpc/push_prendre", {});
    await Promise.allSettled(liste.map((e) => envoyer(cle, e)));
    return Response.json({ ok: true }, { headers: ENTETES });
  } catch (x) {
    console.error(x);
    return Response.json({ ok: false }, { status: 500, headers: ENTETES });
  }
});
