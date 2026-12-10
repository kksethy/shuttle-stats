-- Shuttle Stats database schema.
-- Run this whole file in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- It is safe to run again: it creates what is missing and resets the access rules.
--
-- Who can do what:
--   Anyone signed in   adds players, attendance, costs, bookings, games and payments,
--                      and can fix games, costs and attendance until the day is reviewed.
--   Admins             can do all of that on any day, plus: mark a day reviewed (locks it)
--                      or reopen it, rename players, choose who doesn't pay, delete payments
--                      and bulk costs, and add or remove admins.
--
-- After the first run, make yourself an admin (use the email you sign in with):
--   insert into public.admins (email) values ('you@example.com');

-- ── Tables ─────────────────────────────────────────────────────────────

create table if not exists public.players (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  avatar_url  text,
  created_at  timestamptz not null default now()
);
alter table public.players add column if not exists avatar_url text;
alter table public.players add column if not exists created_at timestamptz not null default now();
-- false: this player is left out of every cost split (e.g. not working right now).
alter table public.players add column if not exists pays_share boolean not null default true;

-- Who can review and correct the data. Matched against the sign-in email.
create table if not exists public.admins (
  email      text primary key check (email = lower(email)),
  added_by   text default (auth.jwt() ->> 'email'),
  added_at   timestamptz not null default now()
);

-- One row per day the group plays. A reviewed day is locked for non-admins.
create table if not exists public.sessions (
  id          uuid primary key default gen_random_uuid(),
  played_on   date not null unique,
  created_at  timestamptz not null default now()
);
alter table public.sessions add column if not exists reviewed_by text;
alter table public.sessions add column if not exists reviewed_at timestamptz;

-- Who showed up that day. Only these people share that day's costs.
create table if not exists public.session_players (
  session_id  uuid not null references public.sessions(id) on delete cascade,
  player_id   uuid not null references public.players(id) on delete cascade,
  primary key (session_id, player_id)
);

-- Money spent on a day (court booking, shuttles, ...), and who paid it.
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.sessions(id) on delete cascade,
  description text not null,
  amount      numeric(10,2) not null check (amount > 0),
  paid_by     uuid not null references public.players(id),
  created_at  timestamptz not null default now()
);
alter table public.expenses add column if not exists entered_by text default (auth.jwt() ->> 'email');

create table if not exists public.matches (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.sessions(id) on delete cascade,
  type          text not null check (type in ('singles', 'doubles')),
  team_a_score  int  not null check (team_a_score >= 0),
  team_b_score  int  not null check (team_b_score >= 0),
  created_at    timestamptz not null default now(),
  check (team_a_score <> team_b_score)
);
alter table public.matches add column if not exists entered_by text default (auth.jwt() ->> 'email');
alter table public.matches add column if not exists edited_by text;
alter table public.matches add column if not exists edited_at timestamptz;

create table if not exists public.match_players (
  match_id   uuid not null references public.matches(id) on delete cascade,
  player_id  uuid not null references public.players(id),
  team       char(1) not null check (team in ('A', 'B')),
  primary key (match_id, player_id)
);

-- Costs paid in advance for many days: a 3-month court booking, a box of shuttles.
-- Split equally among the players in split_among (not by attendance).
create table if not exists public.bulk_costs (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('court', 'shuttles', 'other')),
  description  text not null default '',
  amount       numeric(10,2) not null check (amount > 0),
  paid_by      uuid not null references public.players(id),
  bought_on    date not null default current_date,
  covers_from  date,
  covers_to    date,
  split_among  uuid[] not null check (cardinality(split_among) > 0),
  created_at   timestamptz not null default now(),
  entered_by   text default (auth.jwt() ->> 'email'),
  check (covers_from is null or covers_to is null or covers_to >= covers_from)
);

-- Money one player gave another to settle up.
create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  from_player  uuid not null references public.players(id),
  to_player    uuid not null references public.players(id),
  amount       numeric(10,2) not null check (amount > 0),
  paid_on      date not null default current_date,
  created_at   timestamptz not null default now(),
  check (from_player <> to_player)
);
alter table public.payments add column if not exists entered_by text default (auth.jwt() ->> 'email');

-- ── Helper checks used by the access rules ────────────────────────────

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where email = lower(auth.jwt() ->> 'email'));
$$;

-- True while a day has not been reviewed yet (anyone signed in may still fix it).
create or replace function public.day_is_open(p_session_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select reviewed_at is null from public.sessions where id = p_session_id), false);
$$;

create or replace function public.match_is_open(p_match_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.day_is_open(session_id) from public.matches where id = p_match_id), false);
$$;

-- ── Saving and correcting a match in one step ─────────────────────────
-- These run as the signed-in user, so the access rules below still apply.

create or replace function public.check_teams(p_type text, p_team_a uuid[], p_team_b uuid[])
returns void language plpgsql as $$
declare v_size int := case when p_type = 'singles' then 1 else 2 end;
begin
  if coalesce(array_length(p_team_a, 1), 0) <> v_size
     or coalesce(array_length(p_team_b, 1), 0) <> v_size then
    raise exception 'A % match needs % player(s) per team', p_type, v_size;
  end if;
  if p_team_a && p_team_b then
    raise exception 'A player cannot be on both teams';
  end if;
