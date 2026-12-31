"use strict";
/* Ce qui a changé à chaque version, la plus récente en premier. Le numéro affiché en haut du site est celui de la première
   ligne : à chaque publication, on ajoute une ligne ici (numéro suivant, date, changements) et rien d'autre à modifier. */
const VERSIONS = [
  { n: "1.31", date: "2026-12-31", notes: [
    "La jauge des photos et notes vocales parle de « stockage » au lieu de « place »."
  ] },
  { n: "1.30", date: "2026-12-29", notes: [
    "Sous « Qui peut voir ce cas », le choix « Moi seulement » dépose un cas privé : il n'apparaît que dans « Mes cas », avec l'étiquette « Privé ».",
    "Correction : la préparation automatique d'un lien d'invitation n'est tentée qu'une fois par visite, pour ne pas tourner en boucle."
  ] },
  { n: "1.29", date: "2026-12-29", notes: [
    "« Nouveau lien » crée un lien d'invitation valable un mois à chaque demande, sans couper ceux que tu as déjà envoyés ; seul « Désactiver » coupe un lien.",
    "Le petit mot d'invitation à partager l'outil est écrit de façon inclusive."
  ] },
  { n: "1.28", date: "2026-12-29", notes: [
    "Le lien d'invitation se renouvelle avant son échéance : un nouveau est préparé quand il reste moins de 15 jours, sans couper celui que tu as déjà envoyé. Quiconque reçoit le lien affiché dispose donc de 15 jours au moins.",
    "Le petit mot d'invitation à partager l'outil est raccourci."
  ] },
  { n: "1.27", date: "2026-12-29", notes: [
    "Ton lien d'invitation se renouvelle tout seul quand il arrive à échéance ; un bouton « Nouveau lien » permet aussi d'en créer un autre quand tu veux (l'ancien cesse alors de fonctionner).",
    "Après un commentaire, un cas déposé ou une demande d'entrée dans un groupe, un petit mot t'invite à partager l'outil autour de toi (au plus une fois par semaine)."
  ] },
  { n: "1.26", date: "2026-12-29", notes: [
    "Le titre du cas d'essai est reformulé : « en cas de stress » au lieu de « sous tension »."
  ] },
  { n: "1.25", date: "2026-12-29", notes: [
    "Une annonce en haut des cas présente l'appli installable (iPhone et iPad compris) et les notifications ; elle disparaît dès qu'on la ferme."
  ] },
  { n: "1.24", date: "2026-12-29", notes: [
    "Quand tu rouvres un cas où des commentaires sont arrivés depuis ta dernière visite, la page défile jusqu'au premier d'entre eux, marqué « nouveau »."
  ] },
  { n: "1.23", date: "2026-12-29", notes: [
    "Les notifications appellent la bonne adresse de la fonction d'envoi."
  ] },
  { n: "1.22", date: "2026-12-29", notes: [
    "Quand la mémoire du navigateur est pleine, le site s'ouvre et affiche quand même tes cas, ceux créés depuis un autre appareil compris : tout se charge depuis la base, et un message le signale."
  ] },
  { n: "1.21", date: "2026-12-27", notes: [
    "Notifications, même quand l'appli est fermée : pour un message privé, et pour un commentaire ou un avis sur un de tes cas. Elles sont éteintes au départ ; chacun les règle dans « Mon profil », appareil par appareil. Elles ne montrent ni nom, ni titre, ni texte."
  ] },
  { n: "1.20", date: "2026-12-26", notes: [
    "En haut de chaque séance, dans « Évolution », une barre verte et orangée compte les améliorations et les aggravations surlignées.",
    "« Avis global » : dans tes cas, à partir de la séance 2, choisis un niveau entre « Beaucoup mieux » et « Beaucoup moins bien » par rapport à la séance précédente. L'en-tête de la séance prend sa couleur, pour toutes les personnes qui ouvrent le cas."
  ] },
  { n: "1.19", date: "2026-12-26", notes: [
    "Dans « Évolution », toucher le nom d'un champ ou d'une rubrique le replie : il n'en reste que le nom, qu'on touche à nouveau pour rouvrir. Un champ replié montre encore ses améliorations et ses aggravations. « Tout replier » et « Tout déplier » sont au-dessus du tableau."
  ] },
  { n: "1.18", date: "2026-12-26", notes: [
    "Surligneur dans « Évolution » : dans tes cas, le feutre d'une case marque en vert ce qui s'améliore, en orangé ce qui s'aggrave, phrase par phrase ou toute la case. Les couleurs se voient aussi dans « Séance par séance », les informations épinglées, la comparaison et l'archive, par toutes les personnes qui ouvrent le cas."
  ] },
  { n: "1.17", date: "2026-12-26", notes: [
    "Dans « Évolution », l'œil barré à côté d'un champ ou d'une rubrique le masque, pour mieux regarder le reste. « Champs affichés », au-dessus du tableau, permet de choisir d'un coup et de tout faire revenir. Ce choix ne change que ta vue, sur ton appareil."
  ] },
  { n: "1.16", date: "2026-12-26", notes: [
    "Dans « Évolution », le crayon d'une case permet de la corriger ou de la remplir sans quitter le tableau. Le crayon en haut d'une colonne ouvre toujours la séance entière."
  ] },
  { n: "1.15", date: "2026-12-26", notes: [
    "« Évolution » devient un long tableau, aussi sur téléphone : une colonne par séance, de la plus ancienne à gauche à la plus récente à droite. Il glisse de côté, et les numéros des séances restent en haut.",
    "Le diagnostic de chaque séance ouvre le tableau, suivi du traitement."
  ] },
  { n: "1.14", date: "2026-12-26", notes: [
    "Import d'Itiaki : le site choisit le formulaire qui ressemble le plus au PDF. S'il lui manque des champs, il propose de créer un formulaire d'après le PDF, avec ses rubriques et ses champs, à relire avant de l'enregistrer.",
    "Genre : « Femme trans » et « Homme trans » s'ajoutent aux choix. Quand le genre n'est pas précisé, un cas affiche seulement la tranche d'âge.",
    "Un formulaire créé ainsi est privé au départ ; tu choisis qui peut l'utiliser. Tu peux le modifier, le compléter à un prochain import ou le supprimer."
  ] },
  { n: "1.13", date: "2026-12-26", notes: [
    "Import d'Itiaki : la douleur, les sensations, la transpiration, « Autre » (observations) et « Ce patient m'apprend » vont dans les champs correspondants de « Suivi simple » ; les allergies et le motif de chaque séance se rangent dans la bonne rubrique."
  ] },
  { n: "1.12", date: "2026-12-26", notes: [
    "Le site s'installe comme une appli, avec son icône sur l'écran d'accueil : « Installer l'appli », en bas de la page des cas. Elle s'ouvre aussi sans réseau.",
    "Importer des séances exportées d'Itiaki en PDF, une ou plusieurs à la fois, dans un nouveau cas ou à la suite d'un cas. Les PDF sont lus sur ton appareil, sans être envoyés ni gardés ; le nom de la personne, celui du praticien et les dates ne sont pas repris.",
    "Sur Android, avec l'appli installée : « Partager » un PDF, puis « Cas cliniques »."
  ] },
  { n: "1.11", date: "2026-12-06", notes: [
    "Un champ que tu crées peut rester à toi seule, ou n'être ouvert qu'aux personnes et aux groupes que tu choisis, comme un formulaire.",
    "Dans « Champs », le filtre d'accès devient : Tous, Ouverts à tout le monde, Privés. Dessous, des pastilles de couleur, une par personne ou par groupe, montrent les champs auxquels cette personne ou ce groupe a accès.",
    "Tu peux modifier les champs que tu as créés, y compris ceux de tes formulaires en ligne. Pour les autres, « Proposer une modification » envoie ton idée en message privé chiffré à la personne qui en est à l'origine. Même chose pour les formulaires d'une autre personne.",
    "Les listes (champs, formulaires, membres) s'affichent au choix en détaillé, compact ou mosaïque ; les champs ont aussi un tableau. Le choix est retenu sur chaque appareil."
  ] },
  { n: "1.10", date: "2026-12-06", notes: [
    "« Champs partagés » devient « Champs » : tous les champs des formulaires qui te sont ouverts, avec un filtre « Tous », « Ouverts à tous » ou « Privés ».",
    "Chaque champ indique les formulaires qui le contiennent, et signale s'il appartient à un formulaire privé."
  ] },
  { n: "1.9", date: "2026-12-06", notes: [
    "Le numéro de version, en haut, se met à jour tout seul ; en le touchant, tu vois ce qui a changé à chaque version.",
    "Dans la modification d'un formulaire, les champs se déplacent en les faisant glisser par leur poignée (les flèches restent disponibles)."
  ] },
  { n: "1.8", date: "2026-12-06", notes: [
    "« Champs partagés » montre aussi les champs des formulaires ouverts à tous, avec le nom des formulaires qui les contiennent.",
    "La recherche trouve ces champs."
  ] },
  { n: "1.7", date: "2026-12-06", notes: [
    "Sur la page Membres, les groupes de chaque personne s'affichent en petit, à droite de son nom.",
    "À l'inscription et dans « Mon profil », il est précisé que les noms de famille ne sont pas dévoilés pour des raisons de sécurité."
  ] },
  { n: "1.6", date: "2026-12-06", notes: [
    "Les messages envoyés avant le chiffrement sont chiffrés à leur tour, par leur auteur, dès qu'il ouvre « Messages »."
  ] },
  { n: "1.5", date: "2026-12-06", notes: [
    "Chaque formulaire peut être partagé avec tout le monde, ou seulement avec les groupes et les personnes que tu choisis.",
    "Les boutons d'un formulaire restent à droite de son titre, même sur téléphone.",
    "Textes relus et corrigés dans tout le site ; formulaires de saisie corrigés."
  ] },
  { n: "1.4", date: "2026-12-05", notes: [
    "Toucher un commentaire mène au champ dont il parle.",
    "Une petite goutte en bas pour soutenir la développeuse.",
    "Avertissement que perdre son mot de passe fait aussi perdre ses messages privés et certains cas.",
    "« Clore sans synthèse » à la clôture d'un cas ; « + Ajouter une séance » après le diagnostic et le traitement."
  ] },
  { n: "1.3", date: "2026-12-05", notes: [
    "Réparation de la publication d'un cas et d'une séance.",
    "Demande d'aide en post-it, commentaires, panneau des informations épinglées et encadrés en rectangles.",
    "Diagnostic et traitement flous derrière la demande d'avis ; taille et poids par tranches."
  ] },
  { n: "1.2", date: "2026-12-05", notes: [
    "Visite guidée interactive, aperçu des formulaires, nouveau thème par défaut.",
    "La demande d'aide est épinglée au-dessus des informations et surlignée.",
    "Formulaires privés ; la personne qui crée un groupe y ajoute des membres ; membres des groupes visibles.",
    "Messages privés chiffrés, mot de passe oublié, cas en ligne chiffrés, champs partagés, place des photos et notes vocales."
  ] },
  { n: "1.1 bêta", date: "2026-12-04", notes: [
    "Palettes contrastées, polices au choix, recherche avancée, comparaison de deux cas.",
    "Comptes, invitations, demandes d'accès et groupes dans la base en ligne ; salon ouvert et salons de groupe."
  ] }
];
