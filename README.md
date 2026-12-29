# Cas cliniques (prototype)

Partage de cas cliniques pour un groupe de mentorat. Comptes, invitations, groupes, messages et cas vivent dans une
base en ligne, les messages et les cas chiffrés sur l'appareil. Deux cas d'essai inventés (`js/essais.js`), l'un avec
« Suivi simple », l'autre avec « Cinq mouvements », apparaissent une fois ces formulaires disponibles ; ils restent sur
l'appareil. Chaque nouveau membre les a ; qui en supprime un le retire pour soi seulement (la liste suit le compte, dans
les données de l'utilisateur chez Supabase, sans table en plus) et peut le faire revenir depuis la visite guidée.

La visite guidée (`js/tuto.js`) se déroule sur les vrais écrans : chaque étape ouvre la page, met en lumière le bouton
ou la zone dont elle parle et l'explique, sans bloquer la page ; toucher ce qui est montré fait avancer. Proposée en
tête des cas tant qu'elle n'est ni terminée ni masquée, puis accessible par un lien en bas de cette page. Si un écran
change, vérifier les sélecteurs de ses étapes.

Chaque formulaire a un aperçu (« Voir ») tel qu'il se présente à la saisie ; rien n'y est enregistré.

## Cas en ligne

Après `supabase/007_cas.sql` (`js/partage.js`). Chaque cas a sa clé, remise chiffrée à chaque personne qui a le droit de
le voir ; titre, fiche, séances, commentaires, hypothèses, signalements, photos et notes vocales partent illisibles. La
base connaît seulement qui a déposé quoi, quand, à qui c'est ouvert, qui y a ajouté quelque chose et combien de pièces.
Les droits restent vérifiés par la base ; le chiffrement ajoute que même la base ne peut pas lire.

- Une personne qui vient d'entrer (ou d'être ajoutée à un groupe) reçoit les clés dès qu'une personne qui les détient
  ouvre le site ; d'ici là les cas sont annoncés comme « en attente de leur clé ».
- Un mot de passe oublié ne fait pas perdre les cas que d'autres peuvent ouvrir : ils lui remettent les clés. Un cas
  que personne d'autre ne détient serait perdu.
- Les cas déjà saisis sur un appareil n'en sortent pas tout seuls : leur auteur a un bouton « Mettre en ligne ».
- Un cas protégé par mot de passe le reste : le mot de passe protège la clé de son contenu.
- Dans le navigateur ne sont gardées que les formes chiffrées (texte dans la mémoire du navigateur, limitée à quelques
  mégaoctets : à déplacer avant d'avoir des centaines de cas).
- Les pièces vont dans le stockage de Supabase (1 Go gratuit, 5 Mo par pièce) ; voir « Archivage et place ».

## Lancer

Dans le dossier du projet :

```powershell
python -m http.server 8794
```

Puis ouvrir http://localhost:8794. Un seul profil par appareil.

## L'appli

Le site s'installe sur l'écran d'accueil (`manifest.webmanifest`, `sw.js`, `js/appli.js`) et s'ouvre sans réseau. Le réseau
passe toujours en premier : publier suffit, rien à réinstaller. À chaque publication, changer le `?v=` de tous les fichiers
dans `index.html`, sinon l'ancienne version reste en réserve sur les appareils.

## Notifications

Facultatives, réglées dans « Mon profil » (`js/notifications.js`) : un message, un commentaire ou un avis sur un de ses cas.
Mise en route, une fois : exécuter `supabase/014_notifications.sql`, puis créer dans *Edge Functions* la fonction `notifier`
avec `supabase/functions/notifier/index.ts`, vérification du JWT coupée (Supabase lui donne une adresse au hasard, `smooth-handler` ici : si la fonction est recréée, adapter `Notifs.adresse`). Elle crée sa paire de clés elle-même. La base met
en attente « telle personne, tel genre » ; l'appareil qui vient d'écrire réveille la fonction, qui envoie. Aucun texte ni nom
n'y passe. `sw.js` affiche la notification et ouvre la bonne page.

## Importer d'Itiaki

`js/itiaki.js` lit les séances exportées en PDF, sur l'appareil, avec pdf.js (`pdfjs/`, copie de la version 4.10.38). Il
s'appuie sur la mise en page : couleurs, tailles et colonnes. Si Itiaki change la sienne, c'est là qu'il faut regarder.
Noms de la personne et du praticien, et dates, ne sont pas repris ; seuls restent les délais entre séances. Un champ
qu'aucun champ du site ne recouvre garde son intitulé (identifiant `it-…`) et voyage avec le cas. Les correspondances
sont dans `Itiaki.VERS`. Sur Android, l'appli installée reçoit aussi les PDF par « Partager ».

Le PDF est comparé aux formulaires du site ; s'il manque des champs au plus proche, `Itiaki.dessiner` en propose un nouveau
d'après le PDF (`supabase/013_creer_formulaires.sql`). Ces formulaires ont un identifiant en `i-…` : leur auteur peut les
supprimer, et ils ne redéfinissent jamais un champ que le site a déjà.

Ne jamais mettre de PDF d'Itiaki dans ce dépôt : il est public.

## La page d'un cas

À gauche (en haut sur téléphone, replié sur une ligne), le genre, l'âge et les champs épinglés restent à portée. Dès
deux séances, la vue « Évolution » donne chaque champ séance par séance, traitement en tête : un long tableau, une
colonne par séance, de la plus ancienne à gauche à la plus récente à droite, qui glisse de côté ;
son auteur corrige une case sur place (`Case`, dans `js/suivi.js`), et chacun masque de sa vue les
champs qu'il veut (`Caches`) ou replie (`Replis`), choix gardés sur l'appareil. L'auteur surligne les améliorations et les aggravations (`Marques`, dans
`js/champs.js`), pour tous ceux qui lisent le cas ; l'en-tête de chaque séance les compte, et prend la couleur
de l'avis global (`Bilan`, `s.bilan` de 2 à -2, par rapport à la séance précédente). Les épingles de l'auteur valent pour tous ; celles d'un lecteur, pour lui seul.