end;
$$;

create or replace function public.record_match(
  p_session_id uuid, p_type text, p_team_a uuid[], p_team_b uuid[], p_score_a int, p_score_b int
) returns uuid
language plpgsql security invoker as $$
declare v_match_id uuid;
begin
  perform public.check_teams(p_type, p_team_a, p_team_b);

  insert into public.matches (session_id, type, team_a_score, team_b_score)
  values (p_session_id, p_type, p_score_a, p_score_b)
  returning id into v_match_id;

  insert into public.match_players (match_id, player_id, team)
  select v_match_id, unnest(p_team_a), 'A'
  union all
  select v_match_id, unnest(p_team_b), 'B';

  return v_match_id;
end;
$$;

create or replace function public.update_match(
  p_match_id uuid, p_type text, p_team_a uuid[], p_team_b uuid[], p_score_a int, p_score_b int
) returns void
language plpgsql security invoker as $$
begin
  perform public.check_teams(p_type, p_team_a, p_team_b);

  update public.matches
     set type = p_type, team_a_score = p_score_a, team_b_score = p_score_b,
         edited_by = auth.jwt() ->> 'email', edited_at = now()
   where id = p_match_id;
  if not found then
    raise exception 'This game is locked (the day was reviewed) or was deleted. Ask an admin.';
  end if;

  delete from public.match_players where match_id = p_match_id;
  insert into public.match_players (match_id, player_id, team)
  select p_match_id, unnest(p_team_a), 'A'
  union all
  select p_match_id, unnest(p_team_b), 'B';
end;
$$;

-- Admins only: lock a day after checking it, or reopen it.
create or replace function public.set_day_reviewed(p_session_id uuid, p_reviewed boolean)
returns void
language plpgsql security invoker as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can review a day.';
  end if;
  update public.sessions
     set reviewed_by = case when p_reviewed then auth.jwt() ->> 'email' end,
         reviewed_at = case when p_reviewed then now() end
   where id = p_session_id;
end;
$$;

-- ── Access rules ──────────────────────────────────────────────────────

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['players','admins','sessions','session_players','expenses','bulk_costs','matches','match_players','payments']
  loop
    execute format('alter table public.%I enable row level security', t);
    -- Start clean, so re-running this file never leaves an old rule behind.
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    -- Everyone signed in can read everything.
    execute format('create policy "signed in can read" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

-- Players: anyone adds, admins rename or remove.
create policy "anyone adds players" on public.players for insert to authenticated with check (true);
create policy "admins edit players" on public.players for update to authenticated using (public.is_admin());
create policy "admins remove players" on public.players for delete to authenticated using (public.is_admin());

-- Admins: only admins add or remove admins.
create policy "admins add admins" on public.admins for insert to authenticated with check (public.is_admin());
create policy "admins remove admins" on public.admins for delete to authenticated using (public.is_admin());

-- Days: anyone starts a day; reviewing (update) and deleting are admin-only.
create policy "anyone starts a day" on public.sessions for insert to authenticated
  with check (reviewed_at is null and reviewed_by is null);
create policy "admins edit days" on public.sessions for update to authenticated using (public.is_admin());
create policy "admins delete days" on public.sessions for delete to authenticated using (public.is_admin());

-- Attendance, costs, games: anyone while the day is open, admins always.
create policy "change attendance on open days" on public.session_players for all to authenticated
  using (public.day_is_open(session_id) or public.is_admin())
  with check (public.day_is_open(session_id) or public.is_admin());
create policy "change costs on open days" on public.expenses for all to authenticated
  using (public.day_is_open(session_id) or public.is_admin())
  with check (public.day_is_open(session_id) or public.is_admin());
create policy "change games on open days" on public.matches for all to authenticated
  using (public.day_is_open(session_id) or public.is_admin())
  with check (public.day_is_open(session_id) or public.is_admin());
create policy "change game players on open days" on public.match_players for all to authenticated
  using (public.match_is_open(match_id) or public.is_admin())
  with check (public.match_is_open(match_id) or public.is_admin());

-- Bulk costs: anyone adds, admins fix or delete.
create policy "anyone adds bulk costs" on public.bulk_costs for insert to authenticated with check (true);
create policy "admins edit bulk costs" on public.bulk_costs for update to authenticated using (public.is_admin());
create policy "admins delete bulk costs" on public.bulk_costs for delete to authenticated using (public.is_admin());

-- Payments: anyone records, admins delete.
create policy "anyone records payments" on public.payments for insert to authenticated with check (true);
create policy "admins delete payments" on public.payments for delete to authenticated using (public.is_admin());

-- ── Live updates: tell every phone when something changes ─────────────

do $$
declare t text;
begin
  foreach t in array array['players','admins','sessions','session_players','expenses','bulk_costs','matches','match_players','payments']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
