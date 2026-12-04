-- Une table sans aucune donnée personnelle, lue tous les deux jours pour que le projet gratuit ne soit pas mis en pause.
-- À exécuter une fois dans Supabase : SQL Editor, coller, Run.
create table if not exists public.eveil (id smallint primary key, note text not null);
alter table public.eveil enable row level security;
drop policy if exists "lecture ouverte" on public.eveil;
create policy "lecture ouverte" on public.eveil for select to anon, authenticated using (true);
grant select on public.eveil to anon, authenticated;
insert into public.eveil (id, note) values (1, 'éveil') on conflict (id) do nothing;