L'auteur peut dupliquer une séance : la nouvelle s'ouvre remplie comme elle, à corriger ; photos et vocaux restent à leur date.

## Formulaires de saisie

Un formulaire lié à un groupe (mentorat) n'est proposé qu'à ses membres, qui peuvent tous le modifier. Un formulaire
personnel est ouvert à tous et modifiable par la seule personne qui le possède ; un formulaire privé n'est vu et modifié
que par elle. La version d'origine peut être rétablie ; les séances déjà saisies gardent leurs rubriques, y compris pour
qui lit un cas rempli avec un formulaire privé.

## Salons et accès

Le salon ouvert reçoit les cas ouverts à tout le monde ; chaque groupe a le sien. Les membres d'un groupe se déplient en
tête de son salon et sur la page Groupes, et la page Membres montre sous chaque nom ses groupes ; chacun ne voit que ce
qui concerne les groupes dont il fait partie. On crée un compte par un lien
d'invitation (30 jours, désactivable), puis un membre confirme l'accès. Tout membre peut inviter et confirmer, dans la
communauté comme dans ses groupes, sans limite de nombre. On entre dans un groupe par son lien ; qui l'a créé peut
aussi y ajouter directement un membre confirmé, en retirer quelqu'un, le renommer ou le supprimer (supprimer un groupe
dans la base emporte les formulaires qui lui sont liés ; le site cache le bouton tant qu'il en reste). Qui a invité qui
n'est affiché nulle part. Refuser un compte qui n'attend rien d'autre le supprime.

## Menu, recherche, comparaison, contact

Menu : Cas, Formulaires (sous-menu : champs partagés), Membres (sous-menu : groupes, et une icône pour mon profil et l'affichage).
La loupe, la comparaison, l'enveloppe et un dé (le jeu Connections MTC, dans un nouvel onglet) forment une petite barre
discrète, fixée en bas à droite de toutes les pages.
La loupe cherche dans tout ce que le membre a le droit de voir (pas dans les messages). L'enveloppe réunit les messages
privés entre membres, sans qu'aucune adresse soit montrée ; on écrit aussi depuis la page Membres. Un compte en attente ne
peut écrire qu'à la développeuse. Chacun efface de son côté. Les notifications, facultatives,
ne disent que « nouveau message » (voir plus bas). Le
comparateur a deux places par membre : « Comparer » sur un cas remplit la place libre, sinon remplace le cas choisi depuis
le plus longtemps. Version : 1.2 (dans `index.html`).

## Messages chiffrés

Les messages sont chiffrés de bout en bout (`js/coffre.js`, après `supabase/006_chiffrement.sql`). Chaque membre a une
paire de clés ; la clé privée n'est rangée dans la base que chiffrée avec son mot de passe, et reste sur l'appareil sous
une forme que la page ne peut pas relire. La clé se crée ou s'ouvre à la connexion ; un appareil déjà connecté demande le
mot de passe une fois. La base n'accepte plus de message en clair. Changer son mot de passe (en donnant l'actuel) garde
les messages ; un mot de passe remplacé sans l'ancien les rend illisibles, ce que la page rappelle là où on le choisit.

