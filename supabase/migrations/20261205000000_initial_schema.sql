-- Check The Tape: initial schema
-- Tables, row-level security, and helper functions for v1.
-- Anyone can read game data. Only signed-in, approved scorekeepers write.
-- Scorekeeper and request tables hold emails and are readable only by the owner.
-- No secrets or personal data in this file.

-- ---------------------------------------------------------------------------
-- Private helpers (the "private" schema is not exposed through the Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.teams (
  id                bigint generated always as identity primary key,
  season            text not null check (season ~ '^\d{4}-\d{2}$'),
  team_key          text not null check (team_key ~ '^[a-z0-9-]+$'),
  display_name      text not null,
  coop_schools      text[] not null default '{}',
  coaches           text[] not null default '{}',
  colors            jsonb not null default '{}',
  home_rink         text,
  mpa_tournament_id int,
  mpa_division_id   int,
  unique (season, team_key)
);

create table public.games (
  id           bigint generated always as identity primary key,
  season       text not null,
  team_key     text not null,
  starts_at    timestamptz not null,           -- stored in UTC, shown in Eastern
  opponent     text not null,
  home_away    text not null check (home_away in ('home', 'away')),
  rink_name    text,
  rink_address text,
  game_type    text not null default 'regular' check (game_type in ('regular', 'playoff')),
  foreign key (season, team_key) references public.teams (season, team_key) on update cascade
);
create index games_season_team_idx on public.games (season, team_key, starts_at);

create table public.results (
  id                bigint generated always as identity primary key,
  game_id           bigint not null references public.games (id) on delete cascade,
  version           text not null check (version in ('fan', 'official')),
  team_score        int check (team_score >= 0),
  opponent_score    int check (opponent_score >= 0),
  outcome           text check (outcome in ('W', 'L', 'T', 'OTW', 'OTL', 'SOW', 'SOL')),
  goalie            text,
  saves             int check (saves >= 0),
  note              text check (char_length(note) <= 500),
  source            text,
  source_url        text check (source_url is null or source_url ~ '^https?://'),
  mismatch_cleared  boolean not null default false,  -- owner clears the "Fan report differed" flag
  entered_by        uuid,                            -- set by trigger, not by the client
  entered_at        timestamptz not null default now(),
  unique (game_id, version)
);

create table public.goals (
  id         bigint generated always as identity primary key,
  result_id  bigint not null references public.results (id) on delete cascade,
  period     int check (period between 1 and 5),     -- 4 = OT, 5 = shootout
  scorer     text not null,
  assist_1   text,
  assist_2   text,
  sort_order int not null default 0
);
create index goals_result_idx on public.goals (result_id);

create table public.news (
  id           bigint generated always as identity primary key,
  season       text not null,
  team_key     text not null,
  headline     text not null,
  outlet       text not null,
  published_on date,
  url          text not null check (url ~ '^https?://'),
  foreign key (season, team_key) references public.teams (season, team_key) on update cascade
);

create table public.highlights (
  id          bigint generated always as identity primary key,
  season      text not null,
  team_key    text not null,
  game_id     bigint references public.games (id) on delete set null,
  headline    text not null,
  line        text,
  happened_on date,
  foreign key (season, team_key) references public.teams (season, team_key) on update cascade
);

create table public.scorekeepers (
  id           bigint generated always as identity primary key,
  email        text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  display_name text,
  role         text not null default 'scorekeeper' check (role in ('owner', 'scorekeeper')),
  added_by     text,
  added_at     timestamptz not null default now(),
  removed_at   timestamptz
);
create unique index scorekeepers_email_idx on public.scorekeepers (lower(email));

create table public.access_requests (
  id          bigint generated always as identity primary key,
  name        text not null check (char_length(name) between 1 and 100),
  email       text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  connection  text check (char_length(connection) <= 200),   -- how they know the team
  note        text check (char_length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- Is the signed-in user an active scorekeeper (or the owner)?
create or replace function private.is_scorekeeper()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.scorekeepers s
    where lower(s.email) = lower(auth.jwt() ->> 'email')
      and s.removed_at is null
  );
$$;

-- Is the signed-in user the owner?
create or replace function private.is_owner()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.scorekeepers s
    where lower(s.email) = lower(auth.jwt() ->> 'email')
      and s.removed_at is null
      and s.role = 'owner'
  );
$$;

revoke all on function private.is_scorekeeper() from public;
revoke all on function private.is_owner() from public;
grant execute on function private.is_scorekeeper() to anon, authenticated;
grant execute on function private.is_owner() to anon, authenticated;

-- What can the signed-in user do? Returns 'owner', 'scorekeeper' or null.
-- The page uses this to decide whether to show entry buttons.
create or replace function public.my_role()
returns text
language sql stable security definer set search_path = ''
as $$
  select s.role from public.scorekeepers s
  where lower(s.email) = lower(auth.jwt() ->> 'email')
    and s.removed_at is null
  limit 1;
$$;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;

-- How many scorekeeper requests are waiting? Returns a number only, never
-- names or emails. Used by the daily GitHub Actions nudge with the public key.
create or replace function public.pending_request_count()
returns int
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from public.access_requests where status = 'pending';
$$;
revoke all on function public.pending_request_count() from public;
grant execute on function public.pending_request_count() to anon, authenticated;

-- Stamp who saved a result and when, so the client can't fake it.
create or replace function private.stamp_result()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.entered_by := auth.uid();
  new.entered_at := now();
  return new;
end;
$$;
create trigger results_stamp
  before insert or update on public.results
  for each row execute function private.stamp_result();

-- Auth hook: only emails on the active scorekeepers list can create an account.
-- Turn on in Dashboard > Authentication > Hooks > "Before User Created",
-- type Postgres, schema public, function hook_before_user_created.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.scorekeepers s
    where lower(s.email) = lower(event -> 'user' ->> 'email')
      and s.removed_at is null
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This email is not an approved scorekeeper. Ask to help out on the Help out page.'
  ));
