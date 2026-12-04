-- In-app support chat between a hotel and Maha Support.
--
-- * One conversation for each hotel (property). Every message is kept for ever: there is NO edit, NO unsend and NO delete
--   (no policy and no grant on the table; the rows can only be added through maha_support_send).
-- * side 'hotel'   = written by a person of the hotel (the hotel sees their name and department)
--   side 'support' = written by a Maha admin (the hotel only ever sees "Maha Support"; the admin team sees who wrote it)
-- * The sender is stamped with the real sign-in account (auth.uid()) next to the name the app shows.
-- * Reading goes through maha_support_pull, which hides the admin's name from the hotel.

create table if not exists public.maha_support_messages (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.maha_properties(id) on delete cascade,
  side        text not null check (side in ('hotel', 'support')),
  sender_id   uuid,
  sender_name text not null default '' check (length(sender_name) <= 80),
  sender_dept text not null default '' check (length(sender_dept) <= 60),
  body        text not null check (length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists maha_support_messages_prop_idx on public.maha_support_messages(property_id, created_at);
create index if not exists maha_support_messages_recent_idx on public.maha_support_messages(created_at desc);
alter table public.maha_support_messages enable row level security;
revoke all on public.maha_support_messages from public, anon, authenticated;

-- Who has read up to when (the hotel as a whole, and the Maha support team as a whole).
create table if not exists public.maha_support_reads (
  property_id    uuid primary key references public.maha_properties(id) on delete cascade,
  hotel_read_at  timestamptz not null default 'epoch',
  support_read_at timestamptz not null default 'epoch'
);
alter table public.maha_support_reads enable row level security;
revoke all on public.maha_support_reads from public, anon, authenticated;

-- Send one message. p_side = 'hotel' (a person of the hotel) or 'support' (a Maha admin).
create or replace function public.maha_support_send(target_property uuid, p_side text, p_body text, p_name text default '', p_dept text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_body text := btrim(coalesce(p_body, ''));
  v_row public.maha_support_messages%rowtype;
begin
  if uid is null then raise exception 'not-signed-in' using errcode = '28000'; end if;
  if p_side = 'support' then
    if not public.maha_is_platform_admin() then raise exception 'not-allowed' using errcode = '42501'; end if;
  elsif p_side = 'hotel' then
    if not public.maha_can_access_property(target_property) then raise exception 'not-allowed' using errcode = '42501'; end if;
  else
    raise exception 'bad-side' using errcode = '22023';
  end if;
  if length(v_body) < 1 or length(v_body) > 2000 then raise exception 'bad-message' using errcode = '22023'; end if;
  -- at most 30 messages a minute from one account
  if (select count(*) from public.maha_support_messages where sender_id = uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too-fast' using errcode = '54000';
  end if;
  insert into public.maha_support_messages(property_id, side, sender_id, sender_name, sender_dept, body)
  values (target_property, p_side, uid, left(coalesce(p_name, ''), 80), left(coalesce(p_dept, ''), 60), v_body)
  returning * into v_row;
  -- the sender has read the conversation up to now
  insert into public.maha_support_reads(property_id) values (target_property) on conflict do nothing;
  if p_side = 'hotel' then
    update public.maha_support_reads set hotel_read_at = v_row.created_at where property_id = target_property;
  else
    update public.maha_support_reads set support_read_at = v_row.created_at where property_id = target_property;
  end if;
  return jsonb_build_object('id', v_row.id, 'side', v_row.side, 'name', v_row.sender_name, 'dept', v_row.sender_dept, 'body', v_row.body, 'at', v_row.created_at);
end;
$$;

-- Read a conversation (oldest first). p_after = only newer than this time. A hotel person sees every support line as "Maha Support".
create or replace function public.maha_support_pull(target_property uuid, p_after timestamptz default null, p_limit integer default 200)
returns table (id uuid, side text, name text, dept text, body text, at timestamptz, mine boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_admin boolean := public.maha_is_platform_admin();
begin
  if uid is null then raise exception 'not-signed-in' using errcode = '28000'; end if;
  if not v_admin and not public.maha_can_access_property(target_property) then raise exception 'not-allowed' using errcode = '42501'; end if;
  return query
    select * from (
      select m.id, m.side,
             case when m.side = 'support' and not v_admin then 'Maha Support' else m.sender_name end,
             case when m.side = 'support' and not v_admin then '' else m.sender_dept end,
             m.body, m.created_at,
             (m.sender_id = uid)
        from public.maha_support_messages m
       where m.property_id = target_property
         and (p_after is null or m.created_at > p_after)
       order by m.created_at desc
       limit greatest(1, least(coalesce(p_limit, 200), 500))
    ) t order by t.created_at asc;
end;
$$;

-- Mark the conversation as read now (by the hotel, or by the Maha support team).
create or replace function public.maha_support_mark_read(target_property uuid, p_side text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not-signed-in' using errcode = '28000'; end if;
  if p_side = 'support' then
    if not public.maha_is_platform_admin() then raise exception 'not-allowed' using errcode = '42501'; end if;
  elsif p_side = 'hotel' then
    if not public.maha_can_access_property(target_property) then raise exception 'not-allowed' using errcode = '42501'; end if;
  else
    raise exception 'bad-side' using errcode = '22023';
  end if;
  insert into public.maha_support_reads(property_id) values (target_property) on conflict do nothing;
  if p_side = 'hotel' then
    update public.maha_support_reads set hotel_read_at = now() where property_id = target_property;
  else
    update public.maha_support_reads set support_read_at = now() where property_id = target_property;
  end if;
end;
$$;

-- Hotel side: how many support messages the hotel has not read yet.
create or replace function public.maha_support_unread(target_property uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not-signed-in' using errcode = '28000'; end if;
  if not public.maha_can_access_property(target_property) then raise exception 'not-allowed' using errcode = '42501'; end if;
  return (select count(*)::integer from public.maha_support_messages m
           left join public.maha_support_reads r on r.property_id = m.property_id
          where m.property_id = target_property and m.side = 'support'
            and m.created_at > coalesce(r.hotel_read_at, 'epoch'));
end;
$$;

-- Maha admin: the inbox, one line for each hotel that has chatted, newest first.
create or replace function public.maha_support_inbox(p_limit integer default 100)
returns table (property_id uuid, hotel_name text, property_code text, last_name text, last_side text, last_body text, last_at timestamptz, unread integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not-signed-in' using errcode = '28000'; end if;
  if not public.maha_is_platform_admin() then raise exception 'not-allowed' using errcode = '42501'; end if;
  return query
    select p.id, p.name, p.property_code, l.sender_name, l.side, l.body, l.created_at,
           (select count(*)::integer from public.maha_support_messages m
             where m.property_id = p.id and m.side = 'hotel'
               and m.created_at > coalesce(r.support_read_at, 'epoch'))
      from public.maha_properties p
      join lateral (select * from public.maha_support_messages m2 where m2.property_id = p.id order by m2.created_at desc limit 1) l on true
      left join public.maha_support_reads r on r.property_id = p.id
     order by l.created_at desc
     limit greatest(1, least(coalesce(p_limit, 100), 300));
end;
$$;

revoke all on function public.maha_support_send(uuid, text, text, text, text) from public, anon;
revoke all on function public.maha_support_pull(uuid, timestamptz, integer) from public, anon;
revoke all on function public.maha_support_mark_read(uuid, text) from public, anon;
revoke all on function public.maha_support_unread(uuid) from public, anon;
revoke all on function public.maha_support_inbox(integer) from public, anon;
grant execute on function public.maha_support_send(uuid, text, text, text, text) to authenticated;
grant execute on function public.maha_support_pull(uuid, timestamptz, integer) to authenticated;
grant execute on function public.maha_support_mark_read(uuid, text) to authenticated;
grant execute on function public.maha_support_unread(uuid) to authenticated;
grant execute on function public.maha_support_inbox(integer) to authenticated;
