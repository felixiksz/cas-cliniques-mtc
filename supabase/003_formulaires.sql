-- Les formulaires de saisie dans la base : lus par les seuls membres. Leur contenu n'est pas dans ce dépôt, il est
-- ajouté à la suite de ce texte par un script gardé sur l'ordinateur. Après 002 ; peut être relancé sans rien effacer.

create table if not exists public.formulaires (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,60}$'),
  rang int not null default 0,
  origine jsonb not null,                                          -- le formulaire et la définition de ses champs
  version jsonb check (pg_column_size(version) < 200000),          -- les modifications ; vide : la version d'origine
  auteur uuid references public.membres (id) on delete set null,   -- formulaire personnel, ouvert à tous les membres
  groupe text references public.groupes (id) on delete cascade,    -- ou réservé aux membres d'un groupe
  modifie timestamptz,
  modifie_par uuid references public.membres (id) on delete set null
);

-- un formulaire personnel se modifie par son auteur seul ; celui d'un groupe, par chacun de ses membres
create or replace function public.peut_modifier_formulaire(a uuid, g text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_actif() and case when g is null then coalesce(a = auth.uid(), false) else public.dans_groupe(g) end
$$;

create or replace function public.dater_formulaire() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.modifie := now();
  new.modifie_par := auth.uid();
  return new;
end $$;

drop trigger if exists dater on public.formulaires;
create trigger dater before update of version on public.formulaires for each row execute function public.dater_formulaire();

alter table public.formulaires enable row level security;
revoke all on public.formulaires from anon, authenticated;
grant select on public.formulaires to authenticated;
grant update (version) on public.formulaires to authenticated;

drop policy if exists "voir" on public.formulaires;
create policy "voir" on public.formulaires for select to authenticated using (public.est_actif() and (groupe is null or public.dans_groupe(groupe)));
drop policy if exists "modifier" on public.formulaires;
create policy "modifier" on public.formulaires for update to authenticated
  using (public.peut_modifier_formulaire(auteur, groupe)) with check (public.peut_modifier_formulaire(auteur, groupe));

revoke execute on function public.peut_modifier_formulaire(uuid, text), public.dater_formulaire() from public, anon, authenticated;
grant execute on function public.peut_modifier_formulaire(uuid, text) to authenticated;
