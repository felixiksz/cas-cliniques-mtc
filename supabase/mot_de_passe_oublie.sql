-- Mot de passe oublié : la base gratuite n'envoie pas d'e-mails aux membres. Remplace les deux valeurs entre apostrophes,
-- exécute dans le SQL Editor, puis transmets le mot de passe provisoire à la personne : elle le change dans « Mon profil ».
-- Ne l'enregistre pas dans ce fichier. Les anciens messages privés de la personne, fermés par l'ancien mot de passe,
-- ne lui seront plus lisibles à moins qu'elle s'en souvienne.
update auth.users
set encrypted_password = extensions.crypt('MOT-DE-PASSE-PROVISOIRE', extensions.gen_salt('bf')), updated_at = now()
where email = 'adresse@exemple.fr'
returning email;
