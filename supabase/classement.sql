-- Layrical : classement des builds entre joueurs volontaires (accord du propriétaire le 31/12/2026).
-- Gardé : pseudo choisi, personnage, note, eidolons, cône, date. Jamais l'UID. S'inscrire = une ligne dans classement_joueurs ; se retirer = la supprimer,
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
