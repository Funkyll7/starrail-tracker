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

-- Page Classement (demande du propriétaire, 31/12/2026) : quatre catégories par personnage, quelques statistiques, et les conditions tenues ici.
-- La base lit elle-même le compte enregistré du joueur (public.comptes) : statistiques importées, eidolons, cône signature porté ou dans son inventaire.
-- Limite : un joueur peut écrire ce qu'il veut dans son propre compte. Seule une lecture HoYoLAB faite par le serveur prouverait davantage.
-- Les notes d'avant deviennent « avant » : gardées, plus montrées (elles ne mesuraient que les reliques), remplacées au premier envoi.
alter table public.classement_notes add column if not exists cat text not null default 'avant' check (cat in ('avant', 'e0s0', 'e0s1', 'e2s1', 'libre'));
alter table public.classement_notes add column if not exists stats jsonb not null default '{}';
alter table public.classement_notes drop constraint if exists classement_notes_note_check;
alter table public.classement_notes add constraint classement_notes_note_check check (note between 0 and 99);
alter table public.classement_notes drop constraint if exists classement_notes_pkey;
alter table public.classement_notes add primary key (user_id, perso, cat);
drop index if exists public.classement_notes_rang;
create index classement_notes_rang on public.classement_notes (banc, perso, cat, note desc);
revoke insert, update on public.classement_notes from authenticated;

-- Photo de profil (demande du propriétaire, 31/12/2026) : celle que le joueur montre déjà sur Layrical, soit le personnage choisi (son identifiant du jeu), soit la photo
-- de son compte Discord ou Google. La base la lit elle-même. Elle n'est gardée qu'une fois montrée au joueur, qui valide ; null : personne ne la voit.
alter table public.classement_joueurs add column if not exists photo text;
alter table public.classement_joueurs drop constraint if exists classement_joueurs_photo_check;
alter table public.classement_joueurs add constraint classement_joueurs_photo_check
  check (photo ~ '^([0-9]{4}|https://(cdn[.]discordapp[.]com/(avatars|embed/avatars)|lh3[.]googleusercontent[.]com)/[A-Za-z0-9/_.=-]{1,255})$');
-- Photo du classement : celle du compte Layrical, relue chaque jour à 5 h, heure de Paris (demande du propriétaire, 31/12/2026).
-- Le personnage choisi dans « Mon profil », sinon la photo du dernier compte Discord ou Google utilisé pour se connecter. Seulement pour les inscrits, prévenus avant de participer.
create or replace function public.classement_photo_de(qui uuid)
returns text language sql stable security definer set search_path = '' as $$
  select x.p from (
    select 0 rang, c.data -> 'joueur' ->> 'photo' p from public.comptes c where c.user_id = qui and c.data -> 'joueur' ->> 'photo' ~ '^[0-9]{4}$'
    union all
    select 1, i.u from (select coalesce(nullif(identity_data ->> 'avatar_url', ''), identity_data ->> 'picture') u from auth.identities
      where user_id = qui and provider in ('discord', 'google') order by last_sign_in_at desc nulls last, provider limit 1) i
    where i.u ~ '^https://(cdn[.]discordapp[.]com/(avatars|embed/avatars)|lh3[.]googleusercontent[.]com)/[A-Za-z0-9/_.=-]{1,255}$') x
  order by x.rang limit 1;
$$;
-- Sinon n'importe qui lirait la photo de n'importe quel compte.
revoke all on function public.classement_photo_de(uuid) from public, anon, authenticated;
create or replace function public.classement_photo()
returns text language sql stable security definer set search_path = '' as $$ select public.classement_photo_de(auth.uid()); $$;
revoke all on function public.classement_photo() from public, anon;
grant execute on function public.classement_photo() to authenticated;

-- S'inscrire, ou remettre sa photo à jour.
create or replace function public.classement_inscrire()
returns text language plpgsql security definer set search_path = '' as $$
declare n text := public.classement_nom();
begin
  if n is null then raise exception 'nom' using errcode = '23514'; end if;
  insert into public.classement_joueurs (user_id, pseudo, photo) values (auth.uid(), n, public.classement_photo()) on conflict (user_id) do update set photo = excluded.photo;
  return n;
end $$;

