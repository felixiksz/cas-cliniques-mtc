-- Messages chiffrés de bout en bout : la base ne garde que des textes illisibles pour elle.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Après 005 ; peut être relancé sans rien effacer.

-- à chaque membre une paire de clés. La clé privée n'arrive ici que chiffrée avec le mot de passe, sur l'appareil.
create table if not exists public.cles (
  membre uuid primary key references public.membres (id) on delete cascade,
  publique text not null check (publique ~ '^[A-Za-z0-9+/]{80,120}={0,2}$'),
  coffre jsonb not null check (pg_column_size(coffre) < 4000),
  coffre_avant jsonb check (pg_column_size(coffre_avant) < 4000),     -- le temps d'un changement de mot de passe
  maj timestamptz not null default now()
);

alter table public.cles enable row level security;
revoke all on public.cles from anon, authenticated;     -- on n'y touche que par les fonctions ci-dessous

-- le coffre ne se lit que par la personne à qui il est
create or replace function public.mon_coffre() returns json language sql stable security definer set search_path = '' as $$
  select (select json_build_object('publique', publique, 'coffre', coffre, 'coffre_avant', coffre_avant) from public.cles where membre = auth.uid())
$$;

create or replace function public.ranger_coffre(publique text, coffre jsonb, coffre_avant jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.cles (membre, publique, coffre, coffre_avant)
  select auth.uid(), ranger_coffre.publique, ranger_coffre.coffre, ranger_coffre.coffre_avant
  where exists (select 1 from public.membres where id = auth.uid())
  on conflict (membre) do update set publique = excluded.publique, coffre = excluded.coffre, coffre_avant = excluded.coffre_avant, maj = now()
$$;

-- les clés publiques : toutes pour un membre confirmé ; avant cela, la sienne et celle de la développeuse
create or replace function public.cles_publiques() returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('membre', c.membre, 'publique', c.publique, 'developpeuse', m.developpeuse) order by m.cree), '[]'::json)
  from public.cles c join public.membres m on m.id = c.membre
  where exists (select 1 from public.membres where id = auth.uid())
    and (public.est_actif() or (m.developpeuse and m.actif) or m.id = auth.uid())
$$;

-- un message chiffré est plus long que son texte
alter table public.messages drop constraint if exists messages_texte_check;
alter table public.messages add constraint messages_texte_check check (char_length(btrim(texte)) between 1 and 20000);

-- désormais seul un message chiffré avec les clés en cours des deux personnes est accepté
create or replace function public.ecrire(destinataire uuid, message text) returns void language plpgsql security definer set search_path = '' as $$
declare
  cible uuid := coalesce(destinataire, (select id from public.membres where developpeuse and actif order by cree limit 1));
  boite jsonb;
begin
  if not exists (select 1 from public.membres where id = auth.uid())
    or not exists (select 1 from public.membres where id = cible and actif and (developpeuse or public.est_actif())) then
    raise exception 'non autorisé';
  end if;
  begin
    boite := message::jsonb;
  exception when others then
    raise exception 'message non chiffré';
  end;
  if (boite ->> 'v') is distinct from '1' or boite ->> 'iv' is null or boite ->> 'data' is null or boite ->> 'de' is null or boite ->> 'a' is null
    or (boite ->> 'de') is distinct from (select publique from public.cles where membre = auth.uid())
    or (boite ->> 'a') is distinct from (select publique from public.cles where membre = cible) then
    raise exception 'message non chiffré';
  end if;
  insert into public.messages (de, a, texte) values (auth.uid(), cible, message);
end $$;

revoke execute on function public.mon_coffre(), public.ranger_coffre(text, jsonb, jsonb), public.cles_publiques(), public.ecrire(uuid, text) from public, anon, authenticated;
grant execute on function public.mon_coffre(), public.ranger_coffre(text, jsonb, jsonb), public.cles_publiques(), public.ecrire(uuid, text) to authenticated;

select 'Les messages sont chiffrés.' as resultat;
