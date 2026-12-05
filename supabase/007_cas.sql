-- Les cas en ligne, chiffrés sur l'appareil : titre, séances, commentaires, photos et notes vocales arrivent illisibles.
-- La base sait seulement qui a déposé quoi, quand, et qui a le droit de le voir.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Après 006 ; peut être relancé sans rien effacer.

-- ---------------------------------------------------------------- tables

create sequence if not exists public.cas_tampon;     -- chaque changement d'un cas reçoit un numéro : l'appareil ne recharge que ceux-là

create table if not exists public.cas (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,60}$'),
  auteur uuid not null references public.membres (id) on delete cascade,
  tous boolean not null default false,                -- le salon ouvert
  membres uuid[] not null default '{}',
  groupes text[] not null default '{}',
  corps jsonb not null check (corps ? 'iv' and corps ? 'data' and pg_column_size(corps) < 400000),
  version int not null default 1,                     -- deux appareils de l'auteur ne s'écrasent pas sans le savoir
  tampon bigint not null default nextval('public.cas_tampon'),
  cree timestamptz not null default now(),
  activite timestamptz not null default now(),
  activite_par uuid
);

-- ce que chacun ajoute à un cas : commentaire, hypothèse, signalement
create table if not exists public.apports (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  cas text not null references public.cas (id) on delete cascade,
  auteur uuid not null references public.membres (id) on delete cascade,
  genre text not null check (genre in ('commentaire', 'hypothese', 'signalement')),
  vise text not null default '',                      -- pour un signalement : vide (le cas), une séance ou un commentaire
  corps jsonb not null check (corps ? 'iv' and corps ? 'data' and pg_column_size(corps) < 60000),
  cree timestamptz not null default now()
);
create index if not exists apports_cas on public.apports (cas);

-- la clé de chaque cas, chiffrée pour une personne à la fois
create table if not exists public.cles_cas (
  cas text not null references public.cas (id) on delete cascade,
  membre uuid not null references public.membres (id) on delete cascade,
  boite jsonb not null check (boite ? 'de' and boite ? 'a' and boite ? 'iv' and boite ? 'data' and pg_column_size(boite) < 2000),
  primary key (cas, membre)
);

alter table public.cas enable row level security;
alter table public.apports enable row level security;
alter table public.cles_cas enable row level security;
revoke all on public.cas, public.apports, public.cles_cas from anon, authenticated;     -- on n'y touche que par les fonctions
revoke all on sequence public.cas_tampon from anon, authenticated;

-- ---------------------------------------------------------------- qui voit quoi

-- cette personne est-elle de celles à qui le cas est ouvert ?
create or replace function public.cas_ouvert_a(c text, m uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cas x join public.membres p on p.id = m
    where x.id = c and (x.auteur = m or (p.actif and (x.tous or m = any (x.membres)
      or exists (select 1 from public.appartenances a where a.membre = m and a.groupe = any (x.groupes))))))
$$;

