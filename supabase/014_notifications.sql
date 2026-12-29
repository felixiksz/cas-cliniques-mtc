-- Les notifications sur le téléphone ou l'ordinateur : un nouveau message, un commentaire sur un de ses cas. Après 007.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Peut être relancé sans rien effacer.
-- Ensuite, installer la fonction d'envoi : supabase/functions/notifier/index.ts

-- la paire de clés qui signe les envois ; la fonction la crée elle-même la première fois, et elle seule la lit
create table if not exists public.push_cle (
  id smallint primary key default 1 check (id = 1),
  publique text not null,
  privee jsonb not null
);

-- les appareils qui veulent être prévenus. L'adresse ne peut être que celle d'un service de notifications connu.
create table if not exists public.push_appareils (
  adresse text primary key check (char_length(adresse) < 1000 and adresse ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  membre uuid not null references public.membres (id) on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  secret text not null check (secret ~ '^[A-Za-z0-9_-]{20,30}$'),
  messages boolean not null default true,
  commentaires boolean not null default true,
  cree timestamptz not null default now()
);
create index if not exists push_appareils_membre on public.push_appareils (membre);

-- ce qui attend d'être envoyé : ni texte, ni auteur ; plusieurs nouveautés du même genre n'en font qu'une
create table if not exists public.push_file (
  membre uuid not null references public.membres (id) on delete cascade,
  genre text not null check (genre in ('message', 'commentaire', 'essai')),
  cas text,
  cree timestamptz not null default now(),
  primary key (membre, genre)
);

alter table public.push_cle enable row level security;
alter table public.push_appareils enable row level security;
alter table public.push_file enable row level security;
revoke all on public.push_cle, public.push_appareils, public.push_file from anon, authenticated;
grant select, insert on public.push_cle to service_role;

create or replace function public.push_attendre(qui uuid, quoi text, lequel text default null) returns void language sql security definer set search_path = '' as $$
  insert into public.push_file as f (membre, genre, cas)
  select qui, quoi, lequel where exists (select 1 from public.push_appareils a where a.membre = qui
    and (quoi = 'essai' or (quoi = 'message' and a.messages) or (quoi = 'commentaire' and a.commentaires)))
  on conflict (membre, genre) do update set cas = case when f.cas = excluded.cas then f.cas end, cree = now()
$$;

-- un souci de notification ne doit jamais empêcher un message ou un commentaire de partir
create or replace function public.push_message() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_attendre(new.a, 'message');
  return new;
exception when others then return new;
end $$;
create or replace function public.push_commentaire() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a_qui uuid := (select auteur from public.cas where id = new.cas);
begin
  if new.genre <> 'signalement' and a_qui is distinct from new.auteur then perform public.push_attendre(a_qui, 'commentaire', new.cas); end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists push_message on public.messages;
create trigger push_message after insert on public.messages for each row execute function public.push_message();
drop trigger if exists push_commentaire on public.apports;
create trigger push_commentaire after insert on public.apports for each row execute function public.push_commentaire();

-- ---------------------------------------------------------------- pour les membres

-- cet appareil veut être prévenu ; il passe à la personne connectée. Dix appareils au plus par personne.
create or replace function public.push_abonner(adresse text, p256dh text, secret text, messages boolean, commentaires boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.membres where id = auth.uid()) then raise exception 'non autorisé'; end if;
  insert into public.push_appareils as a (adresse, membre, p256dh, secret, messages, commentaires)
  values (push_abonner.adresse, auth.uid(), push_abonner.p256dh, push_abonner.secret, push_abonner.messages, push_abonner.commentaires)
  on conflict on constraint push_appareils_pkey do update set membre = excluded.membre, p256dh = excluded.p256dh, secret = excluded.secret,
    messages = excluded.messages, commentaires = excluded.commentaires, cree = now();
  delete from public.push_appareils x where x.membre = auth.uid()
    and x.adresse not in (select y.adresse from public.push_appareils y where y.membre = auth.uid() order by y.cree desc, y.adresse = push_abonner.adresse desc limit 10);
end $$;

create or replace function public.push_desabonner(ou text) returns void language sql security definer set search_path = '' as $$
  delete from public.push_appareils where adresse = ou and membre = auth.uid()
$$;

-- s'envoyer un essai
create or replace function public.push_essai() returns void language sql security definer set search_path = '' as $$
  select public.push_attendre(auth.uid(), 'essai') where auth.uid() is not null
$$;

-- ---------------------------------------------------------------- pour la fonction d'envoi seule

-- prend ce qui attend, avec les appareils à prévenir ; ce qui a plus d'un jour ne part plus
create or replace function public.push_prendre() returns json language sql security definer set search_path = '' as $$
  with f as (delete from public.push_file where true returning *)
  select coalesce(json_agg(json_build_object('adresse', a.adresse, 'p256dh', a.p256dh, 'secret', a.secret, 'genre', f.genre, 'cas', f.cas)), '[]'::json)
  from f join public.push_appareils a on a.membre = f.membre
    and (f.genre = 'essai' or (f.genre = 'message' and a.messages) or (f.genre = 'commentaire' and a.commentaires))
  where f.cree > now() - interval '1 day'
$$;
-- l'appareil n'existe plus
create or replace function public.push_retirer(ou text) returns void language sql security definer set search_path = '' as $$
  delete from public.push_appareils where adresse = ou
$$;

revoke execute on function public.push_attendre(uuid, text, text), public.push_message(), public.push_commentaire(), public.push_abonner(text, text, text, boolean, boolean),
  public.push_desabonner(text), public.push_essai(), public.push_prendre(), public.push_retirer(text) from public, anon, authenticated;
grant execute on function public.push_abonner(text, text, text, boolean, boolean), public.push_desabonner(text), public.push_essai() to authenticated;
grant execute on function public.push_prendre(), public.push_retirer(text) to service_role;

select 'Notifications : la base est prête.' as resultat;
