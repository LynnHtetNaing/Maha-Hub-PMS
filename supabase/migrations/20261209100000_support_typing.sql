-- "Name is typing" in the support chat. A row is kept only for the last few seconds; it holds no message text.
create table if not exists public.maha_support_typing (
  property_id uuid not null,
  user_id uuid not null,
  side text not null check (side in ('hotel','support')),
  name text not null default '',
  at timestamptz not null default now(),
  primary key (property_id, user_id)
);
alter table public.maha_support_typing enable row level security;
revoke all on public.maha_support_typing from public, anon, authenticated;

create or replace function public.maha_support_typing(target_property uuid, p_side text, p_name text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not-signed-in' using errcode = '28000'; end if;
  if p_side = 'support' then
    if not public.maha_is_platform_admin() then raise exception 'not-allowed' using errcode = '42501'; end if;
  elsif p_side = 'hotel' then
    if not public.maha_can_access_property(target_property) then raise exception 'not-allowed' using errcode = '42501'; end if;
  else
    raise exception 'bad-side' using errcode = '22023';
  end if;
  insert into public.maha_support_typing(property_id, user_id, side, name, at)
  values (target_property, uid, p_side, left(coalesce(p_name, ''), 80), now())
  on conflict (property_id, user_id) do update set side = excluded.side, name = excluded.name, at = now();
  delete from public.maha_support_typing where at < now() - interval '1 minute';
end;
$$;

-- Who else is typing right now (last 6 seconds). A hotel person sees every support person as "Maha Support".
create or replace function public.maha_support_typers(target_property uuid)
returns table (side text, name text)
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
    select distinct t.side,
           case when t.side = 'support' and not v_admin then 'Maha Support' else t.name end
      from public.maha_support_typing t
     where t.property_id = target_property and t.user_id <> uid and t.at > now() - interval '6 seconds';
end;
$$;

revoke all on function public.maha_support_typing(uuid, text, text) from public, anon;
revoke all on function public.maha_support_typers(uuid) from public, anon;
grant execute on function public.maha_support_typing(uuid, text, text) to authenticated;
grant execute on function public.maha_support_typers(uuid) to authenticated;
