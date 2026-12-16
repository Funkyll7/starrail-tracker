-- Layrical : lien HoYoLAB de chaque joueur (cookies chiffrés par la fonction Edge « hoyolab »).
-- RLS activée SANS aucune règle : le site ne peut ni lire ni écrire cette table ; seule la fonction
-- (clé service_role) y accède.
create table if not exists public.hoyolab_liens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  uid text not null,
  serveur text not null,
  ltuid_v2 text not null,
  ltoken_v2 text not null,
  maj timestamptz not null default now()
);
alter table public.hoyolab_liens enable row level security;
