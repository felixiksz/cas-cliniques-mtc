-- « Mot de passe oublié ? » : la demande arrive à la développeuse, sur le site, sans qu'aucune adresse soit publiée.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Après 002 ; peut être relancé sans rien effacer.

-- une demande au plus par compte : rien d'autre ne peut être écrit sans être connecté
create table if not exists public.oublis (
  membre uuid primary key references public.membres (id) on delete cascade,
  cree timestamptz not null default now()
);

alter table public.oublis enable row level security;
revoke all on public.oublis from anon, authenticated;     -- on n'y touche que par les fonctions ci-dessous

-- sans connexion ; la réponse est la même que l'adresse ait un compte ou non
create or replace function public.demander_passe(adresse text) returns void language sql security definer set search_path = '' as $$
  insert into public.oublis (membre)
  select m.id from auth.users u join public.membres m on m.id = u.id
  where lower(u.email) = lower(btrim(adresse))
  on conflict (membre) do update set cree = now()
$$;

-- les demandes, avec l'adresse où répondre : pour la développeuse seule
create or replace function public.oublis_recus() returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('membre', o.membre, 'prenom', m.prenom, 'adresse', u.email, 'cree', o.cree) order by o.cree), '[]'::json)
  from public.oublis o join public.membres m on m.id = o.membre join auth.users u on u.id = o.membre
  where public.est_developpeuse()
$$;

create or replace function public.retirer_oubli(m uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.oublis where membre = m and public.est_developpeuse()
$$;

revoke execute on function public.demander_passe(text), public.oublis_recus(), public.retirer_oubli(uuid) from public, anon, authenticated;
grant execute on function public.demander_passe(text) to anon, authenticated;
grant execute on function public.oublis_recus(), public.retirer_oubli(uuid) to authenticated;

select 'La demande « Mot de passe oublié ? » est active.' as resultat;