Limites : ceux qui écrivent à qui, et quand, restent visibles dans la base ; les messages envoyés avant le chiffrement y
restent lisibles ; et le chiffrement protège contre la lecture de la base, pas contre qui modifierait le code du site
ou remplacerait une clé publique.

## Recherche et filtres avancés

Sous la barre de la loupe, un volet replié (`js/recherche.js`) : correspondance (tous les mots, au moins un, expression
exacte), mots à exclure, une seule rubrique des cas, types de résultats ; puis salon, personne, date de dépôt, âge,
formulaire, commentaires, statut, genre, pièces jointes. Un critère sur les cas
limite les résultats aux cas et commentaires. Un cas protégé non ouvert ne répond à aucun
critère qui porte sur son contenu, et la page dit combien de cas sont ainsi écartés.

Chaque résultat montre les passages trouvés (trois au plus), et chacun mène à son endroit : les mots y sont surlignés en
jaune fluo, quelle que soit la palette (`Surligne`, dans `js/recherche.js`). La recherche d'un salon fait de même.

## Lecture bionique

Réglage de « Affichage », propre à chacun : le début de chaque mot du texte qu'on lit passe en gras (`Bionique`, dans
`js/profil.js`). Les titres, les repères, les boutons et les cases de saisie ne changent pas.

## Boutons et icônes

Les boutons n'ont qu'un contour ; seule l'action principale est en aplat. Les actions répétées sont des icônes dessinées
dans `js/outils.js` (`ICONES`), nommées au survol et expliquées derrière un « ? ». Sur un champ, l'icône de commentaire
est pâle tant qu'il n'y en a pas ; ensuite elle porte leur nombre, et un appui les montre sur place.

## Archivage et place

L'auteur archive un cas dans un seul fichier HTML (`js/archive.js`) : textes, photos et notes vocales, imprimable en PDF
(sans les sons). Il peut ensuite retirer de la plateforme les pièces contenues dans le fichier ; les textes restent.

Dans la base (`js/place.js`, après `supabase/008_champs_place.sql`) : les textes restent ; une jauge sur « Mon profil »
montre la place occupée ; à 70 %, les auteurs des cas clos ou inactifs depuis 12 mois voient un préavis sur le site et
ont 60 jours pour archiver ; passé ce délai, la développeuse peut effacer leurs photos et vocaux d'un bouton, en
commençant par les plus anciens, seulement jusqu'à repasser sous 70 %. Rien ne s'efface sans ce geste, et la base
n'autorise que ces pièces-là. La règle est annoncée à l'inscription. Les préavis se posent quand un membre ouvre le
site ; il n'y a pas d'e-mail. Le statut d'un cas étant chiffré, l'appareil de son auteur indique à la base s'il est clos.

## Champs partagés

Après `supabase/008_champs_place.sql`, les champs créés par les membres sont enregistrés dans la base (en clair : ce ne
sont que des intitulés). Chacun corrige ou retire les siens ; tout membre peut signaler celui d'un autre. Les champs
déjà créés sur un appareil partent à la visite suivante.

## Diagnostic masqué

L'auteur peut cocher « Masquer diagnostic et traitement » : chaque lecteur propose son hypothèse avant de les voir. Les cas
d'essai se comportent ainsi même pour qui les a sous son profil, avec un bouton « Masquer à nouveau ».

Il n'y a pas de module de syndromes : le diagnostic s'écrit dans les champs des formulaires.

## Apparence

L'icône du site (`icone.png`, celle de l'onglet et de l'écran d'accueil d'un téléphone) est une radiographie de cage
thoracique, recadrée d'une image fournie par la développeuse. C'est une image plutôt qu'un émoji, pour qu'elle soit la
même sur tous les appareils.

