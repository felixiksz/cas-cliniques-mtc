"use strict";
/* Les formulaires de saisie : les consulter, et les modifier quand on en a le droit. */
const de = nom => nom === "Membre parti" ? "d'un ancien membre" : /^([aàâäeéèêëiîïoôöuùûüœæh]|y(?![aàâeéèêioôu]))/i.test(nom) ? `d'${nom}` : `de ${nom}`;
const nomsDuPartage = m => [...(m.avecGroupes || []).map(g => `groupe ${(Store.db.groupes.find(x => x.id === g) || { nom: "inconnu" }).nom}`), ...(m.avecMembres || []).map(id => Store.nom(id))];
const aQui = m => m.prive ? (m.auteur !== Store.moi ? `Formulaire ${de(Store.nom(m.auteur))}, partagé avec toi` : nomsDuPartage(m).length ? `Partagé avec : ${nomsDuPartage(m).join(", ")}` : "Privé : visible par toi seulement") : m.groupe ? `Groupe ${(Store.db.groupes.find(g => g.id === m.groupe) || { nom: "inconnu" }).nom}`
  : m.auteur ? `Formulaire ${de(Store.nom(m.auteur))}, ouvert à tous` : "Ouvert à tous";
const modification = m => m.modifiePar ? ` · modifié par ${Store.nom(m.modifiePar)} ${quand(m.date)}` : "";

function pageFormulaires(page) {
  page.innerHTML = `<h2>Formulaires de saisie ${bulle("Un formulaire lié à un groupe est réservé à ses membres, qui peuvent tous le modifier. Un formulaire privé n'est vu que par la personne qui l'a créé, et par celles avec qui elle le partage. Les autres sont ouverts à tous.")}</h2>` +
    Modeles.disponibles().map(m => `<div class="carte"><div class="rang entre ligne-form"><span><strong>${esc(m.nom)}</strong> ${bulle(esc(m.quand))}</span><span class="rang"><a class="bouton" href="#/formulaires/${m.id}">Voir</a>${Modeles.modifiable(m) ? lienIco("modifier", `Modifier ${m.nom}`, `#/formulaires/${m.id}/modifier`) : ""}${peutPartager(m) ? boutonIco("profil", `Choisir qui peut utiliser ${m.nom}`, `data-partager="${esc(m.id)}"`) : ""}</span></div>` +
      `<p class="meta">${esc(aQui(m))}${esc(modification(m))}</p></div>`).join("");
  $$("[data-partager]", page).forEach(b => b.onclick = async () => { if (await tenter(() => partagerFormulaire(Modeles.get(b.dataset.partager)))) pageFormulaires(page); });
}

/* le formulaire d'une personne se partage avec tout le monde, ou seulement avec des groupes et des personnes qu'elle choisit */
const peutPartager = m => Base.connecte && m.enLigne && m.auteur === Store.moi && !m.groupe;
async function partagerFormulaire(m) {
  const coche = oui => oui ? " checked" : "", groupes = Store.db.groupes.filter(g => (g.membres.includes(Store.moi) || g.createur === Store.moi) && !g.aCreer);
  const html = `<fieldset class="portee-form"><label class="case"><input type="radio" name="portee" value="tous"${coche(!m.prive)}> Tout le monde</label>` +
    `<label class="case"><input type="radio" name="portee" value="choix"${coche(m.prive)}> Seulement toi, et les groupes ou personnes cochés</label><div>` +
    `<p class="aide">Groupes</p>${groupes.map(g => `<label class="case"><input type="checkbox" name="groupe" value="${esc(g.id)}"${coche((m.avecGroupes || []).includes(g.id))}> ${esc(g.nom)}</label>`).join("") || `<p class="aide">Aucun groupe.</p>`}` +
    `<p class="aide">Personnes</p>${membresActifs().filter(x => x.id !== Store.moi).map(x => `<label class="case"><input type="checkbox" name="membre" value="${esc(x.id)}"${coche((m.avecMembres || []).includes(x.id))}> ${esc(x.nom)}</label>`).join("")}</div></fieldset>`;
  if (!await demander({ titre: `Qui peut utiliser « ${m.nom} » ?`, texte: "Les personnes cochées le voient et s'en servent pour leurs cas. Toi seule le modifies.", html, ok: "Enregistrer" })) return;
  const d = $("#dlg"), tous = d.querySelector("[name=portee]:checked").value === "tous";
  await Base.faire(() => Base.rpc("partager_formulaire", { f: m.id, tous,
    qui: tous ? [] : $$("[name=membre]:checked", d).map(x => Store.membre(x.value).uid), dans: tous ? [] : $$("[name=groupe]:checked", d).map(x => x.value) }));
  toast(tous ? "Ouvert à tous." : "Partage enregistré.");
}

