-- Maha Hub: "Forgot password" with a 6-digit code typed on the sign-in page.
--   * The old password keeps working until the person has typed the code AND saved a new password.
--   * Limits per account: 60 seconds between requests, 3 per hour, 5 per day, 10 minutes of rest after a reset, 5 tries per code, a code lasts 10 minutes.
--   * Only the server (service role) uses these tables and functions; a browser never touches them.
-- Needs the username sign-in tables (maha_login_identities) first.

begin;

create table if not exists public.maha_reset_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requests timestamptz[] not null default '{}',
  fails integer not null default 0,
  last_reset_at timestamptz,
  code_mode_until timestamptz
);
create table if not exists public.maha_reset_tickets (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used boolean not null default false
);
create index if not exists maha_reset_tickets_user_idx on public.maha_reset_tickets(user_id);
alter table public.maha_reset_state enable row level security;
alter table public.maha_reset_tickets enable row level security;
revoke all on public.maha_reset_state from public, anon, authenticated;
revoke all on public.maha_reset_tickets from public, anon, authenticated;

-- one request: 'ok:<requests today>', 'wait' (under 60 s since the last) or 'limited'
create or replace function public.maha_reset_request(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.maha_reset_state%rowtype;
  v_now timestamptz := now();
  v_recent timestamptz[];
  v_last timestamptz;
  v_hour integer;
begin
  insert into public.maha_reset_state(user_id) values (p_user) on conflict (user_id) do nothing;
  select * into s from public.maha_reset_state where user_id = p_user for update;
  select coalesce(array_agg(t), '{}'::timestamptz[]) into v_recent from unnest(s.requests) t where t > v_now - interval '24 hours';
  select max(t) into v_last from unnest(v_recent) t;
  if v_last is not null and v_last > v_now - interval '60 seconds' then
    update public.maha_reset_state set requests = v_recent where user_id = p_user;
    return 'wait';
  end if;
  if s.last_reset_at is not null and s.last_reset_at > v_now - interval '10 minutes' then
    update public.maha_reset_state set requests = v_recent where user_id = p_user;
    return 'limited';
  end if;
  select count(*) into v_hour from unnest(v_recent) t where t > v_now - interval '1 hour';
  if v_hour >= 3 or cardinality(v_recent) >= 5 then
    update public.maha_reset_state set requests = v_recent where user_id = p_user;
    return 'limited';
  end if;
  v_recent := array_append(v_recent, v_now);
  update public.maha_reset_state set requests = v_recent, fails = 0, code_mode_until = v_now + interval '3 minutes' where user_id = p_user;
  return 'ok:' || cardinality(v_recent)::text;
end $$;

-- one typed code: 'ok', 'expired' (none asked, or older than 10 minutes) or 'locked' (5 tries used)
create or replace function public.maha_reset_try(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.maha_reset_state%rowtype;
  v_last timestamptz;
begin
  select * into s from public.maha_reset_state where user_id = p_user for update;
  if not found then return 'expired'; end if;
  select max(t) into v_last from unnest(s.requests) t;
  if v_last is null or v_last < now() - interval '10 minutes' then return 'expired'; end if;
  if s.fails >= 5 then return 'locked'; end if;
  update public.maha_reset_state set fails = fails + 1 where user_id = p_user;
  return 'ok';
end $$;

-- the proof that the code was right: used once, for ten minutes
create or replace function public.maha_reset_ticket_new(p_user uuid, p_hash text) returns void
language sql security definer set search_path = '' as $$
  with d as (delete from public.maha_reset_tickets where user_id = p_user)
  insert into public.maha_reset_tickets(token_hash, user_id, expires_at) values (p_hash, p_user, now() + interval '10 minutes');
$$;
create or replace function public.maha_reset_ticket_use(p_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  update public.maha_reset_tickets set used = true where token_hash = p_hash and not used and expires_at > now() returning user_id into v;
  return v;
end $$;

-- the password was changed: every other session of the person ends, a short rest begins
create or replace function public.maha_reset_done(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.maha_reset_state set last_reset_at = now(), fails = 0, code_mode_until = null where user_id = p_user;
  delete from public.maha_reset_tickets where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end $$;

-- the email hook: is the reset email of this person a code (asked on the sign-in page) and not a link?
create or replace function public.maha_reset_code_mode(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select code_mode_until > now() from public.maha_reset_state where user_id = p_user), false);
$$;

revoke all on function public.maha_reset_request(uuid), public.maha_reset_try(uuid), public.maha_reset_ticket_new(uuid, text),
  public.maha_reset_ticket_use(text), public.maha_reset_done(uuid), public.maha_reset_code_mode(uuid) from public, anon, authenticated;
grant execute on function public.maha_reset_request(uuid), public.maha_reset_try(uuid), public.maha_reset_ticket_new(uuid, text),
  public.maha_reset_ticket_use(text), public.maha_reset_done(uuid), public.maha_reset_code_mode(uuid) to service_role;

commit;