-- Personnages classés : identifiants du jeu, cône signature (null : aucun) et son nom dans l'inventaire du site. Lignes écrites par tools/signatures.mjs.
create table if not exists public.classement_persos (perso text primary key, jeu text[] not null, cone text, cat text);
alter table public.classement_persos enable row level security;
revoke all on public.classement_persos from anon, authenticated;
insert into public.classement_persos (perso, jeu, cone, cat) values
  ('acheron', '{1308}', '23024', 'j23024'),
  ('aglaea', '{1402}', '23036', 'woven'),
  ('aion', '{1511}', '23065', 'j23065'),
  ('anaxa', '{1405}', '23041', 'j23041'),
  ('archer', '{1015}', '23046', 'j23046'),
  ('argenti', '{1302}', '23018', 'j23018'),
  ('arlan', '{1008}', null, null),
  ('ashveil', '{1504}', '23056', 'j23056'),
  ('asta', '{1009}', null, null),
  ('astrayao', '{1515}', '23067', 'j23067'),
  ('aventurine', '{1304}', '23023', 'j23023'),
  ('avw', '{1513}', '23064', 'j23064'),
  ('bailu', '{1211}', '23013', 'timewaits'),
  ('blackswan', '{1307}', '23022', 'j23022'),
  ('blade', '{1205}', '23009', 'j23009'),
  ('bladem', '{1507}', '23059', 'j23059'),
  ('boothill', '{1315}', '23027', 'j23027'),
  ('bronya', '{1101}', '23003', 'btbio'),
  ('castorice', '{1407}', '23040', 'mfmb'),
  ('cerydra', '{1412}', '23048', 'j23048'),
  ('cipher', '{1406}', '23043', 'j23043'),
  ('clara', '{1107}', '23002', 'j23002'),
  ('cyrene', '{1415}', '23052', 'j23052'),
  ('dahlia', '{1321}', '23050', 'j23050'),
  ('danheng', '{1002}', null, null),
  ('danhengpt', '{1414}', '23051', 'j23051'),
  ('dhil', '{1213}', '23015', 'j23015'),
  ('ellen', '{1514}', '23066', 'j23066'),
  ('evanescia', '{1505}', '23058', 'j23058'),
  ('feixiao', '{1220}', '23031', 'j23031'),
  ('fugue', '{1225}', '23035', 'j23035'),
  ('fuxuan', '{1208}', '23011', 'j23011'),
  ('gallagher', '{1301}', null, null),
  ('gepard', '{1104}', '23005', 'j23005'),
  ('gilgamesh', '{1509}', '23062', 'j23062'),
  ('guinaifen', '{1210}', null, null),
  ('hanya', '{1215}', null, null),
  ('herta', '{1013}', null, null),
  ('himeko', '{1003}', '23000', 'j23000'),
  ('himekonova', '{1510}', '23060', 'j23060'),
  ('hook', '{1109}', null, null),
  ('huohuo', '{1217}', '23017', 'nightfright'),
  ('hyacine', '{1409}', '23042', 'j23042'),
  ('hysilens', '{1410}', '23047', 'j23047'),
  ('jade', '{1314}', '23028', 'j23028'),
  ('jiaoqiu', '{1218}', '23029', 'j23029'),
  ('jingliu', '{1212}', '23014', 'j23014'),
  ('jingyuan', '{1204}', '23010', 'j23010'),
  ('kafka', '{1005}', '23006', 'j23006'),
  ('lingsha', '{1222}', '23032', 'j23032'),
  ('luciole', '{1310}', '23025', 'j23025'),
  ('luka', '{1111}', null, null),
  ('luocha', '{1203}', '23008', 'echoes'),
  ('lynx', '{1110}', null, null),
  ('march', '{1224}', null, null),
  ('march7p', '{1001}', null, null),
  ('mcdestru', '{8001,8002}', null, null),
  ('mcelation', '{8009,8010}', null, null),
  ('mcharmo', '{8005,8006}', null, null),
  ('mcpreserv', '{8003,8004}', null, null),
  ('micha', '{1312}', null, null),
  ('moze', '{1223}', null, null),
  ('mydei', '{1404}', '23039', 'j23039'),
  ('natasha', '{1105}', null, null),
  ('nocterna', '{1413}', '23049', 'evernight'),
  ('pela', '{1106}', null, null),
  ('perle', '{1503}', '23055', 'j23055'),
  ('phainon', '{1408}', '23044', 'j23044'),
  ('qingque', '{1201}', null, null),
  ('rappa', '{1317}', '23033', 'j23033'),
  ('ratio', '{1305}', '23020', 'j23020'),
  ('rin', '{1508}', '23061', 'j23061'),
  ('rmc', '{8007,8008}', null, null),
  ('robin', '{1309}', '23026', 'j23026'),
  ('robinest', '{1512}', '23063', 'j23063'),
  ('ruanmei', '{1303}', '23019', 'psim'),
  ('saber', '{1014}', '23045', 'j23045'),
  ('sampo', '{1108}', null, null),
  ('seele', '{1102}', '23001', 'j23001'),
  ('serval', '{1103}', null, null),
  ('silverwolf', '{1006}', '23007', 'j23007'),
  ('sparkle', '{1306}', '23021', 'earthly'),
  ('sparxie', '{1501}', '23053', 'j23053'),
  ('sunday', '{1313}', '23034', 'j23034'),
  ('sushang', '{1206}', null, null),
  ('sw999', '{1506}', '23057', 'j23057'),
  ('theherta', '{1401}', '23037', 'j23037'),
  ('tingyun', '{1202}', null, null),
  ('topaz', '{1112}', '23016', 'j23016'),
  ('tribbie', '{1403}', '23038', 'iftime'),
  ('welt', '{1004}', '23004', 'j23004'),
  ('xueyi', '{1214}', null, null),
  ('yanqing', '{1209}', '23012', 'j23012'),
  ('yaoguang', '{1502}', '23054', 'j23054'),
  ('yukong', '{1207}', null, null),
  ('yunli', '{1221}', '23030', 'j23030')
