"use strict";
/* Chiffrement de bout en bout des messages privés. Chaque membre a une paire de clés ; la clé privée ne part vers la base
   que chiffrée avec son mot de passe, et reste sur l'appareil sous une forme que la page ne peut pas relire. Deux
   personnes obtiennent la même clé de message, chacune avec sa clé privée et la clé publique de l'autre : la base ne
   voit passer que des textes illisibles. Un mot de passe remplacé sans l'ancien fait perdre les anciens messages. */
const Coffre = {
  COURBE: { name: "ECDH", namedCurve: "P-256" },
  prive: null,
  publique: null,
  clairs: new Map(),                    // id d'un message -> son texte, le temps que la page reste ouverte
  _base: null,

  /* la clé de cet appareil */
  base() {
    return this._base || (this._base = new Promise((ok, ko) => {
      const r = indexedDB.open("cas-cliniques-cles", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("k");
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    }));
  },
  async tx(mode, f) {
    const db = await this.base();
    return new Promise((ok, ko) => { const t = db.transaction("k", mode), r = f(t.objectStore("k")); t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); });
  },
  /* cet appareil a-t-il encore à recevoir la clé ? */
  get aActiver() {
    const db = Store.db;
    return !!(Base.connecte && db.chiffrement && db.courrierActif && (!db.coffrePret || db.coffrePret !== (db.cles || {})[Store.moi]));
  },
  /* la clé de l'appareil est-elle là, et toujours celle que connaît la base ? */
  async pret() {
    const s = Base.session, voulue = (Store.db.cles || {})[Store.moi];
    if (!s || !voulue) return false;
    if (this.prive && this.publique === voulue) return true;
    const d = await this.tx("readonly", x => x.get(s.uid));
    if (!d || d.publique !== voulue) return false;
    this.prive = d.prive; this.publique = d.publique; this.clairs.clear();
    return true;
  },
  async garder(publique, pkcs8) {
    this.prive = await crypto.subtle.importKey("pkcs8", Secret.octets(pkcs8), this.COURBE, false, ["deriveKey"]);
    this.publique = publique; this.clairs.clear();
    await this.tx("readwrite", x => x.put({ publique, prive: this.prive }, Base.session.uid));
    const db = Store.db;
    db.coffrePret = publique; (db.cles = db.cles || {})[Store.moi] = publique; Store.sauver();
  },
  fermer(uid) {
    this.prive = null; this.publique = null; this.clairs.clear();
    if (Store.db) delete Store.db.coffrePret;
    if (uid) this.tx("readwrite", x => x.delete(uid)).catch(() => {});
  },

  /* la clé privée, chiffrée par un mot de passe */
  async boite(pkcs8, passe) { const sel = Secret.sel(); return { sel, ...(await Secret.chiffrer(await Secret.cle(passe, sel), pkcs8)) }; },
  async contenu(s, passe) {
    for (const boite of [s.coffre, s.coffre_avant].filter(Boolean)) {
      try { return { pkcs8: await Secret.dechiffrer(await Secret.cle(passe, boite.sel), boite), boite }; } catch (e) {}
    }
    return null;
  },
  ranger(publique, coffre, avant = null) { return Base.rpc("ranger_coffre", { publique, coffre, coffre_avant: avant }); },

  /* avec le mot de passe du compte : ouvre la clé, ou la crée la première fois. « perdu » : un autre mot de passe la ferme */
  async ouvrir(passe) {
    if (!Store.db.chiffrement) return "absent";
    const s = await Base.rpc("mon_coffre");
    if (!s) return this.creer(passe);
    const o = await this.contenu(s, passe);
    if (!o) return "perdu";
    await this.garder(s.publique, o.pkcs8);
    return "ouvert";
  },
  async creer(passe) {
    const paire = await crypto.subtle.generateKey(this.COURBE, true, ["deriveKey"]);
    const publique = Secret.b64(await crypto.subtle.exportKey("raw", paire.publicKey)), pkcs8 = Secret.b64(await crypto.subtle.exportKey("pkcs8", paire.privateKey));
    await this.ranger(publique, await this.boite(pkcs8, passe));
    await this.garder(publique, pkcs8);
    return "ouvert";
  },
  /* le mot de passe a été remplacé, mais la personne se souvient de l'ancien */
  async retrouver(ancien, passe) {
    const s = await Base.rpc("mon_coffre"), o = s && await this.contenu(s, ancien);
    if (!o) return "perdu";
    await this.ranger(s.publique, await this.boite(o.pkcs8, passe));
    await this.garder(s.publique, o.pkcs8);
    return "ouvert";
  },
  /* changer de mot de passe referme la même clé avec le nouveau. L'ancienne fermeture reste le temps que le compte
     change : interrompu à mi-chemin, rien n'est perdu. */
  async changerPasse(actuel, nouveau) {
    await Base.verifier(actuel);
    const s = Store.db.chiffrement ? await Base.rpc("mon_coffre") : null, o = s && await this.contenu(s, actuel);
    if (!o) return Base.changerMotDePasse(nouveau);
    const neuve = await this.boite(o.pkcs8, nouveau);
    await this.ranger(s.publique, neuve, o.boite);
    await Base.changerMotDePasse(nouveau);
    await this.ranger(s.publique, neuve).catch(() => {});
  },

  /* les messages */
  async partagee(autre) {
    const publique = await crypto.subtle.importKey("raw", Secret.octets(autre), this.COURBE, false, []);
    return crypto.subtle.deriveKey({ name: "ECDH", public: publique }, this.prive, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  },
  /* la clé publique d'une personne, redemandée au moment d'écrire */
  async cleDe(qui) {
    const l = await Base.rpc("cles_publiques"), m = Store.membre(qui), c = l.find(x => m ? x.membre === m.uid : x.developpeuse);
    return c ? c.publique : null;
  },
  async sceller(pour, texte) { return JSON.stringify({ v: 1, de: this.publique, a: pour, ...(await Secret.chiffrer(await this.partagee(pour), texte)) }); },
  async lire(messages) {
    for (const m of messages) {
      if (this.clairs.has(m.id)) continue;
      let b = null;
      try { b = JSON.parse(m.texte); } catch (e) {}
      if (!b || b.v !== 1 || !b.data) { this.clairs.set(m.id, { texte: m.texte, avant: true }); continue; }
      const autre = b.de === this.publique ? b.a : b.a === this.publique ? b.de : null;
      try { this.clairs.set(m.id, autre ? { texte: await Secret.dechiffrer(await this.partagee(autre), b) } : { perdu: true }); }
      catch (e) { this.clairs.set(m.id, { perdu: true }); }
    }
  },
  /* les messages que cette personne a envoyés avant le chiffrement sont rangés en clair : elle les remplace par leur version
     chiffrée. Elle seule peut le faire, pour les siens ; un échec n'empêche rien, on réessaiera à la prochaine visite. */
  async chiffrerAnciens(messages) {
    const mes = messages.filter(m => m.de === Store.moi && (this.clairs.get(m.id) || {}).avant && Store.membre(m.a));
    if (!mes.length || !this.prive) return;
    let cles;
    try { cles = await Base.rpc("cles_publiques"); } catch (e) { return; }
    for (const m of mes) {
      const c = cles.find(x => x.membre === Store.membre(m.a).uid), texte = m.texte;
      if (!c) continue;
      try {
        const scelle = await this.sceller(c.publique, texte);
        await Base.rpc("chiffrer_ancien_message", { m: m.id, message: scelle });
        m.texte = scelle; this.clairs.set(m.id, { texte });
      } catch (e) { return; }
    }
    Store.sauver();
  }
};
