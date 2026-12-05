-- Messages privés entre membres, derrière l'enveloppe. Aucune adresse n'est montrée à personne.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Après 002 ; peut être relancé sans rien effacer.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  de uuid not null references public.membres (id) on delete cascade,
  a uuid not null references public.membres (id) on delete cascade,
  texte text not null check (char_length(btrim(texte)) between 1 and 2000),
  cree timestamptz not null default now(),
  lu boolean not null default false,
  garde_de boolean not null default true,        -- faux quand l'expéditeur l'a effacé de son côté
  garde_a boolean not null default true,         -- de même pour le destinataire
  check (de <> a)
);

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;     -- on n'y touche que par les fonctions ci-dessous

-- ce que la personne connectée a envoyé ou reçu, et n'a pas effacé de son côté
create or replace function public.mes_messages() returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('id', m.id, 'de', m.de, 'a', m.a, 'texte', m.texte, 'cree', m.cree, 'lu', m.lu) order by m.cree), '[]'::json)
  from public.messages m
  where (m.de = auth.uid() and m.garde_de) or (m.a = auth.uid() and m.garde_a)
$$;

-- un membre écrit à un membre ; sans destinataire : à la développeuse, même avant d'être confirmé
create or replace function public.ecrire(destinataire uuid, message text) returns void language plpgsql security definer set search_path = '' as $$
declare
  cible uuid := coalesce(destinataire, (select id from public.membres where developpeuse and actif order by cree limit 1));
begin
  if not exists (select 1 from public.membres where id = auth.uid())
    or not exists (select 1 from public.membres where id = cible and actif and (developpeuse or public.est_actif())) then
    raise exception 'non autorisé';
  end if;
  insert into public.messages (de, a, texte) values (auth.uid(), cible, btrim(message));
end $$;

create or replace function public.lire_messages(de_qui uuid) returns void language sql security definer set search_path = '' as $$
  update public.messages set lu = true where a = auth.uid() and de = de_qui and not lu
$$;

-- chacun efface de son côté ; le message ne quitte la base que lorsque les deux l'ont effacé
create or replace function public.effacer_message(m uuid) returns void language sql security definer set search_path = '' as $$
  update public.messages set garde_de = garde_de and de is distinct from auth.uid(), garde_a = garde_a and a is distinct from auth.uid()
  where id = m and (de = auth.uid() or a = auth.uid());
  delete from public.messages where id = m and not garde_de and not garde_a;
$$;

revoke execute on function public.mes_messages(), public.ecrire(uuid, text), public.lire_messages(uuid), public.effacer_message(uuid) from public, anon, authenticated;
grant execute on function public.mes_messages(), public.ecrire(uuid, text), public.lire_messages(uuid), public.effacer_message(uuid) to authenticated;

select 'Les messages privés sont actifs.' as resultat;
