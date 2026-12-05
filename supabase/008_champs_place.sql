-- Les champs créés par les membres, et la place qu'occupent les photos et notes vocales.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Après 007 ; peut être relancé sans rien effacer.

-- ---------------------------------------------------------------- champs partagés (lus par tous les membres)

create table if not exists public.champs (
  id text primary key check (id ~ '^x-[A-Za-z0-9_-]{1,60}$'),
  auteur uuid references public.membres (id) on delete set null,
  definition jsonb not null check (coalesce(char_length(definition ->> 'nom'), 0) between 1 and 80
    and coalesce(definition ->> 'type', '') in ('long', 'court', 'echelle', 'nombre', 'ouinon', 'choix', 'multi')
    and pg_column_size(definition) < 8000),
  retire boolean not null default false,             -- plus proposé ; les cas qui l'utilisent le gardent
  signale jsonb,
  cree timestamptz not null default now()
);

alter table public.champs enable row level security;
revoke all on public.champs from anon, authenticated;
grant select on public.champs to authenticated;
drop policy if exists "voir" on public.champs;
create policy "voir" on public.champs for select to authenticated using (public.est_actif());

-- créer un champ, ou corriger le sien : le type ne change plus, un signalement tombe avec la correction
create or replace function public.poser_champ(identifiant text, definition jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_actif() then raise exception 'non autorisé'; end if;
  insert into public.champs as c (id, auteur, definition) values (identifiant, auth.uid(), poser_champ.definition)
  on conflict (id) do update set definition = excluded.definition || jsonb_build_object('type', c.definition ->> 'type'), signale = null
  where c.auteur = auth.uid();
  if not found then raise exception 'non autorisé'; end if;
end $$;

create or replace function public.retirer_champ(identifiant text, oui boolean) returns void language sql security definer set search_path = '' as $$
  update public.champs set retire = oui where id = identifiant and auteur = auth.uid() and public.est_actif()
$$;

create or replace function public.signaler_champ(identifiant text, motif text) returns void language sql security definer set search_path = '' as $$
  update public.champs set signale = jsonb_build_object('par', auth.uid(), 'motif', left(motif, 300), 'date', (extract(epoch from now()) * 1000)::bigint)
  where id = identifiant and signale is null and auteur is distinct from auth.uid() and public.est_actif()
$$;

-- ---------------------------------------------------------------- la place des photos et notes vocales
-- Les textes restent. À 70 % de la place, les auteurs des cas clos ou sans activité depuis 12 mois sont prévenus ; 60 jours
-- plus tard, la développeuse peut effacer leurs pièces, les plus anciennes d'abord, jusqu'à repasser sous 70 % seulement.

alter table public.cas add column if not exists clos boolean not null default false;     -- le statut, lui, est chiffré

create table if not exists public.preavis (
  cas text primary key references public.cas (id) on delete cascade,
  depuis timestamptz not null default now()
);

create table if not exists public.pieces_effacees (
  cas text not null references public.cas (id) on delete cascade,
  piece text not null,
  le timestamptz not null default now(),
  primary key (cas, piece)
);

alter table public.preavis enable row level security;
alter table public.pieces_effacees enable row level security;
revoke all on public.preavis, public.pieces_effacees from anon, authenticated;     -- on n'y touche que par les fonctions

-- la place offerte : 1 Go
create or replace function public.quota_pieces() returns bigint language sql immutable set search_path = '' as $$ select 1000000000::bigint $$;

create or replace function public.octets_pieces() returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint from storage.objects where bucket_id = 'pieces'
$$;

-- un cas dont les pièces peuvent être réclamées : il en a, et il est clos ou sans activité depuis 12 mois
create or replace function public.cas_effacable(c text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cas x where x.id = c and (x.clos or x.activite < now() - interval '12 months'))
    and exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and split_part(o.name, '/', 1) = c)
$$;

