"use strict";
/* Ce qui a changé à chaque version, la plus récente en premier. Le numéro affiché en haut du site est celui de la première
   ligne : à chaque publication, on ajoute une ligne ici (numéro suivant, date, changements) et rien d'autre à modifier. */
const VERSIONS = [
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
