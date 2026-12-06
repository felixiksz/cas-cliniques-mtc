-- Les messages envoyés avant le chiffrement sont enregistrés en clair. Chaque personne peut remplacer les siens par leur
-- version chiffrée ; le site le fait tout seul quand elle ouvre « Messages ». Après 006.
-- À exécuter dans Supabase : SQL Editor, coller tout, Run. Peut être relancé sans rien effacer.

create or replace function public.chiffrer_ancien_message(m uuid, message text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actuel text;
  cible uuid;
  boite jsonb;
begin
  select texte, a into actuel, cible from public.messages where id = m and de = auth.uid();
  if not found then raise exception 'non autorisé'; end if;
  -- déjà chiffré : rien à faire
  begin
    boite := actuel::jsonb;
    if (boite ->> 'v') = '1' and (boite ->> 'data') is not null then return; end if;
  exception when others then null;
  end;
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
  update public.messages set texte = message where id = m and de = auth.uid();
end $$;

revoke execute on function public.chiffrer_ancien_message(uuid, text) from public, anon, authenticated;
grant execute on function public.chiffrer_ancien_message(uuid, text) to authenticated;

select 'Les anciens messages se chiffrent.' as resultat;
