-- Comptes, invitations, demandes d'accès et groupes. À exécuter dans Supabase : SQL Editor, coller tout, Run.
-- Peut être relancé sans rien effacer. Les droits sont vérifiés ici, par la base : le site ne fait qu'afficher.

-- ---------------------------------------------------------------- tables

create table if not exists public.membres (
  id uuid primary key references auth.users (id) on delete cascade,
  prenom text not null check (char_length(prenom) <= 30 and prenom ~ '^[^[:space:]@0-9][^[:space:]@]*( [0-9]{1,3})?$'),
  cle text not null unique,                       -- le prénom sans accents ni majuscules : jamais deux fois le même
  presentation text not null default '' check (char_length(presentation) <= 400),
  actif boolean not null default false,           -- faux tant qu'un membre n'a pas confirmé l'accès
  developpeuse boolean not null default false,
  cree timestamptz not null default now()
);

create table if not exists public.groupes (
  id text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]{1,60}$'),
  nom text not null check (char_length(btrim(nom)) between 1 and 80),
  createur uuid references public.membres (id) on delete set null,
  cree timestamptz not null default now()
);

create table if not exists public.appartenances (
  groupe text not null references public.groupes (id) on delete cascade,
  membre uuid not null references public.membres (id) on delete cascade,
  primary key (groupe, membre)
);

create table if not exists public.invitations (
  jeton text primary key default replace(gen_random_uuid()::text, '-', ''),
  groupe text references public.groupes (id) on delete cascade,     -- vide : la communauté seulement
  par uuid references public.membres (id) on delete cascade,
  fondation boolean not null default false,       -- le tout premier compte
  cree timestamptz not null default now(),
  expire timestamptz not null default now() + interval '30 days',
  coupe boolean not null default false
);

create table if not exists public.demandes (
  id uuid primary key default gen_random_uuid(),
  membre uuid not null references public.membres (id) on delete cascade,
  groupe text references public.groupes (id) on delete cascade,
  cree timestamptz not null default now(),
  unique nulls not distinct (membre, groupe)
);

-- ---------------------------------------------------------------- prénoms

create or replace function public.cle_prenom(p text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(translate(regexp_replace(normalize(lower(p), NFD), '[̀-ͯ]', '', 'g'), '’''', '  '), '\s+', ' ', 'g'))
$$;

create or replace function public.poser_cle() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.prenom := btrim(regexp_replace(new.prenom, '\s+', ' ', 'g'));
  new.cle := public.cle_prenom(new.prenom);
  return new;
end $$;

drop trigger if exists poser_cle on public.membres;
create trigger poser_cle before insert or update of prenom, cle on public.membres for each row execute function public.poser_cle();

-- ---------------------------------------------------------------- qui a le droit de quoi

create or replace function public.est_actif() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select actif from public.membres where id = auth.uid()), false)
$$;

create or replace function public.est_developpeuse() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select actif and developpeuse from public.membres where id = auth.uid()), false)
$$;

create or replace function public.dans_groupe(g text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_actif() and exists (select 1 from public.appartenances where groupe = g and membre = auth.uid())
$$;

create or replace function public.createur_de(g text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_actif() and exists (select 1 from public.groupes where id = g and createur = auth.uid())
$$;

-- tout membre confirme dans la communauté ; dans un groupe, il faut en faire partie ; personne ne se confirme soi-même
create or replace function public.peut_confirmer(m uuid, g text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_actif() and m <> auth.uid() and (g is null or public.dans_groupe(g))
$$;

-- un lien vaut tant qu'il n'est ni expiré ni désactivé, et que la personne qui l'a créé est toujours active ;
-- celui du premier compte ne vaut que tant qu'il n'y a personne
create or replace function public.lien_valable(j text) returns setof public.invitations language sql stable security definer set search_path = '' as $$
  select i.* from public.invitations i
  where i.jeton = j and not i.coupe and i.expire > now()
    and case when i.fondation then not exists (select 1 from public.membres where actif)
             else exists (select 1 from public.membres m where m.id = i.par and m.actif) end
$$;

-- ---------------------------------------------------------------- arrivée d'un nouveau compte

-- pas de compte sans lien d'invitation valable
create or replace function public.accueillir() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
begin
  select * into i from public.lien_valable(new.raw_user_meta_data ->> 'jeton');
  if not found then raise exception 'invitation non valable'; end if;
  insert into public.membres (id, prenom, cle, presentation, actif, developpeuse)
  values (new.id, btrim(regexp_replace(coalesce(new.raw_user_meta_data ->> 'prenom', ''), '\s+', ' ', 'g')), '',
          left(coalesce(new.raw_user_meta_data ->> 'presentation', ''), 400), i.fondation, i.fondation);
  if i.fondation then update public.invitations set coupe = true where jeton = i.jeton;
  else insert into public.demandes (membre, groupe) values (new.id, i.groupe);
  end if;
  return new;
end $$;

drop trigger if exists accueillir on auth.users;
create trigger accueillir after insert on auth.users for each row execute function public.accueillir();

-- ---------------------------------------------------------------- ce que le site peut demander

create or replace function public.etat() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres where actif)
$$;

-- ce que voit la personne qui ouvre un lien : s'il vaut encore, et le nom du groupe
create or replace function public.invitation(j text) returns json language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select json_build_object('valable', true, 'fondation', i.fondation, 'groupe', i.groupe,
       'nom', (select g.nom from public.groupes g where g.id = i.groupe)) from public.lien_valable(j) i),
    json_build_object('valable', false))