-- les pièces dont le préavis est passé : les plus anciennes d'abord, tant que la place dépasse encore le seuil
create or replace function public.pieces_echues() returns setof text language sql stable security definer set search_path = '' as $$
  select q.nom from (
    select o.name as nom, coalesce(sum(coalesce((o.metadata ->> 'size')::bigint, 0))
      over (order by o.created_at, o.name rows between unbounded preceding and 1 preceding), 0) as avant
    from storage.objects o join public.preavis p on p.cas = split_part(o.name, '/', 1)
    where o.bucket_id = 'pieces' and p.depuis <= now() - interval '60 days' and public.cas_effacable(p.cas)
  ) q
  where (public.octets_pieces() - q.avant) * 10 >= public.quota_pieces() * 7
$$;

create or replace function public.piece_echue(chemin text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_developpeuse() and chemin in (select public.pieces_echues())
$$;

-- ce que le site demande à chaque visite ; les préavis se posent et se lèvent à ce moment-là
create or replace function public.place() returns json language plpgsql security definer set search_path = '' as $$
declare
  total bigint;
  plein boolean;
begin
  if not public.est_actif() then return null; end if;
  total := public.octets_pieces();
  plein := total * 10 >= public.quota_pieces() * 7;
  delete from public.preavis p where not plein or not public.cas_effacable(p.cas);
  if plein then
    insert into public.preavis (cas) select c.id from public.cas c where public.cas_effacable(c.id) on conflict do nothing;
  end if;
  return json_build_object('octets', total, 'quota', public.quota_pieces(),
    'miens', coalesce((select json_agg(json_build_object('cas', c.id, 'clos', c.clos, 'fin', p.depuis + interval '60 days'))
                       from public.cas c left join public.preavis p on p.cas = c.id where c.auteur = auth.uid()), '[]'::json),
    'effacees', coalesce((select json_agg(json_build_object('cas', e.cas, 'piece', e.piece, 'le', e.le))
                          from public.pieces_effacees e where public.voit_cas(e.cas)), '[]'::json),
    'echues', case when public.est_developpeuse() then coalesce((select json_agg(n) from public.pieces_echues() n), '[]'::json) else '[]'::json end);
end $$;

create or replace function public.noter_clos(identifiant text, oui boolean) returns void language sql security definer set search_path = '' as $$
  update public.cas set clos = oui where id = identifiant and auteur = auth.uid()
$$;

-- après l'effacement : on note ce qui n'est vraiment plus là, et les appareils rechargent ces cas
create or replace function public.noter_effacees(noms text[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_developpeuse() then raise exception 'non autorisé'; end if;
  insert into public.pieces_effacees (cas, piece)
  select split_part(n, '/', 1), split_part(n, '/', 2) from unnest(noms) n
  where exists (select 1 from public.cas where id = split_part(n, '/', 1))
    and not exists (select 1 from storage.objects o where o.bucket_id = 'pieces' and o.name = n)
  on conflict do nothing;
  update public.cas set tampon = nextval('public.cas_tampon') where id in (select split_part(n, '/', 1) from unnest(noms) n);
end $$;

-- la développeuse peut retirer les pièces échues, même d'un cas qui ne lui est pas ouvert (elle ne peut pas les lire)
drop policy if exists "pieces voir echues" on storage.objects;
create policy "pieces voir echues" on storage.objects for select to authenticated
  using (bucket_id = 'pieces' and public.piece_echue(name));
drop policy if exists "pieces retirer echues" on storage.objects;
create policy "pieces retirer echues" on storage.objects for delete to authenticated
  using (bucket_id = 'pieces' and public.piece_echue(name));

revoke execute on function public.poser_champ(text, jsonb), public.retirer_champ(text, boolean), public.signaler_champ(text, text),
  public.quota_pieces(), public.octets_pieces(), public.cas_effacable(text), public.pieces_echues(), public.piece_echue(text),
  public.place(), public.noter_clos(text, boolean), public.noter_effacees(text[])
  from public, anon, authenticated;
grant execute on function public.poser_champ(text, jsonb), public.retirer_champ(text, boolean), public.signaler_champ(text, text),
  public.piece_echue(text), public.place(), public.noter_clos(text, boolean), public.noter_effacees(text[])
  to authenticated;

select 'Les champs partagés et la jauge de place sont prêts.' as resultat;
