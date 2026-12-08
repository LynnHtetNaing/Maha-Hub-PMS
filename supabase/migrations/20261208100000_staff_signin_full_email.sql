-- The admin of a hotel sees the full sign-in email address of each person, so it can be checked with the person.
-- Same function as before with one more field: "email". Only the service role (the provision function for the hotel owner) can run it.
create or replace function public.maha_staff_signin_overview(p_owner uuid, p_property_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.maha_properties p
    join public.maha_organizations o on o.id = p.organization_id
    where p.id = p_property_id and o.owner_user_id = p_owner
  ) then
    raise exception 'property-not-owned' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'username', i.username,
             'email', i.recovery_email,
             'masked_email', public.maha_mask_email(i.recovery_email),
             'last_verified_at', (select max(d.last_verified_at) from public.maha_trusted_devices d where d.user_id = i.user_id),
             'devices', (select count(*) from public.maha_trusted_devices d where d.user_id = i.user_id)
           ) order by i.username_normalized)
    from public.maha_login_identities i
    where exists (select 1 from public.maha_memberships m where m.user_id = i.user_id and m.property_id = p_property_id)
      and not exists (select 1 from public.maha_platform_admins a where a.user_id = i.user_id)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.maha_staff_signin_overview(uuid, uuid) from public, anon, authenticated;
grant execute on function public.maha_staff_signin_overview(uuid, uuid) to service_role;