-- la personne connectée peut-elle le voir maintenant ? Un cas signalé n'est plus visible que par son auteur.
create or replace function public.voit_cas(c text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.cas_ouvert_a(c, auth.uid())
    and (exists (select 1 from public.cas where id = c and auteur = auth.uid())
      or not exists (select 1 from public.apports where cas = c and genre = 'signalement' and vise = ''))
$$;

create or replace function public.auteur_cas(c text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cas where id = c and auteur = auth.uid())
$$;

-- la personne connectée détient-elle une clé de ce cas qu'elle peut encore ouvrir ?
create or replace function public.tient_la_cle(c text, m uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cles_cas k join public.cles p on p.membre = k.membre
    where k.cas = c and k.membre = m and k.boite ->> 'a' = p.publique)
$$;

-- ---------------------------------------------------------------- lire

-- « connus » : les numéros que l'appareil a déjà. Un cas inchangé revient sans son contenu.
-- « manquantes » : les personnes à qui il manque la clé d'un cas que la personne connectée peut, elle, leur remettre.
create or replace function public.mes_cas(connus jsonb default '{}') returns json language sql stable security definer set search_path = '' as $$
  with vus as (select c.* from public.cas c where public.voit_cas(c.id))
  select json_build_object(
    'cas', coalesce((select json_agg(
      case when connus ->> v.id = v.tampon::text then
        json_build_object('id', v.id, 'tampon', v.tampon,
          'cle', (select k.boite from public.cles_cas k where k.cas = v.id and k.membre = auth.uid()))
      else
        json_build_object('id', v.id, 'tampon', v.tampon, 'auteur', v.auteur, 'tous', v.tous, 'membres', v.membres, 'groupes', v.groupes,
          'corps', v.corps, 'version', v.version, 'cree', v.cree, 'activite', v.activite, 'activite_par', v.activite_par,
          'cle', (select k.boite from public.cles_cas k where k.cas = v.id and k.membre = auth.uid()),
          'apports', coalesce((select json_agg(json_build_object('id', a.id, 'auteur', a.auteur, 'genre', a.genre, 'vise', a.vise, 'corps', a.corps) order by a.cree)
                               from public.apports a where a.cas = v.id), '[]'::json))
      end order by v.cree) from vus v), '[]'::json),
    'manquantes', coalesce((select json_agg(json_build_object('cas', q.cas, 'membre', q.membre, 'publique', q.publique)) from (
      select v.id as cas, p.membre, p.publique from vus v cross join public.cles p
      where public.tient_la_cle(v.id, auth.uid()) and p.membre <> auth.uid() and public.cas_ouvert_a(v.id, p.membre)
        and not public.tient_la_cle(v.id, p.membre)
      limit 300) q), '[]'::json))
  where exists (select 1 from public.membres where id = auth.uid())
$$;

-- ---------------------------------------------------------------- écrire

create or replace function public.ranger_cle(c text, m uuid, b jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.cles_cas (cas, membre, boite)
  select c, m, b where public.cas_ouvert_a(c, m) and b ->> 'a' = (select publique from public.cles where membre = m)
  on conflict (cas, membre) do update set boite = excluded.boite
  where not public.tient_la_cle(c, m)                  -- une clé qui s'ouvre ne se remplace pas
$$;

-- déposer un cas (version 0) ou l'enregistrer : son auteur seul
create or replace function public.poser_cas(identifiant text, tous boolean, membres uuid[], groupes text[], corps jsonb, version int, cle jsonb default null, nouveaute boolean default true)
returns int language plpgsql security definer set search_path = '' as $$
declare
  q public.cas;
begin
  if not public.est_actif() then raise exception 'non autorisé'; end if;
  select * into q from public.cas where id = identifiant for update;
  if found and q.auteur <> auth.uid() then raise exception 'non autorisé'; end if;
  if coalesce(q.version, 0) <> poser_cas.version then raise exception 'version dépassée' using errcode = 'PT409'; end if;
  -- on n'ouvre un cas qu'à des groupes dont on fait partie
  if exists (select 1 from unnest(poser_cas.groupes) g where not public.dans_groupe(g) and not g = any (coalesce(q.groupes, '{}'))) then
    raise exception 'non autorisé';
  end if;
  if q.id is null then
    if cle is null then raise exception 'clé manquante'; end if;
    insert into public.cas (id, auteur, tous, membres, groupes, corps, activite_par)
    values (identifiant, auth.uid(), poser_cas.tous, poser_cas.membres, poser_cas.groupes, poser_cas.corps, auth.uid());
  else
    update public.cas c set tous = poser_cas.tous, membres = poser_cas.membres, groupes = poser_cas.groupes, corps = poser_cas.corps,
      version = c.version + 1, tampon = nextval('public.cas_tampon'),
      activite = case when nouveaute then now() else c.activite end, activite_par = case when nouveaute then auth.uid() else c.activite_par end
    where c.id = identifiant;
  end if;
  if cle is not null then perform public.ranger_cle(identifiant, auth.uid(), cle); end if;
  return coalesce(q.version, 0) + 1;
end $$;

create or replace function public.effacer_cas(identifiant text) returns void language sql security definer set search_path = '' as $$
  delete from public.cas where id = identifiant and auteur = auth.uid()
$$;

-- remettre la clé d'un cas à des personnes qui y ont droit ; il faut la détenir soi-même
create or replace function public.donner_cles(liste jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  x record;
begin
  for x in select * from jsonb_to_recordset(liste) as l(cas text, membre uuid, boite jsonb) limit 300 loop
    if public.voit_cas(x.cas) and public.tient_la_cle(x.cas, auth.uid()) then perform public.ranger_cle(x.cas, x.membre, x.boite); end if;
  end loop;
end $$;

create or replace function public.poser_apport(identifiant text, dans text, genre text, vise text, corps jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.apports;
begin
  select * into q from public.apports where id = identifiant for update;
  if not public.est_actif() or not public.voit_cas(dans) or (q.id is not null and (q.auteur <> auth.uid() or q.cas <> dans or q.genre <> poser_apport.genre)) then
    raise exception 'non autorisé';
  end if;
  insert into public.apports (id, cas, auteur, genre, vise, corps)
  values (identifiant, dans, auth.uid(), poser_apport.genre, coalesce(poser_apport.vise, ''), poser_apport.corps)
  on conflict (id) do update set corps = excluded.corps;
  update public.cas set tampon = nextval('public.cas_tampon'),
    activite = case when poser_apport.genre = 'signalement' or q.id is not null then activite else now() end,
    activite_par = case when poser_apport.genre = 'signalement' or q.id is not null then activite_par else auth.uid() end
  where id = dans;
end $$;

-- chacun retire ce qu'il a écrit ; un signalement se lève quand l'auteur de ce qu'il vise l'a corrigé
create or replace function public.effacer_apport(identifiant text) returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.apports;
begin
  select * into q from public.apports where id = identifiant for update;
  if not found then return; end if;
  if not (q.auteur = auth.uid() and q.genre <> 'signalement') then
    if q.genre <> 'signalement' then raise exception 'non autorisé'; end if;
    if exists (select 1 from public.apports where id = q.vise and cas = q.cas and genre = 'commentaire') then
      if not exists (select 1 from public.apports where id = q.vise and auteur = auth.uid()) then raise exception 'non autorisé'; end if;
    elsif not public.auteur_cas(q.cas) then raise exception 'non autorisé';
    end if;
  end if;
  delete from public.apports where id = identifiant or (cas = q.cas and genre = 'signalement' and vise = identifiant);
  update public.cas set tampon = nextval('public.cas_tampon') where id = q.cas;
end $$;

-- ---------------------------------------------------------------- photos et notes vocales (chiffrées elles aussi)

insert into storage.buckets (id, name, public, file_size_limit) values ('pieces', 'pieces', false, 5242880)
on conflict (id) do update set public = false, file_size_limit = 5242880;

-- le nom d'une pièce : « cas/pièce »
drop policy if exists "pieces voir" on storage.objects;
create policy "pieces voir" on storage.objects for select to authenticated
  using (bucket_id = 'pieces' and public.voit_cas(split_part(name, '/', 1)));
drop policy if exists "pieces deposer" on storage.objects;
create policy "pieces deposer" on storage.objects for insert to authenticated
  with check (bucket_id = 'pieces' and name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$' and public.voit_cas(split_part(name, '/', 1)));
drop policy if exists "pieces retirer" on storage.objects;
create policy "pieces retirer" on storage.objects for delete to authenticated
  using (bucket_id = 'pieces' and (owner_id = auth.uid()::text or public.auteur_cas(split_part(name, '/', 1))));

revoke execute on function public.cas_ouvert_a(text, uuid), public.voit_cas(text), public.auteur_cas(text), public.tient_la_cle(text, uuid),
  public.mes_cas(jsonb), public.ranger_cle(text, uuid, jsonb), public.poser_cas(text, boolean, uuid[], text[], jsonb, int, jsonb, boolean),
  public.effacer_cas(text), public.donner_cles(jsonb), public.poser_apport(text, text, text, text, jsonb), public.effacer_apport(text)
  from public, anon, authenticated;
grant execute on function public.voit_cas(text), public.auteur_cas(text), public.mes_cas(jsonb),
  public.poser_cas(text, boolean, uuid[], text[], jsonb, int, jsonb, boolean), public.effacer_cas(text), public.donner_cles(jsonb),
  public.poser_apport(text, text, text, text, jsonb), public.effacer_apport(text)
  to authenticated;

select 'Les cas peuvent être mis en ligne.' as resultat;
