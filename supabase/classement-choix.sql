-- Layrical : le classement des joueurs, oui ou non (demande du propriétaire, 31/12/2026). À lancer après classement.sql, dans l'éditeur SQL de Supabase.
-- Tout passe ou rien ne passe ; le relancer ne change rien. Aucune note n'est envoyée ni effacée ici. Les joueurs déjà inscrits le restent, avec le même nom et la même photo.
begin;
-- La réponse de chaque joueur. Pas de ligne : jamais répondu, donc rien ne part. Seule classement_choisir() l'écrit.
create table if not exists public.classement_choix (
  user_id uuid primary key references auth.users(id) on delete cascade,
  oui boolean not null,
  nom_compte boolean not null default false,   -- montrer le vrai nom du compte Google
  photo_compte boolean not null default false, -- montrer la vraie photo du compte Discord ou Google
  maj timestamptz not null default now()
);
alter table public.classement_choix enable row level security;
revoke all on public.classement_choix from public, anon, authenticated;
-- Déjà inscrits : ils avaient vu et accepté leur nom et leur photo.
insert into public.classement_choix (user_id, oui, nom_compte, photo_compte) select user_id, true, true, true from public.classement_joueurs on conflict (user_id) do nothing;

-- Sans oui, personne n'entre au classement, par aucun chemin. Une inscription effacée vaut non : elle ne revient jamais seule.
create or replace function public.classement_garde() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.classement_choix set oui = false, maj = now() where user_id = old.user_id and oui;
    return old;
  end if;
  if not exists (select 1 from public.classement_choix where user_id = new.user_id and oui) then raise exception 'pas de oui' using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function public.classement_garde() from public, anon, authenticated;
drop trigger if exists classement_garde on public.classement_joueurs;
create trigger classement_garde before insert or delete on public.classement_joueurs for each row execute function public.classement_garde();

-- Nom montré. Discord : son pseudo Discord. Google : son pseudo de jeu, sinon un nom neutre ; son vrai nom seulement s'il l'a choisi (`vrai`).
create or replace function public.classement_nom_pour(qui uuid, vrai boolean)
returns text language plpgsql stable security definer set search_path = '' as $$
declare b text; n text; f text; i int := 1;
begin
  select i0.provider, coalesce(nullif(i0.identity_data ->> 'full_name', ''), i0.identity_data ->> 'name') into f, b
    from auth.identities i0 where i0.user_id = qui and i0.provider in ('discord', 'google') order by i0.provider, i0.created_at limit 1;
  if f is distinct from 'discord' and not vrai then select c.data -> 'joueur' ->> 'pseudo' into b from public.comptes c where c.user_id = qui; end if;
  b := btrim(left(btrim(regexp_replace(b, '[[:cntrl:][:space:]]+', ' ', 'g')), 34));
  if b is null or char_length(b) < 2 or b ~ '[0-9]{9}' or b ~ '@' then b := 'Layrical ' || upper(substr(md5('classement' || qui::text), 1, 5)); end if;
  n := b;
  while exists (select 1 from public.classement_joueurs j where lower(j.pseudo) = lower(n) and j.user_id <> qui) loop i := i + 1; n := b || ' (' || i || ')'; end loop;
  return n;
end $$;
-- Photo montrée : le personnage choisi dans « Mon profil » ; sinon la vraie photo du compte, s'il l'a choisie (`vraie`) ; sinon un de ses personnages.
create or replace function public.classement_photo_pour(qui uuid, vraie boolean)
returns text language sql stable security definer set search_path = '' as $$
  select x.p from (
    select 0 rang, 0 niveau, c.data -> 'joueur' ->> 'photo' p from public.comptes c where c.user_id = qui and c.data -> 'joueur' ->> 'photo' ~ '^[0-9]{4}$'
    union all
    select 1, 0, i.u from (select coalesce(nullif(identity_data ->> 'avatar_url', ''), identity_data ->> 'picture') u from auth.identities
      where user_id = qui and provider in ('discord', 'google') order by last_sign_in_at desc nulls last, provider limit 1) i
    where vraie and i.u ~ '^https://(cdn[.]discordapp[.]com/(avatars|embed/avatars)|lh3[.]googleusercontent[.]com)/[A-Za-z0-9/_.=-]{1,255}$'
    union all
    select 2, case when a.value ->> 'niveau' ~ '^[0-9]{1,2}$' then (a.value ->> 'niveau')::int else 0 end, a.value ->> 'gameId'
      from public.comptes c, jsonb_each(case when jsonb_typeof(c.data -> 'personnages') = 'object' then c.data -> 'personnages' else '{}' end) a
      where c.user_id = qui and a.value ->> 'gameId' ~ '^[0-9]{4}$' and coalesce(a.value ->> 'supprime', 'false') = 'false') x
  order by x.rang, x.niveau desc, x.p limit 1;