Chaque membre choisit sa palette et ses caractères (`js/profil.js`) ; par défaut Indigo et orange vif, inversé, avec Young Serif et Onest (qui n'a rien choisi suit ce défaut). Quinze palettes, dont quatre toujours sombres, tirées des planches de couleurs choisies pour le projet. Chacune peut être inversée (le fond prend la couleur vive).
Ce qui informe est à plat. Les explications sont repliées derrière
des « ? ». Couleurs fixes pour les statuts ; pastilles des cinq mouvements. Les titres sont en Young Serif ou en Tomorrow,
au choix. Aucune des deux n'a les troisièmes tons du pinyin : `fonts/pinyin-titres.woff2` et `fonts/pinyin-tomorrow.woff2`
les ajoutent, assemblés avec leurs propres dessins. Les polices sont pour l'essai chargées depuis
Google Fonts : elles devront être copiées dans le projet avant la mise en ligne.

## Dossiers

| | |
|---|---|
| `js/` | l'application (aucune étape de construction) |
| `donnees/modeles.json` | les formulaires de saisie, leurs champs, la personne propriétaire et les groupes liés |
| `outils/` | fabrication des polices d'appoint du pinyin |

`donnees/` et `outils/` contiennent du contenu tiré des cours : ils sont exclus de git et ne doivent jamais
aller dans un dépôt public. Ils ne sont donc sauvegardés que sur cet ordinateur.

Sans `donnees/modeles.json`, seul le formulaire « Saisie libre » est proposé.

## Publier

Dans `index.html`, les feuilles de style et les scripts portent un repère `?v=…` : le changer avant chaque publication,
sinon un navigateur peut garder d'anciens fichiers avec la nouvelle page.

## Base en ligne

Supabase, offre gratuite. `js/base.js` lui parle par de simples requêtes, avec l'adresse du projet et sa clé
« publishable », faites pour être publiques. Les droits sont vérifiés par la base (`supabase/002_comptes_groupes.sql`) ;
la clé secrète et le mot de passe de la base n'ont rien à faire dans ce projet.

Mise en route, une fois : dans Supabase, *Authentication*, fournisseur *Email*, couper « Confirm email » (l'envoi
d'e-mails gratuit n'écrit qu'à l'équipe du projet) ; puis exécuter `002_comptes_groupes.sql` dans le SQL Editor. Le
résultat affiche le lien qui crée le premier compte, celui de la développeuse. Tant que ce compte n'existe pas, le site
fonctionne comme avant ; ensuite on n'y entre plus sans se connecter.

Conséquences : les adresses e-mail ne sont pas vérifiées (l'entrée se joue à l'invitation puis à la confirmation) ; un
mot de passe oublié se remplace à la main. Chaque champ de mot de passe a un œil pour vérifier ce qu'on écrit.

« Mot de passe oublié ? » (après avoir exécuté `supabase/004_mot_de_passe.sql`) : la personne saisit son adresse, la
développeuse trouve la demande derrière l'enveloppe, avec la commande à coller dans le SQL Editor et un e-mail prêt à
envoyer. Le site n'a lui-même aucun droit de changer le mot de passe de quelqu'un, et n'affiche aucune adresse de la
développeuse. Pour son propre compte, ou sans demande, `supabase/mot_de_passe_oublie.sql` fait la même chose.

La page s'affiche d'abord avec ce que l'appareil sait déjà, sans attendre la base ; quand celle-ci répond, la page n'est
redessinée que si quelque chose a changé et qu'on ne s'en est pas encore servi.

Formulaires : `supabase/003_formulaires.sql` crée leur table (lecture par les membres, ou par ceux du groupe ;
modification par l'auteur, ou par le groupe). Leur contenu n'est pas dans le dépôt : sur l'ordinateur qui a
`donnees/`, `python donnees/mettre_en_ligne.py` écrit `donnees/mes_formulaires.sql`, à coller dans le SQL Editor. En
nommant des formulaires de groupe, le texte crée aussi le groupe en ligne et y joint `008_champs_place.sql` ; pour des
formulaires privés (`python donnees/mettre_en_ligne.py m2 m3 m4`), il y joint `009_prives_ajouts.sql`, qui apporte aussi
l'ajout de membres par la personne qui a créé un groupe.

La développeuse, connectée sur l'appareil qui a `donnees/modeles.json`, peut créer en ligne le groupe lié à des
formulaires (page Groupes). Les messages demandent `supabase/005_messages.sql`, puis `006_chiffrement.sql` ; les cas,
`007_cas.sql`.

Un projet gratuit est mis en pause après une semaine sans activité : `.github/workflows/eveil.yml` y fait une lecture
tous les deux jours, dans la table créée par `supabase/001_eveil.sql`. GitHub suspend les tâches programmées d'un dépôt
public resté 60 jours sans modification : il faut alors les réactiver dans l'onglet Actions.

## Pour la mise en ligne

- Avant de vrais cas : confirmation juridique sur l'hébergement de données de santé (HDS).
- Données de santé : aucun nom, aucun métier, pas de bilan médical.
- Accord de leur auteur obtenu pour une partie des formulaires dans cette interface ; à vérifier pour les autres contenus de cours.
- Bouton « Partager ce cas » depuis l'Assistant.