/* le formulaire tel qu'il se présente à la saisie : ses cases peuvent s'essayer, rien n'est gardé */
const htmlApercu = (blocs, aides) => `<div class="apercu">${blocs.map(b => `<details class="carte" open><summary>${esc(b.nom)}${b.masquable ? ` <small>masquable</small>` : ""}</summary>` +
  `${b.champs.map(c => Champ.html(c in aides ? { ...Modeles.def(c), aide: aides[c] } : Modeles.def(c))).join("") || `<p class="aide">Aucun champ.</p>`}</details>`).join("")}</div>`;
const AVIS_APERCU = `<p class="aide">Aperçu de la saisie : tu peux essayer les champs, rien n'est enregistré.</p>`;

const enregistrerEnLigne = (id, version) => Base.faire(() => Base.table(`formulaires?id=eq.${encodeURIComponent(id)}`, "PATCH", { version }));

function pageUnFormulaire(page, id, modifier) {
  const origine = Modeles.origine(id), retour = `<p><a href="#/formulaires">‹ Formulaires</a></p>`;
  if (!origine || !Modeles.accede(origine)) { page.innerHTML = retour + `<p>Ce formulaire n'existe pas ou ne t'est pas ouvert.</p>`; return; }
  const m = Modeles.actuel(origine);
  if (!modifier || !Modeles.modifiable(origine)) {
    page.innerHTML = retour + `<div class="rang entre"><h2>${esc(m.nom)} ${bulle(esc(m.quand))}</h2>${Modeles.modifiable(origine) ? `<a class="bouton" href="#/formulaires/${m.id}/modifier">Modifier</a>` : ""}</div><p class="meta">${esc(aQui(m))}${esc(modification(m))}</p>` +
      AVIS_APERCU + htmlApercu(m.blocs, m.aides);
    return;
  }
  const etat = { nom: m.nom, quand: m.quand, blocs: Modeles.copie(m.blocs), aides: { ...m.aides } };
  const consigne = c => c in etat.aides ? etat.aides[c] : Modeles.def(c).aide;
  const garder = () => {
    etat.nom = $("[name=nom]", page).value.trim(); etat.quand = $("[name=quand]", page).value.trim();
    etat.blocs.forEach((b, i) => { b.nom = $(`[data-nom="${i}"]`, page).value.trim(); b.masquable = $(`[data-masque="${i}"]`, page).checked; });
    $$("[data-consigne]", page).forEach(t => { const c = t.dataset.consigne, v = t.value.trim(); if (v === Modeles.def(c).aide) delete etat.aides[c]; else etat.aides[c] = v; });
  };
  const fleches = (quoi, i, j, n, nom) => `<button type="button" data-a="${quoi}" data-i="${i}" data-j="${j}" data-sens="-1" aria-label="Monter ${esc(nom)}"${(quoi === "bloc" ? i : j) ? "" : " disabled"}>↑</button>` +
    `<button type="button" data-a="${quoi}" data-i="${i}" data-j="${j}" data-sens="1" aria-label="Descendre ${esc(nom)}"${(quoi === "bloc" ? i : j) < n - 1 ? "" : " disabled"}>↓</button>`;
  const rendre = () => {
    const ouverts = new Set($$("details[open]", page).map(d => d.dataset.champ));
    page.innerHTML = retour + `<h2>Modifier le formulaire ${bulle("Les séances déjà saisies gardent leurs rubriques.")}</h2><p class="meta">${esc(aQui(m))}${esc(modification(m))}</p>` +
      `<div class="carte"><label>Nom<input name="nom" value="${esc(etat.nom)}"></label><label>Quand l'utiliser<textarea name="quand" rows="2">${esc(etat.quand)}</textarea></label></div>` +
      etat.blocs.map((b, i) => `<div class="carte"><label>Rubrique<input data-nom="${i}" value="${esc(b.nom)}"></label>` +
        `<div class="rang"><label class="case"><input type="checkbox" data-masque="${i}"${b.masquable ? " checked" : ""}> Masquable</label><span class="rang pousse">${fleches("bloc", i, 0, etat.blocs.length, "la rubrique " + b.nom)}${boutonIco("supprimer", "Retirer la rubrique", `data-a="oterbloc" data-i="${i}"`, "danger")}</span></div>` +
        b.champs.map((c, j) => {
          const d = Modeles.def(c);
          return `<div class="ligne-champ"><div class="rang entre"><span>${Mouvements.champ(c)}<strong>${esc(d.nom)}</strong> <small>${TYPES[d.type]}</small></span><span class="rang">${fleches("champ", i, j, b.champs.length, d.nom)}${boutonIco("retirer", "Retirer le champ", `data-a="oter" data-i="${i}" data-j="${j}"`)}</span></div>` +
            `<details data-champ="${esc(c)}"${ouverts.has(c) ? " open" : ""}><summary>Aide à la saisie</summary><textarea data-consigne="${esc(c)}" rows="2" aria-label="Aide à la saisie : ${esc(d.nom)}">${esc(consigne(c))}</textarea></details></div>`;
        }).join("") + `<button type="button" class="ajout" data-a="ajouter" data-i="${i}">+ Ajouter un champ</button></div>`).join("") +
      `<p><button type="button" class="ajout" data-a="nouveaubloc">+ Ajouter une rubrique</button></p><p class="erreur"></p>` +
      `<div class="rang"><button type="button" class="principal" data-a="enregistrer">Enregistrer</button><button type="button" data-a="apercu">Aperçu</button><a class="bouton" href="#/formulaires">Annuler</a>${m.modifiePar ? `<button type="button" class="pousse" data-a="origine">Revenir à la version d'origine</button>` : ""}</div>`;
    $$("button[data-a]", page).forEach(bouton => bouton.onclick = () => agir(bouton.dataset));
  };
  const deplacer = (liste, i, sens) => { const [x] = liste.splice(i, 1); liste.splice(i + sens, 0, x); };
  /* ce que donnent les changements en cours, avant de les enregistrer */
  const apercevoir = () => {
    page.innerHTML = `<p><button type="button" id="reprendre">‹ Revenir à la modification</button></p><h2>${esc(etat.nom)} ${bulle(esc(etat.quand))}</h2>${AVIS_APERCU}${htmlApercu(etat.blocs, etat.aides)}`;
    $("#reprendre").onclick = rendre;
    window.scrollTo(0, 0);
  };
  const agir = async ({ a, i, j, sens }) => {
    garder();
    if (a === "apercu") return apercevoir();
    const b = etat.blocs[+i];
    if (a === "bloc") deplacer(etat.blocs, +i, +sens);
    else if (a === "champ") deplacer(b.champs, +j, +sens);
    else if (a === "oter") b.champs.splice(+j, 1);
    else if (a === "oterbloc") { if (b.champs.length && !await demander({ titre: "Retirer cette rubrique ?", texte: "Ses champs quittent le formulaire.", ok: "Retirer" })) return; etat.blocs.splice(+i, 1); }
    else if (a === "nouveaubloc") etat.blocs.push({ id: "b-" + uid(), nom: "Nouvelle rubrique", masquable: false, champs: [] });
    else if (a === "ajouter") { const c = await choisirChamp(new Set(etat.blocs.flatMap(x => x.champs))); if (!c) return; b.champs.push(c); }
    else if (a === "origine") {
      if (!await demander({ titre: "Revenir à la version d'origine ?", texte: "Toutes les modifications de ce formulaire seront annulées.", ok: "Revenir" })) return;
      delete (Store.db.formulaires || {})[id]; Store.sauver();
      if (origine.enLigne && !await tenter(() => enregistrerEnLigne(id, null))) return;
      pageUnFormulaire(page, id); return;
    } else if (a === "enregistrer") {
      const erreur = $(".erreur", page);
      if (!etat.nom || etat.blocs.some(x => !x.nom)) { erreur.textContent = "Le formulaire et chaque rubrique doivent avoir un nom."; return; }
      if (!etat.blocs.some(x => x.champs.length)) { erreur.textContent = "Le formulaire n'a aucun champ."; return; }
      const trouves = identifiants([etat.nom, etat.quand, ...etat.blocs.map(x => x.nom), ...Object.values(etat.aides)]);
      if (trouves.length) { erreur.textContent = "À retirer : " + trouves.join(", "); return; }
      if (origine.enLigne) {
        /* la définition des champs voyage avec le formulaire : les autres membres n'ont pas forcément ceux qu'on a créés ici */
        const champs = Object.fromEntries(etat.blocs.flatMap(x => x.champs).map(c => { const { id: _, signale, auteur, date, retire, ...d } = Modeles.def(c); return [c, d]; }));
        if (!await tenter(() => enregistrerEnLigne(id, { ...etat, champs }))) return;
      } else { (Store.db.formulaires = Store.db.formulaires || {})[id] = { ...etat, modifiePar: Store.moi, date: Date.now() }; Store.sauver(); }
      location.hash = "#/formulaires"; toast("Formulaire enregistré."); return;
    }
    rendre();
  };
  rendre();
}
