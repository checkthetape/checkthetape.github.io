-- Removal requests: the takedown path in the footer.
-- Anyone can send one; only the owner can read, update or delete them.
-- The requester's contact details stay in this table and never reach the page,
-- the repo, or a GitHub issue.

create table public.removal_requests (
  id          bigint generated always as identity primary key,
  what        text not null check (char_length(what) between 1 and 1000),   -- what to remove
  where_seen  text check (char_length(where_seen) <= 300),                -- which game, section or link
  name        text check (char_length(name) <= 100),
  contact     text not null check (char_length(contact) between 3 and 254), -- email or phone, for a reply
  connection  text check (char_length(connection) <= 100),                -- parent, player, coach, other
  status      text not null default 'pending' check (status in ('pending', 'done', 'declined')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);

grant insert on public.removal_requests to anon, authenticated;
grant select, update, delete on public.removal_requests to authenticated;

alter table public.removal_requests enable row level security;

create policy "anyone sends a removal request" on public.removal_requests
  for insert to anon, authenticated
  with check (status = 'pending' and decided_at is null);
create policy "owner reads removal requests" on public.removal_requests
  for select to authenticated using ((select private.is_owner()));
create policy "owner updates removal requests" on public.removal_requests
  for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "owner deletes removal requests" on public.removal_requests
  for delete to authenticated using ((select private.is_owner()));

-- How many removal requests are waiting? A number only, for the daily nudge.
create or replace function public.pending_removal_count()
returns int
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from public.removal_requests where status = 'pending';
$$;
revoke all on function public.pending_removal_count() from public;
grant execute on function public.pending_removal_count() to anon, authenticated;