on conflict (perso) do update set jeu = excluded.jeu, cone = excluded.cone, cat = excluded.cat;

-- Notes d'un ou plusieurs personnages : [{ id, perso, cat, note, stats }]. Rend le nombre de lignes acceptées ; une catégorie sans droit est ignorée.
create or replace function public.classement_envoyer(p_banc text, p_notes jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); d jsonb; x jsonb; v jsonb; k record; n int := 0; vus text[] := '{}'; e int; st jsonb;
begin
  if moi is null or not exists (select 1 from public.classement_joueurs where user_id = moi) then raise exception 'pas inscrit' using errcode = '42501'; end if;
  if jsonb_typeof(p_notes) is distinct from 'array' or jsonb_array_length(p_notes) > 600 then raise exception 'notes' using errcode = '22023'; end if;
  select data into d from public.comptes where user_id = moi;
  for x in select * from jsonb_array_elements(p_notes) loop
    v := d -> 'personnages' -> (x ->> 'id');
    select * into k from public.classement_persos p where p.perso = x ->> 'perso';
    continue when not found or v is null or coalesce(v ->> 'source', '') not in ('hoyolab', 'uid') or not coalesce(v ->> 'gameId', '') = any (k.jeu);
    continue when coalesce(x ->> 'cat', '') not in ('e0s0', 'e0s1', 'e2s1', 'libre') or coalesce(jsonb_typeof(x -> 'note'), '') <> 'number';
    e := case when v ->> 'eidolon' ~ '^[0-6]$' then (v ->> 'eidolon')::int else 0 end;
    if x ->> 'cat' in ('e0s1', 'e2s1') then
      continue when k.cone is null or (x ->> 'cat' = 'e2s1' and e < 2);
      continue when not exists (select 1 from jsonb_each(d -> 'personnages') a where a.value -> 'cone' ->> 'idJeu' = k.cone)
        and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d -> 'cones') = 'array' then d -> 'cones' else '[]' end) c
          where c.value ->> 'id' in (k.cat, 'j' || k.cone) and coalesce(c.value ->> 'n', '1') <> '0');
    end if;
    select coalesce(jsonb_object_agg(s.key, round((s.value #>> '{}')::numeric, 1)), '{}') into st
      from jsonb_each(case when jsonb_typeof(x -> 'stats') = 'object' then x -> 'stats' else '{}' end) s
      where s.key in ('atk', 'hp', 'def', 'spd', 'cr', 'cd', 'brk', 'elation', 'ehr', 'res', 'err', 'heal', 'dmg', 'utiles')
        and case when jsonb_typeof(s.value) = 'number' then (s.value #>> '{}')::numeric between 0 and 99999 else false end;
    if not k.perso = any (vus) then delete from public.classement_notes where user_id = moi and perso = k.perso; vus := vus || k.perso; end if;
    insert into public.classement_notes (user_id, perso, banc, cat, note, eidolon, cone, s, stats)
    values (moi, k.perso, p_banc, x ->> 'cat', least(99, greatest(0, (x ->> 'note')::numeric)), e,
      case when v -> 'cone' ->> 'idJeu' ~ '^[0-9]{5}$' then v -> 'cone' ->> 'idJeu' end, case when v -> 'cone' ->> 's' ~ '^[1-5]$' then (v -> 'cone' ->> 's')::int end, st)
    on conflict (user_id, perso, cat) do update set banc = excluded.banc, note = excluded.note, stats = excluded.stats, maj = now();
    n := n + 1;
  end loop;
  return n;
end $$;

drop function if exists public.classement_places(text);
drop function if exists public.classement_liste(text, text);
drop function if exists public.classement_liste(text, text, text);
drop function if exists public.classement_premiers(text);
-- Mes places, par personnage et par catégorie ; notes égales = même place.
create or replace function public.classement_places(p_banc text)
returns table (perso text, cat text, place bigint, total bigint)
language sql stable security definer set search_path = '' as $$
  select m.perso, m.cat, 1 + count(*) filter (where a.note > m.note), count(*)
  from public.classement_notes m join public.classement_notes a on a.banc = m.banc and a.perso = m.perso and a.cat = m.cat
  where m.user_id = auth.uid() and m.banc = p_banc and m.cat <> 'avant' group by m.perso, m.cat;
$$;
-- Les 50 premiers d'un personnage dans une catégorie, et moi si je suis plus loin.
create or replace function public.classement_liste(p_perso text, p_banc text, p_cat text)
returns table (place bigint, pseudo text, note numeric, eidolon smallint, cone text, s smallint, stats jsonb, maj timestamptz, moi boolean, total bigint, photo text)
language sql stable security definer set search_path = '' as $$
  select l.place, l.pseudo, l.note, l.eidolon, l.cone, l.s, l.stats, l.maj, l.moi, l.total, l.photo from (
    select rank() over (order by n.note desc) place, row_number() over (order by n.note desc, n.maj) ligne, count(*) over () total,
      j.pseudo, n.note, n.eidolon, n.cone, n.s, n.stats, n.maj, n.user_id is not distinct from auth.uid() moi, j.photo
    from public.classement_notes n join public.classement_joueurs j using (user_id)
    where n.perso = p_perso and n.banc = p_banc and n.cat = p_cat and p_cat <> 'avant') l
  where l.ligne <= 50 or l.moi order by l.ligne;
$$;
-- Le premier de chaque personnage dans chaque catégorie, et combien y participent.
create or replace function public.classement_premiers(p_banc text)
returns table (perso text, cat text, pseudo text, note numeric, total bigint, photo text)
language sql stable security definer set search_path = '' as $$
  select distinct on (n.perso, n.cat) n.perso, n.cat, j.pseudo, n.note, count(*) over (partition by n.perso, n.cat), j.photo
  from public.classement_notes n join public.classement_joueurs j using (user_id)
  where n.banc = p_banc and n.cat <> 'avant' order by n.perso, n.cat, n.note desc, n.maj;
$$;
revoke all on function public.classement_envoyer(text, jsonb), public.classement_places(text), public.classement_liste(text, text, text), public.classement_premiers(text) from public, anon;
grant execute on function public.classement_envoyer(text, jsonb), public.classement_places(text), public.classement_liste(text, text, text), public.classement_premiers(text) to authenticated;

create extension if not exists pg_cron;
-- L'horloge de la base est en temps universel : 3 h et 4 h, et seul le passage qui tombe à 5 h à Paris agit, été comme hiver.
select cron.schedule('classement-photos', '0 3,4 * * *', $$
  update public.classement_joueurs j set photo = x.p from (select user_id, public.classement_photo_de(user_id) p from public.classement_joueurs) x
  where x.user_id = j.user_id and j.photo is distinct from x.p and extract(hour from now() at time zone 'Europe/Paris') = 5 $$);
