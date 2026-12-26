-- Un membre crée un formulaire à partir d'un PDF importé, et peut supprimer les siens. Après 003, 009 et 010.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Peut être relancé sans rien effacer.

-- les formulaires ainsi créés ont un identifiant qui commence par « i- » : ceux du site ne peuvent être ni remplacés ni supprimés ici
create or replace function public.creer_formulaire(f text, contenu jsonb, tous boolean default false, qui uuid[] default '{}', dans text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_actif() then raise exception 'non autorisé'; end if;
  if f !~ '^i-[A-Za-z0-9_-]{1,58}$' or jsonb_typeof(contenu) is distinct from 'object' or pg_column_size(contenu) > 100000
     or char_length(btrim(coalesce(contenu ->> 'nom', ''))) not between 1 and 80
     or jsonb_typeof(contenu -> 'blocs') is distinct from 'array' or jsonb_typeof(contenu -> 'champs') is distinct from 'object' then raise exception 'formulaire non valable'; end if;
  if exists (select 1 from jsonb_array_elements(contenu -> 'blocs') b
             where coalesce(b ->> 'id', '') !~ '^[A-Za-z0-9_-]{1,60}$' or jsonb_typeof(b -> 'champs') is distinct from 'array') then raise exception 'formulaire non valable'; end if;
  if (select count(*) from public.formulaires x where x.auteur = auth.uid() and x.id like 'i-%') >= 50 then raise exception 'trop de formulaires'; end if;
  if not tous and (
       exists (select 1 from unnest(qui) m where not exists (select 1 from public.membres p where p.id = m and p.actif))
    or exists (select 1 from unnest(dans) g where not public.dans_groupe(g))) then raise exception 'non autorisé'; end if;
  -- les informations épinglées valent pour tout le site : un formulaire créé ici n'y ajoute rien
  insert into public.formulaires (id, rang, origine, auteur, prive, avec_membres, avec_groupes)
  values (f, 1000, contenu - 'terrain', auth.uid(), not tous, case when tous then '{}' else coalesce(qui, '{}') end, case when tous then '{}' else coalesce(dans, '{}') end);
end $$;

-- les séances déjà saisies gardent leurs rubriques : elles ne dépendent pas du formulaire
create or replace function public.supprimer_formulaire(f text) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.formulaires x where x.id = f and x.id like 'i-%' and x.auteur = auth.uid() and public.est_actif();
  if not found then raise exception 'non autorisé'; end if;
end $$;

revoke execute on function public.creer_formulaire(text, jsonb, boolean, uuid[], text[]), public.supprimer_formulaire(text) from public, anon, authenticated;
grant execute on function public.creer_formulaire(text, jsonb, boolean, uuid[], text[]), public.supprimer_formulaire(text) to authenticated;

select 'Création de formulaires : prête.' as resultat;
