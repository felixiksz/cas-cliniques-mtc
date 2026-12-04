# Cas cliniques (prototype)

Partage de cas cliniques pour un groupe de mentorat. À ce stade, c'est une maquette qui fonctionne :
un seul cas, inventé, sert d'exemple et tout reste dans le navigateur. Rien n'est en ligne, il n'y a pas de vrais comptes.

## Lancer

Dans le dossier du projet :

```powershell
python -m http.server 8794
```

Puis ouvrir http://localhost:8794. Un seul profil par appareil.

## La page d'un cas

À gauche (en haut sur téléphone), le genre, l'âge et les champs épinglés restent visibles. Dès deux séances, elles
s'affichent côte à côte, traitement en tête. Les épingles de l'auteur valent pour tous ; celles d'un lecteur, pour lui seul.

## Formulaires de saisie

Un formulaire lié à un groupe (mentorat) n'est proposé qu'à ses membres, qui peuvent tous le modifier. Un formulaire
personnel est ouvert à tous et modifiable par la seule personne qui le possède. La version d'origine peut être rétablie ;
les séances déjà saisies gardent leurs rubriques.

## Salons et accès

Le salon ouvert reçoit les cas ouverts à tout le monde ; chaque groupe a le sien. On crée un compte par un lien
d'invitation (30 jours, désactivable), puis un membre confirme l'accès. Tout membre peut inviter et confirmer, dans la
communauté comme dans ses groupes, sans limite de nombre. Qui a invité qui n'est affiché nulle part. Les invitations
sont fermées jusqu'à la base en ligne (`Invitations.ouvertes`).

## Menu, recherche, comparaison, contact

Menu : Cas, Syndromes, Formulaires (sous-menu : champs partagés), Membres (sous-menu : groupes, mon profil et mon style).
La loupe, la comparaison et l'enveloppe forment une petite barre discrète, fixée en bas à droite de toutes les pages.
La loupe cherche dans tout ce que le membre a le droit de voir ; l'enveloppe écrit à la développeuse, qui lit les messages
au même endroit, sans adresse publiée. Le comparateur a deux places par membre : « Comparer » sur un cas remplit la place
libre, sinon remplace le cas choisi depuis le plus longtemps. Version : 1.1 bêta (dans `index.html`).

## Recherche et filtres avancés

Sous la barre de la loupe, un volet replié (`js/recherche.js`) : correspondance (tous les mots, au moins un, expression
exacte), mots à exclure, une seule rubrique des cas, types de résultats ; puis salon, personne, date de dépôt, âge,
formulaire, commentaires, statut, genre, pièces jointes, mouvement et syndrome du diagnostic. Un critère sur les cas
limite les résultats aux cas et commentaires. Un cas protégé non ouvert ou un diagnostic encore masqué ne répond à aucun
critère qui porte dessus, et la page dit combien de cas sont ainsi écartés.

## Syndromes

La liste se filtre par cases à cocher (`js/facettes.js`) : catégorie, organe, substance et facteur en cause ; niveau, couche
et foyer pour l'origine externe ; canal, type de canal et vaisseau pour l'origine interne ou mixte. Les résultats sont
rangés sous ces deux origines (les fiches d'organe classées « syndromes externes » vont avec les externes). Les cases
viennent du classement des fiches ou de leur nom ; les facteurs que le nom ne dit pas sont listés dans
`outils/exporter_syndromes.py` (`FACTEURS_EN_PLUS`). Pas de filtres yīn/yáng ni vide/plénitude.
Les fiches des vaisseaux extraordinaires donnent leur point d'ouverture et leur point couplé, seule indication de
traitement des fiches. Chaque canal a trois fiches (principal, luò, tendineux). Le canal distinct n'est pas exporté pour l'instant (voir
`outils/exporter_syndromes.py`) ; quelques mécanismes des canaux principaux en citent encore le trajet.

## Apparence

Chaque membre choisit sa palette et ses caractères (`js/profil.js`) ; par défaut Encre et mandarine, Young Serif et Onest. Quinze palettes, dont quatre toujours sombres, tirées des planches de couleurs choisies pour le projet. Chacune peut être inversée (le fond prend la couleur vive).
Ce qui se clique a du relief (bordure et ombre dessous) ; ce qui informe est à plat. Les explications sont repliées derrière
des « ? ». Couleurs fixes pour les statuts ; pastilles des cinq mouvements. Les titres sont en Young Serif ou en Tomorrow,
au choix. Aucune des deux n'a les troisièmes tons du pinyin : `fonts/pinyin-titres.woff2` et `fonts/pinyin-tomorrow.woff2`
les ajoutent, assemblés avec leurs propres dessins. Les polices sont pour l'essai chargées depuis
Google Fonts : elles devront être copiées dans le projet avant la mise en ligne.

## Dossiers

| | |
|---|---|
| `js/` | l'application (aucune étape de construction) |
| `donnees/modeles.json` | les formulaires de saisie, leurs champs, la personne propriétaire et les groupes liés |
| `donnees/vaisseaux.json` | les fiches des vaisseaux extraordinaires |
| `donnees/syndromes.json` | produit par `python outils/exporter_syndromes.py` |
| `outils/` | export des syndromes depuis l'Assistant (lecture seule) |

`donnees/` et `outils/` contiennent du contenu tiré des cours : ils sont exclus de git et ne doivent jamais
aller dans un dépôt public. Ils ne sont donc sauvegardés que sur cet ordinateur.

Sans `donnees/modeles.json`, seul le formulaire « Saisie libre » est proposé.

## Base en ligne (en préparation)

Supabase, offre gratuite. Un projet gratuit est mis en pause après une semaine sans activité : `.github/workflows/eveil.yml`
y fait une lecture tous les deux jours, dans la table créée par `supabase/001_eveil.sql`. GitHub suspend les tâches
programmées d'un dépôt public resté 60 jours sans modification : il faut alors les réactiver dans l'onglet Actions.

## Pour la mise en ligne

- Base partagée avec comptes et cooptation à la place de `js/store.js` (offre gratuite envisagée). Les droits sur les
  formulaires devront être vérifiés par la base, et leur contenu ne plus être servi en fichier public.
- Données de santé : aucun nom, aucun métier, pas de bilan médical.
- Accord de leur auteur obtenu pour une partie des formulaires dans cette interface ; à vérifier pour les autres contenus de cours.
- Bouton « Partager ce cas » depuis l'Assistant.
