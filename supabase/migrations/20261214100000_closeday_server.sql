-- Maha Hub: automatic Close Day on the server.
-- Adds (1) a per-hotel lock so two runs never close the same hotel at once, (2) an all-or-nothing
-- write for the server job (service role only; it rejects the whole batch on any version conflict),
-- (3) the 15-minute schedule that calls the maha-close-day Edge Function.
-- Additive only. Hotels whose Close Day is not set to "Automatic" are never touched.

begin;

create table if not exists public.maha_closeday_lock (
  property_id uuid primary key references public.maha_properties(id) on delete cascade,
  locked_until timestamptz not null
);
alter table public.maha_closeday_lock enable row level security;
revoke all on public.maha_closeday_lock from public, anon, authenticated;

-- true = this run holds the hotel for `secs` seconds; false = another run holds it.
create or replace function public.maha_closeday_lock(p_property uuid, p_secs integer default 240)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare got uuid;
begin
  insert into public.maha_closeday_lock(property_id, locked_until)
  values (p_property, now() + make_interval(secs => greatest(coalesce(p_secs, 240), 30)))
  on conflict (property_id) do update
    set locked_until = excluded.locked_until
    where public.maha_closeday_lock.locked_until < now()
  returning property_id into got;
  return got is not null;
end;
$$;

create or replace function public.maha_closeday_unlock(p_property uuid)
returns void
language sql
security definer
set search_path = ''
as $$ delete from public.maha_closeday_lock where property_id = p_property; $$;

-- Same rules as maha_sync_push, but for the server job: no signed-in user, up to 5000 changes in one
-- call, and ANY conflict raises, so a Close Day is written completely or not at all.
create or replace function public.maha_sync_push_system(target_property uuid, changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch jsonb;
  cur public.maha_records%rowtype;
  v_seq bigint;
  n integer := 0;
  coll text;
  k text;
  base bigint;
  del boolean;
  d jsonb;
begin
  if changes is null or jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 5000 then
    raise exception 'invalid-changes' using errcode = '22023';
  end if;
  if not exists (select 1 from public.maha_properties where id = target_property) then
    raise exception 'property-not-found' using errcode = '22023';
  end if;

  insert into public.maha_property_seq(property_id, last_seq)
  values (target_property, 0) on conflict (property_id) do nothing;
  select last_seq into v_seq from public.maha_property_seq
  where property_id = target_property for update;

  for ch in select value from jsonb_array_elements(changes) loop
    coll := ch->>'collection';
    k := ch->>'key';
    base := coalesce((ch->>'base_version')::bigint, 0);
    del := coalesce((ch->>'deleted')::boolean, false);
    d := ch->'data';
    if coll is null or coll !~ '^[A-Za-z0-9_$.-]{1,60}$' or k is null or length(k) not between 1 and 200 then
      raise exception 'invalid-change' using errcode = '22023';
    end if;
    if not del then
      if d is null or jsonb_typeof(d) = 'null' then
        raise exception 'invalid-change' using errcode = '22023';
      end if;
      if public.maha_payload_has_forbidden_keys(d) then
        raise exception 'sensitive-data-rejected' using errcode = '22023';
      end if;
    end if;

    select * into cur from public.maha_records
    where property_id = target_property and collection = coll and rec_key = k
    for update;

    if not found then
      if base <> 0 then
        raise exception 'closeday-conflict' using errcode = '40001';
      end if;
      v_seq := v_seq + 1;
      insert into public.maha_records(property_id, collection, rec_key, data, deleted, version, seq, updated_by)
      values (target_property, coll, k, case when del then null else d end, del, 1, v_seq, null);
    elsif cur.version <> base then
      raise exception 'closeday-conflict' using errcode = '40001';
    else
      v_seq := v_seq + 1;
      update public.maha_records
      set data = case when del then null else d end,
          deleted = del,
          version = cur.version + 1,
          seq = v_seq,
          updated_at = now(),
          updated_by = null
      where property_id = target_property and collection = coll and rec_key = k;
    end if;
    n := n + 1;
  end loop;

  update public.maha_property_seq set last_seq = v_seq where property_id = target_property;
  return jsonb_build_object('written', n, 'seq', v_seq);
end;
$$;

revoke all on function public.maha_closeday_lock(uuid, integer) from public, anon, authenticated;
revoke all on function public.maha_closeday_unlock(uuid) from public, anon, authenticated;
revoke all on function public.maha_sync_push_system(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.maha_closeday_lock(uuid, integer) to service_role;
grant execute on function public.maha_closeday_unlock(uuid) to service_role;
grant execute on function public.maha_sync_push_system(uuid, jsonb) to service_role;

select cron.unschedule('maha-close-day-tick') where exists (select 1 from cron.job where jobname = 'maha-close-day-tick');
select cron.schedule('maha-close-day-tick', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://wragaoglvksbbgmfjyzp.supabase.co/functions/v1/maha-close-day',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_ZBa3rioiS97esdCkJZjuYA_wVArOAnD'),
    body := '{}'::jsonb
  );
$$);

commit;
