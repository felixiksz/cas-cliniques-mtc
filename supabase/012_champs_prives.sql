-- Un champ créé par un membre peut rester à lui, ou n'être ouvert qu'aux personnes et aux groupes qu'il choisit. Après 008 et 010.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Peut être relancé sans rien effacer.

alter table public.champs add column if not exists prive boolean not null default false;
alter table public.champs add column if not exists avec_membres uuid[] not null default '{}';
alter table public.champs add column if not exists avec_groupes text[] not null default '{}';

-- lecture : la personne qui l'a créé, celles qu'elle a choisies, les membres des groupes choisis
drop policy if exists "prives lire" on public.champs;
create policy "prives lire" on public.champs as restrictive for select to authenticated
  using (not prive or coalesce(auteur = auth.uid(), false) or auth.uid() = any (avec_membres)
         or exists (select 1 from unnest(avec_groupes) g where public.dans_groupe(g)));

-- créer ou corriger un champ, et choisir qui peut l'utiliser : tout le monde, ou seulement les personnes et groupes indiqués
drop function if exists public.poser_champ(text, jsonb);
create or replace function public.poser_champ(identifiant text, definition jsonb, tous boolean default true, qui uuid[] default '{}', dans text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_actif() then raise exception 'non autorisé'; end if;
  if not tous and (
       exists (select 1 from unnest(qui) m where not exists (select 1 from public.membres p where p.id = m and p.actif))
    or exists (select 1 from unnest(dans) g where not public.dans_groupe(g))) then raise exception 'non autorisé'; end if;
  insert into public.champs as c (id, auteur, definition, prive, avec_membres, avec_groupes)
  values (identifiant, auth.uid(), poser_champ.definition, not tous, case when tous then '{}' else coalesce(qui, '{}') end, case when tous then '{}' else coalesce(dans, '{}') end)
  on conflict (id) do update set definition = excluded.definition || jsonb_build_object('type', c.definition ->> 'type'), signale = null,
    prive = excluded.prive, avec_membres = excluded.avec_membres, avec_groupes = excluded.avec_groupes
  where c.auteur = auth.uid();
  if not found then raise exception 'non autorisé'; end if;
end $$;

revoke execute on function public.poser_champ(text, jsonb, boolean, uuid[], text[]) from public, anon, authenticated;
grant execute on function public.poser_champ(text, jsonb, boolean, uuid[], text[]) to authenticated;

select 'Les champs peuvent être privés.' as resultat;
