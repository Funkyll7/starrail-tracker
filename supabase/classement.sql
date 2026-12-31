-- Layrical : classement des builds entre joueurs volontaires (accord du propriétaire le 31/12/2026).
-- Gardé : nom du compte connecté (Discord ou Google), personnage, note, eidolons, cône, date. Jamais l'UID. S'inscrire = une ligne dans classement_joueurs ; se retirer = la supprimer,
-- les notes partent avec elle. Chacun ne lit et n'écrit que ses lignes : les autres ne sont vus qu'à travers les deux fonctions, sans user_id.
create table if not exists public.classement_joueurs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pseudo text not null check (char_length(pseudo) between 2 and 20 and pseudo = btrim(pseudo) and pseudo !~ '[[:cntrl:]]' and pseudo !~ '[0-9]{9}'), -- neuf chiffres : un UID
  depuis timestamptz not null default now()
);
create unique index if not exists classement_joueurs_pseudo on public.classement_joueurs (lower(pseudo));

create table if not exists public.classement_notes (
  user_id uuid not null references public.classement_joueurs(user_id) on delete cascade,
  perso text not null check (perso ~ '^[a-z0-9]{2,24}$'),
  banc text not null check (char_length(banc) between 1 and 12),
  note numeric(5,3) not null check (note between 0 and 3), -- 1 = l'équipement de référence, à eidolons et cône égaux
  eidolon smallint not null check (eidolon between 0 and 6),
  cone text check (cone ~ '^[0-9]{5}$'),
  s smallint check (s between 1 and 5),
  maj timestamptz not null default now(),
  primary key (user_id, perso)
);
create index if not exists classement_notes_rang on public.classement_notes (banc, perso, note desc);

alter table public.classement_joueurs enable row level security;
alter table public.classement_notes enable row level security;
revoke all on public.classement_joueurs, public.classement_notes from anon, authenticated;
grant select, insert, update, delete on public.classement_joueurs, public.classement_notes to authenticated;
create policy "sa ligne" on public.classement_joueurs for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ses notes" on public.classement_notes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Place de chacun de mes personnages ; notes égales = même place.
create or replace function public.classement_places(p_banc text)
returns table (perso text, place bigint, total bigint)
language sql stable security definer set search_path = '' as $$
  select m.perso, 1 + count(*) filter (where a.note > m.note), count(*)
  from public.classement_notes m join public.classement_notes a on a.banc = m.banc and a.perso = m.perso
  where m.user_id = auth.uid() and m.banc = p_banc group by m.perso;
$$;
-- Les 50 premiers d'un personnage.
create or replace function public.classement_liste(p_perso text, p_banc text)
returns table (place bigint, pseudo text, note numeric, eidolon smallint, cone text, s smallint, maj timestamptz, moi boolean)
language sql stable security definer set search_path = '' as $$
  select rank() over (order by n.note desc), j.pseudo, n.note, n.eidolon, n.cone, n.s, n.maj, n.user_id is not distinct from auth.uid()
  from public.classement_notes n join public.classement_joueurs j using (user_id)
  where n.perso = p_perso and n.banc = p_banc order by n.note desc, n.maj limit 50;
$$;
revoke all on function public.classement_places(text), public.classement_liste(text, text) from public, anon;
grant execute on function public.classement_places(text), public.classement_liste(text, text) to authenticated;

-- Pseudo imposé (demande du propriétaire, 31/12/2026) : le nom du compte Discord ou Google, lu dans auth.identities, que le joueur ne peut pas écrire
-- (auth.users.raw_user_meta_data, lui, se change depuis le navigateur). Personne n'écrit plus la table : l'inscription passe par classement_inscrire().
alter table public.classement_joueurs drop constraint if exists classement_joueurs_pseudo_check;
alter table public.classement_joueurs add constraint classement_joueurs_pseudo_check
  check (char_length(pseudo) between 2 and 40 and pseudo = btrim(pseudo) and pseudo !~ '[[:cntrl:]]' and pseudo !~ '[0-9]{9}' and pseudo !~ '@');
revoke insert, update on public.classement_joueurs from authenticated;

-- Le nom qui sera montré ; null : aucun nom convenable (jamais l'e-mail). Discord d'abord : ses noms sont uniques. Nom déjà pris : « Nom (2) ».
create or replace function public.classement_nom()
returns text language plpgsql stable security definer set search_path = '' as $$
declare b text; n text; i int := 1;
begin
  select pseudo into n from public.classement_joueurs where user_id = auth.uid();
  if n is not null then return n; end if;
  select btrim(left(btrim(regexp_replace(coalesce(nullif(identity_data->>'full_name', ''), identity_data->>'name'), '[[:cntrl:][:space:]]+', ' ', 'g')), 34)) into b
  from auth.identities where user_id = auth.uid() and provider in ('discord', 'google') order by provider, created_at limit 1;
  if b is null or char_length(b) < 2 or b ~ '[0-9]{9}' or b ~ '@' then return null; end if;
  n := b;
  while exists (select 1 from public.classement_joueurs where lower(pseudo) = lower(n)) loop i := i + 1; n := b || ' (' || i || ')'; end loop;
  return n;
end $$;
create or replace function public.classement_inscrire()
returns text language plpgsql security definer set search_path = '' as $$
declare n text := public.classement_nom();
begin
  if n is null then raise exception 'nom' using errcode = '23514'; end if;
  insert into public.classement_joueurs (user_id, pseudo) values (auth.uid(), n) on conflict (user_id) do nothing;
  return n;
end $$;
revoke all on function public.classement_nom(), public.classement_inscrire() from public, anon;
grant execute on function public.classement_nom(), public.classement_inscrire() to authenticated;