$$;

-- le prénom demandé s'il est libre, sinon « Prénom 2 », « Prénom 3 »…
create or replace function public.prenom_propose(p text, j text default null) returns text language plpgsql stable security definer set search_path = '' as $$
declare
  voulu text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
  base text;
  essai text;
  n int := 2;
begin
  if not public.est_actif() and not exists (select 1 from public.lien_valable(j)) then raise exception 'invitation non valable'; end if;
  if voulu = '' or char_length(voulu) > 30 then return voulu; end if;
  essai := voulu;
  base := regexp_replace(upper(left(voulu, 1)) || substr(voulu, 2), ' [0-9]+$', '');
  while exists (select 1 from public.membres where cle = public.cle_prenom(essai) and id is distinct from auth.uid()) loop
    essai := base || ' ' || n;
    n := n + 1;
  end loop;
  return essai;
end $$;

-- tout ce que la personne connectée a le droit de voir, en une fois (les règles ci-dessous s'appliquent)
create or replace function public.tableau() returns json language sql stable security invoker set search_path = '' as $$
  select json_build_object(
    'membres', coalesce((select json_agg(m order by m.cree) from public.membres m), '[]'::json),
    'groupes', coalesce((select json_agg(g order by g.cree) from public.groupes g), '[]'::json),
    'appartenances', coalesce((select json_agg(a) from public.appartenances a), '[]'::json),
    'demandes', coalesce((select json_agg(d order by d.cree) from public.demandes d), '[]'::json),
    'invitations', coalesce((select json_agg(i order by i.cree desc) from public.invitations i), '[]'::json))
$$;

create or replace function public.creer_invitation(g text default null) returns text language plpgsql security definer set search_path = '' as $$
declare
  j text;
begin
  if not public.est_actif() or (g is not null and not public.dans_groupe(g)) then raise exception 'non autorisé'; end if;
  insert into public.invitations (groupe, par) values (g, auth.uid()) returning jeton into j;
  return j;
end $$;

create or replace function public.couper_invitation(j text) returns void language sql security definer set search_path = '' as $$
  update public.invitations set coupe = true where jeton = j and par = auth.uid()
$$;

-- un compte existant demande à entrer dans un groupe dont il a reçu le lien
create or replace function public.demander_groupe(j text) returns void language plpgsql security definer set search_path = '' as $$
declare
  i public.invitations;
begin
  select * into i from public.lien_valable(j);
  if not found or i.groupe is null or not exists (select 1 from public.membres where id = auth.uid()) then raise exception 'invitation non valable'; end if;
  if exists (select 1 from public.appartenances where groupe = i.groupe and membre = auth.uid()) then return; end if;
  insert into public.demandes (membre, groupe) values (auth.uid(), i.groupe) on conflict do nothing;
end $$;

create or replace function public.confirmer(d uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.demandes;
begin
  select * into q from public.demandes where id = d for update;
  if not found or not public.peut_confirmer(q.membre, q.groupe) then raise exception 'non autorisé'; end if;
  update public.membres set actif = true where id = q.membre;
  if q.groupe is not null then insert into public.appartenances (groupe, membre) values (q.groupe, q.membre) on conflict do nothing; end if;
  delete from public.demandes where id = d;
end $$;

-- refuser un nouveau compte qui n'attend rien d'autre le supprime
create or replace function public.refuser(d uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.demandes;
begin
  select * into q from public.demandes where id = d for update;
  if not found or not public.peut_confirmer(q.membre, q.groupe) then raise exception 'non autorisé'; end if;
  delete from public.demandes where id = d;
  if not exists (select 1 from public.membres where id = q.membre and actif) and not exists (select 1 from public.demandes where membre = q.membre)
  then delete from auth.users where id = q.membre;
  end if;
end $$;

-- « repere » sert à la développeuse pour relier un groupe à ses formulaires
create or replace function public.creer_groupe(nom text, repere text default null) returns text language plpgsql security definer set search_path = '' as $$
declare
  nouveau text := coalesce(repere, gen_random_uuid()::text);
begin
  if not public.est_actif() or (repere is not null and not public.est_developpeuse()) then raise exception 'non autorisé'; end if;
  insert into public.groupes (id, nom, createur) values (nouveau, btrim(creer_groupe.nom), auth.uid());
  insert into public.appartenances (groupe, membre) values (nouveau, auth.uid());
  return nouveau;
end $$;

-- ---------------------------------------------------------------- règles de lecture et d'écriture

alter table public.membres enable row level security;
alter table public.groupes enable row level security;
alter table public.appartenances enable row level security;
alter table public.invitations enable row level security;
alter table public.demandes enable row level security;

revoke all on public.membres, public.groupes, public.appartenances, public.invitations, public.demandes from anon, authenticated;
grant select on public.membres, public.groupes, public.appartenances, public.invitations, public.demandes to authenticated;
grant update (prenom, presentation) on public.membres to authenticated;     -- ni « actif » ni « developpeuse »
grant update (nom) on public.groupes to authenticated;
grant delete on public.groupes, public.appartenances to authenticated;

drop policy if exists "voir" on public.membres;
create policy "voir" on public.membres for select to authenticated using (id = auth.uid() or public.est_actif());
drop policy if exists "soi" on public.membres;
create policy "soi" on public.membres for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "voir" on public.groupes;
create policy "voir" on public.groupes for select to authenticated using (public.dans_groupe(id));
drop policy if exists "renommer" on public.groupes;
create policy "renommer" on public.groupes for update to authenticated using (public.createur_de(id)) with check (public.createur_de(id));
drop policy if exists "supprimer" on public.groupes;
create policy "supprimer" on public.groupes for delete to authenticated using (public.createur_de(id));

drop policy if exists "voir" on public.appartenances;
create policy "voir" on public.appartenances for select to authenticated using (public.dans_groupe(groupe));
-- chacun peut quitter un groupe ; qui l'a créé peut en retirer quelqu'un, mais pas s'en retirer (on supprime le groupe)
drop policy if exists "quitter ou retirer" on public.appartenances;
create policy "quitter ou retirer" on public.appartenances for delete to authenticated
  using ((membre = auth.uid() and not public.createur_de(groupe)) or (membre <> auth.uid() and public.createur_de(groupe)));

drop policy if exists "les miennes" on public.invitations;
create policy "les miennes" on public.invitations for select to authenticated using (par = auth.uid() and public.est_actif());

drop policy if exists "voir" on public.demandes;
create policy "voir" on public.demandes for select to authenticated using (membre = auth.uid() or public.peut_confirmer(membre, groupe));

revoke execute on function
  public.cle_prenom(text), public.poser_cle(), public.est_actif(), public.est_developpeuse(), public.dans_groupe(text), public.createur_de(text),
  public.peut_confirmer(uuid, text), public.lien_valable(text), public.accueillir(), public.etat(), public.invitation(text),
  public.prenom_propose(text, text), public.tableau(), public.creer_invitation(text), public.couper_invitation(text), public.demander_groupe(text),
  public.confirmer(uuid), public.refuser(uuid), public.creer_groupe(text, text)
  from public, anon, authenticated;
grant execute on function public.etat(), public.invitation(text), public.prenom_propose(text, text) to anon, authenticated;
grant execute on function
  public.est_actif(), public.est_developpeuse(), public.dans_groupe(text), public.createur_de(text), public.peut_confirmer(uuid, text),
  public.tableau(), public.creer_invitation(text), public.couper_invitation(text), public.demander_groupe(text),
  public.confirmer(uuid), public.refuser(uuid), public.creer_groupe(text, text)
  to authenticated;

-- ---------------------------------------------------------------- le premier compte

insert into public.invitations (fondation)
select true
where not exists (select 1 from public.membres where actif)
  and not exists (select 1 from public.invitations where fondation and not coupe and expire > now());

-- le résultat affiché sous l'éditeur : le lien pour créer ton compte (rien s'il existe déjà)
select 'https://felixiksz.github.io/cas-cliniques-mtc/#/invitation/' || jeton as lien_de_depart
from public.invitations
where fondation and not coupe and expire > now() and not exists (select 1 from public.membres where actif);
