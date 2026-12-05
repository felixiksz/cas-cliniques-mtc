-- Formulaires privés, et ajout de membres par la personne qui a créé un groupe. Après 002 et 003.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Peut être relancé sans rien effacer.

-- ---------------------------------------------------------------- formulaires privés

-- un formulaire privé n'est lu et modifié que par son auteur
alter table public.formulaires add column if not exists prive boolean not null default false;

-- règle restrictive : elle s'ajoute aux autres, que relancer 003 ne suffit donc pas à contourner
drop policy if exists "prives" on public.formulaires;
create policy "prives" on public.formulaires as restrictive for all to authenticated
  using (not prive or coalesce(auteur = auth.uid(), false)) with check (not prive or coalesce(auteur = auth.uid(), false));

-- ---------------------------------------------------------------- ajouter quelqu'un à son groupe

-- la personne qui a créé un groupe y ajoute directement un membre déjà confirmé ; une demande en attente devient sans objet
create or replace function public.ajouter_au_groupe(g text, m uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.createur_de(g) or not exists (select 1 from public.membres p where p.id = m and p.actif) then raise exception 'non autorisé'; end if;
  insert into public.appartenances (groupe, membre) values (g, m) on conflict do nothing;
  delete from public.demandes d where d.membre = m and d.groupe = g;
end $$;

revoke execute on function public.ajouter_au_groupe(text, uuid) from public, anon, authenticated;
grant execute on function public.ajouter_au_groupe(text, uuid) to authenticated;

select 'Formulaires privés et ajout de membres : prêts.' as resultat;