$$;
revoke all on function public.classement_nom_pour(uuid, boolean), public.classement_photo_pour(uuid, boolean) from public, anon, authenticated;
-- Lue chaque jour à 5 h par la tâche déjà en place : elle suit maintenant le choix du joueur.
create or replace function public.classement_photo_de(qui uuid)
returns text language sql stable security definer set search_path = '' as $$
  select public.classement_photo_pour(qui, coalesce((select photo_compte from public.classement_choix where user_id = qui), false));
$$;

-- Ma réponse (oui : null si jamais répondu), et ce que les autres verraient selon chaque choix.
create or replace function public.classement_apercu()
returns table (oui boolean, nom_compte boolean, photo_compte boolean, google boolean, nom text, vrai_nom text, photo text, vraie_photo text)
language sql stable security definer set search_path = '' as $$
  select c.oui, coalesce(c.nom_compte, false), coalesce(c.photo_compte, false),
    not exists (select 1 from auth.identities i where i.user_id = m.id and i.provider = 'discord'),
    public.classement_nom_pour(m.id, false), public.classement_nom_pour(m.id, true), public.classement_photo_pour(m.id, false), public.classement_photo_pour(m.id, true)
  from (select auth.uid() id) m left join public.classement_choix c on c.user_id = m.id where m.id is not null;
$$;
-- Répondre, ou changer d'avis. Non : l'inscription et toutes ses notes sont effacées. Rend le nom montré.
create or replace function public.classement_choisir(p_oui boolean, p_nom_compte boolean default false, p_photo_compte boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); n text;
begin
  if moi is null or p_oui is null then raise exception 'connexion' using errcode = '42501'; end if;
  insert into public.classement_choix (user_id, oui, nom_compte, photo_compte) values (moi, p_oui, p_oui and coalesce(p_nom_compte, false), p_oui and coalesce(p_photo_compte, false))
    on conflict (user_id) do update set oui = excluded.oui, nom_compte = excluded.nom_compte, photo_compte = excluded.photo_compte, maj = now();
  if not p_oui then delete from public.classement_joueurs where user_id = moi; return null; end if;
  n := public.classement_nom_pour(moi, coalesce(p_nom_compte, false));
  insert into public.classement_joueurs (user_id, pseudo, photo) values (moi, n, public.classement_photo_pour(moi, coalesce(p_photo_compte, false)))
    on conflict (user_id) do update set pseudo = excluded.pseudo, photo = excluded.photo;
  return n;
end $$;
-- L'ancienne page montrait le nom et la photo du compte avant d'accepter : même résultat, avec la réponse gardée.
create or replace function public.classement_inscrire()
returns text language sql security definer set search_path = '' as $$ select public.classement_choisir(true, true, true); $$;
revoke all on function public.classement_apercu(), public.classement_choisir(boolean, boolean, boolean) from public, anon;
grant execute on function public.classement_apercu(), public.classement_choisir(boolean, boolean, boolean) to authenticated;
-- La même fonction qu'avant, avec l'équipe de la meilleure note en plus.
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
    if x -> 'stats' ->> 'style' ~ '^[a-z0-9]{2,24}([+][a-z0-9]{2,24}){3}$' then st := st || jsonb_build_object('style', x -> 'stats' ->> 'style'); end if; -- l'équipe de sa meilleure note
    if not k.perso = any (vus) then delete from public.classement_notes where user_id = moi and perso = k.perso; vus := vus || k.perso; end if;
    insert into public.classement_notes (user_id, perso, banc, cat, note, eidolon, cone, s, stats)
    values (moi, k.perso, p_banc, x ->> 'cat', least(99, greatest(0, (x ->> 'note')::numeric)), e,
      case when v -> 'cone' ->> 'idJeu' ~ '^[0-9]{5}$' then v -> 'cone' ->> 'idJeu' end, case when v -> 'cone' ->> 's' ~ '^[1-5]$' then (v -> 'cone' ->> 's')::int end, st)
    on conflict (user_id, perso, cat) do update set banc = excluded.banc, note = excluded.note, stats = excluded.stats, maj = now();
    n := n + 1;
  end loop;
  return n;
end $$;
commit;
-- Contrôle : une ligne par joueur inscrit, tous à « oui ».
select j.pseudo, j.photo, c.oui, c.nom_compte, c.photo_compte from public.classement_joueurs j left join public.classement_choix c using (user_id) order by j.pseudo;
-- FIN DU FICHIER
