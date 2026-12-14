-- Maha Hub: the hotel main email on the server, logins without a personal email ("managed"), and the reset alerts.
--   * maha_properties.main_email follows the Email of the hotel profile (set by the hotel's owner / manager or the provider).
--   * A managed login has no personal email: its sign-in code goes to the hotel main email and names the user; no self-service reset.
--   * After 3 or more reset requests in one day the owners of the hotel and the hotel main email get one alert that day.
-- Needs 20261215140000_password_reset_code.sql first.

begin;

alter table public.maha_properties add column if not exists main_email text;
alter table public.maha_login_identities add column if not exists managed boolean not null default false;
alter table public.maha_reset_state add column if not exists alerted_on date;

-- the hotel profile email, saved by the hotel's top logins or the provider (never by ordinary staff)
create or replace function public.maha_property_main_email_set(p_code text, p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_prop uuid;
  v_mail text := lower(btrim(coalesce(p_email, '')));
begin
  if v_mail <> '' and (v_mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_mail) > 254) then return false; end if;
  select id into v_prop from public.maha_properties where upper(property_code) = upper(btrim(p_code));
  if v_prop is null then return false; end if;
  if not (
    public.maha_is_platform_admin()
    or exists (select 1 from public.maha_memberships m
               where m.user_id = (select auth.uid()) and m.active and m.property_id = v_prop
                 and m.role in ('property_admin', 'manager'))
  ) then return false; end if;
  update public.maha_properties set main_email = nullif(v_mail, '') where id = v_prop;
  return true;
end $$;
revoke all on function public.maha_property_main_email_set(text, text) from public, anon;
grant execute on function public.maha_property_main_email_set(text, text) to authenticated;

-- the main email of the hotel a login belongs to (service role only)
create or replace function public.maha_hotel_mail_of_code(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'email', p.main_email)
  from public.maha_properties p where upper(p.property_code) = upper(btrim(p_code));
$$;
-- who the sign-in code mail is about: the username and the hotel (for managed logins)
create or replace function public.maha_managed_info(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', i.username, 'managed', i.managed, 'hotel',
    (select p.name from public.maha_memberships m join public.maha_properties p on p.id = m.property_id
      where m.user_id = i.user_id and m.active order by m.created_at limit 1))
  from public.maha_login_identities i where i.user_id = p_user;
$$;

-- the alert: only after the 3rd request of the day, once a day; returns who to tell (null = nothing to send)
create or replace function public.maha_reset_alert_info(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.maha_reset_state%rowtype;
  v_prop uuid; v_hotel text; v_main text; v_user text; v_is_owner boolean; v_mails text[];
begin
  select * into s from public.maha_reset_state where user_id = p_user for update;
  if not found or cardinality(s.requests) < 3 or s.alerted_on = current_date then return null; end if;
  select i.username into v_user from public.maha_login_identities i where i.user_id = p_user;
  select m.property_id into v_prop from public.maha_memberships m where m.user_id = p_user and m.active and m.property_id is not null order by m.created_at limit 1;
  if v_prop is null then return null; end if;
  select p.name, p.main_email into v_hotel, v_main from public.maha_properties p where p.id = v_prop;
  select exists (select 1 from public.maha_memberships m where m.user_id = p_user and m.active and m.property_id = v_prop and m.role = 'property_admin') into v_is_owner;
  select coalesce(array_agg(distinct i.recovery_email), '{}') into v_mails
    from public.maha_memberships m join public.maha_login_identities i on i.user_id = m.user_id
   where m.property_id = v_prop and m.active and m.role = 'property_admin' and not i.managed and m.user_id <> p_user;
  update public.maha_reset_state set alerted_on = current_date where user_id = p_user;
  return jsonb_build_object('username', v_user, 'hotel', v_hotel, 'is_owner', v_is_owner, 'count', cardinality(s.requests),
    'to', to_jsonb(case when v_is_owner then '{}'::text[] else v_mails end), 'hotel_mail', v_main);
end $$;

revoke all on function public.maha_hotel_mail_of_code(text), public.maha_managed_info(uuid), public.maha_reset_alert_info(uuid) from public, anon, authenticated;
grant execute on function public.maha_hotel_mail_of_code(text), public.maha_managed_info(uuid), public.maha_reset_alert_info(uuid) to service_role;

commit;