end;
$$;
revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Grants (new tables are not exposed automatically in this project)
-- ---------------------------------------------------------------------------
grant select on public.teams, public.games, public.results, public.goals,
                public.news, public.highlights
  to anon, authenticated;
grant insert, update, delete on public.teams, public.games, public.results, public.goals,
                public.news, public.highlights
  to authenticated;
grant select, insert, update, delete on public.scorekeepers, public.access_requests
  to authenticated;
grant insert on public.access_requests to anon;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.teams           enable row level security;
alter table public.games           enable row level security;
alter table public.results         enable row level security;
alter table public.goals           enable row level security;
alter table public.news            enable row level security;
alter table public.highlights      enable row level security;
alter table public.scorekeepers    enable row level security;
alter table public.access_requests enable row level security;

-- Public game data: anyone reads.
create policy "anyone reads teams"      on public.teams      for select to anon, authenticated using (true);
create policy "anyone reads games"      on public.games      for select to anon, authenticated using (true);
create policy "anyone reads results"    on public.results    for select to anon, authenticated using (true);
create policy "anyone reads goals"      on public.goals      for select to anon, authenticated using (true);
create policy "anyone reads news"       on public.news       for select to anon, authenticated using (true);
create policy "anyone reads highlights" on public.highlights for select to anon, authenticated using (true);

-- Teams and the schedule: owner only.
create policy "owner writes teams" on public.teams for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "owner writes games" on public.games for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- Results, goals, news, highlights: scorekeepers add and edit; owner deletes.
create policy "scorekeepers add results"  on public.results for insert to authenticated
  with check ((select private.is_scorekeeper()));
create policy "scorekeepers edit results" on public.results for update to authenticated
  using ((select private.is_scorekeeper())) with check ((select private.is_scorekeeper()));
create policy "owner deletes results"     on public.results for delete to authenticated
  using ((select private.is_owner()));

create policy "scorekeepers add goals"  on public.goals for insert to authenticated
  with check ((select private.is_scorekeeper()));
create policy "scorekeepers edit goals" on public.goals for update to authenticated
  using ((select private.is_scorekeeper())) with check ((select private.is_scorekeeper()));
create policy "scorekeepers delete goals" on public.goals for delete to authenticated
  using ((select private.is_scorekeeper()));   -- editing a result replaces its goal list

create policy "scorekeepers add news"  on public.news for insert to authenticated
  with check ((select private.is_scorekeeper()));
create policy "scorekeepers edit news" on public.news for update to authenticated
  using ((select private.is_scorekeeper())) with check ((select private.is_scorekeeper()));
create policy "owner deletes news"     on public.news for delete to authenticated
  using ((select private.is_owner()));

create policy "scorekeepers add highlights"  on public.highlights for insert to authenticated
  with check ((select private.is_scorekeeper()));
create policy "scorekeepers edit highlights" on public.highlights for update to authenticated
  using ((select private.is_scorekeeper())) with check ((select private.is_scorekeeper()));
create policy "owner deletes highlights"     on public.highlights for delete to authenticated
  using ((select private.is_owner()));

-- Scorekeepers list: owner manages it.
create policy "owner manages scorekeepers" on public.scorekeepers for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- Requests: anyone can submit a pending request; only the owner can read or decide.
create policy "anyone submits a request" on public.access_requests for insert to anon, authenticated
  with check (status = 'pending' and decided_at is null);
create policy "owner reads requests"  on public.access_requests for select to authenticated
  using ((select private.is_owner()));
create policy "owner decides requests" on public.access_requests for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "owner deletes requests" on public.access_requests for delete to authenticated
  using ((select private.is_owner()));
