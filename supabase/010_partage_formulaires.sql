-- Un formulaire se partage avec des personnes ou des groupes choisis par la personne qui l'a créé. Après 003 et 009.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Peut être relancé sans rien effacer.

alter table public.formulaires add column if not exists avec_membres uuid[] not null default '{}';
alter table public.formulaires add column if not exists avec_groupes text[] not null default '{}';

-- lecture : la personne qui l'a créé, celles qu'elle a choisies, les membres des groupes choisis
drop policy if exists "prives" on public.formulaires;
drop policy if exists "prives lire" on public.formulaires;
create policy "prives lire" on public.formulaires as restrictive for select to authenticated
  using (not prive or coalesce(auteur = auth.uid(), false) or auth.uid() = any (avec_membres)
         or exists (select 1 from unnest(avec_groupes) g where public.dans_groupe(g)));

-- modification : un formulaire privé ne se modifie que par sa personne
drop policy if exists "prives modifier" on public.formulaires;
create policy "prives modifier" on public.formulaires as restrictive for update to authenticated
  using (not prive or coalesce(auteur = auth.uid(), false)) with check (not prive or coalesce(auteur = auth.uid(), false));

-- choisir qui peut l'utiliser : tout le monde, ou seulement les personnes et groupes indiqués (toujours la personne qui l'a créé)
create or replace function public.partager_formulaire(f text, tous boolean, qui uuid[] default '{}', dans text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.formulaires x where x.id = f and x.auteur = auth.uid()) then raise exception 'non autorisé'; end if;
  if not tous and (
       exists (select 1 from unnest(qui) m where not exists (select 1 from public.membres p where p.id = m and p.actif))
    or exists (select 1 from unnest(dans) g where not public.dans_groupe(g))) then raise exception 'non autorisé'; end if;
  update public.formulaires
     set prive = not tous,
         avec_membres = case when tous then '{}' else coalesce(qui, '{}') end,
         avec_groupes = case when tous then '{}' else coalesce(dans, '{}') end
   where id = f;
end $$;

revoke execute on function public.partager_formulaire(text, boolean, uuid[], text[]) from public, anon, authenticated;
grant execute on function public.partager_formulaire(text, boolean, uuid[], text[]) to authenticated;

select 'Partage des formulaires : prêt.' as resultat;
