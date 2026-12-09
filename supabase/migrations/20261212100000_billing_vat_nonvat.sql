-- Maha Hub billing: VAT / Non-VAT hotels, several invoices paid at once, transfer slips.
--
--   * maha_billing_docs.tax_mode  'vat' (default) or 'nvat'. A Non-VAT invoice gets its own gapless number series N-TIV-TH2026/12/001;
--     the VAT series TIV-... is untouched. The mode of an invoice never changes after it is saved.
--   * maha_billing_slips          a hotel's transfer proof (photo or PDF) for one or more Non-VAT invoices. The provider confirms by hand.
--   * storage bucket billing-slips private; the first folder of a path is the hotel's id (a hotel reaches only its own).
--   * platform setting 'nonvat'   Maha Hub's bank details and PromptPay QR. Hotels read it; ONLY the Mahaadmin account can save it.
-- Needs 20261103_030_billing_records.sql, 20261107_038_tax_invoice_numbers.sql, 20261011014_platform_settings.sql first.

begin;

alter table public.maha_billing_docs add column if not exists tax_mode text not null default 'vat';
alter table public.maha_billing_docs drop constraint if exists maha_billing_docs_tax_mode_check;
alter table public.maha_billing_docs add constraint maha_billing_docs_tax_mode_check check (tax_mode in ('vat', 'nvat'));

-- the next number: one counter for each series (TIV or N-TIV), country and month
drop function if exists public.maha_next_tax_invoice_no(text, date);
create or replace function public.maha_next_tax_invoice_no(p_country text, p_date date, p_nvat boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_cc text := public.maha_country_code(p_country);
  v_scope text;
  v_n integer;
begin
  if v_cc is null then raise exception 'unknown country for the tax invoice number: set the hotel country first' using errcode = '22023'; end if;
  if p_date is null then raise exception 'invoice date needed' using errcode = '22023'; end if;
  v_scope := case when p_nvat then 'N-TIV-' else 'TIV-' end || v_cc || to_char(p_date, 'YYYY') || '/' || to_char(p_date, 'MM');
  insert into public.maha_billing_counters as c (scope, last_no) values (v_scope, 1)
  on conflict (scope) do update set last_no = c.last_no + 1, updated_at = now()
  returning c.last_no into v_n;
  return v_scope || '/' || lpad(v_n::text, 3, '0');
end $$;
revoke all on function public.maha_next_tax_invoice_no(text, date, boolean) from public, anon, authenticated;

create or replace function public.maha_billing_docs_tiv() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_country text;
begin
  if tg_op = 'INSERT' then
    if new.kind = 'invoice' then
      select p.country into v_country from public.maha_properties p where p.id = new.property_id;
      new.no := public.maha_next_tax_invoice_no(v_country, new.doc_date, new.tax_mode = 'nvat');   -- whatever number was typed is replaced
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if old.kind = 'invoice' and (new.no is distinct from old.no or new.doc_date is distinct from old.doc_date
       or new.kind is distinct from old.kind or new.property_id is distinct from old.property_id or new.tax_mode is distinct from old.tax_mode) then
      raise exception 'a tax invoice number, date and tax type cannot be changed: mark it Void and issue a new one' using errcode = '42501';
    end if;
    return new;
  else
    if old.kind = 'invoice' and exists (select 1 from public.maha_properties p where p.id = old.property_id) then
      raise exception 'a tax invoice cannot be deleted: mark it Void' using errcode = '42501';
    end if;
    return old;
  end if;
end $$;
revoke all on function public.maha_billing_docs_tiv() from public, anon, authenticated;

-- the preview of the next number (Billing page Number box) knows the series too
drop function if exists public.maha_peek_tax_invoice_no(uuid, date);
create or replace function public.maha_peek_tax_invoice_no(p_property uuid, p_date date, p_mode text default 'vat') returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_country text;
  v_cc text;
  v_scope text;
  v_last integer;
begin
  if (select auth.uid()) is null then raise exception 'authentication-required' using errcode = '28000'; end if;
  if not public.maha_is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select p.country into v_country from public.maha_properties p where p.id = p_property;
  v_cc := public.maha_country_code(v_country);
  if v_cc is null or p_date is null then return null; end if;
  v_scope := case when p_mode = 'nvat' then 'N-TIV-' else 'TIV-' end || v_cc || to_char(p_date, 'YYYY') || '/' || to_char(p_date, 'MM');
  select c.last_no into v_last from public.maha_billing_counters c where c.scope = v_scope;
  return v_scope || '/' || lpad((coalesce(v_last, 0) + 1)::text, 3, '0');
end $$;
revoke all on function public.maha_peek_tax_invoice_no(uuid, date, text) from public, anon;
grant execute on function public.maha_peek_tax_invoice_no(uuid, date, text) to authenticated;

-- transfer slips (Non-VAT hotels pay by bank transfer / PromptPay and send the proof)
create table if not exists public.maha_billing_slips (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.maha_properties(id) on delete cascade,
  doc_ids uuid[] not null check (cardinality(doc_ids) between 1 and 30),
  amount numeric(14, 2) not null default 0 check (amount >= 0),
  currency text not null default 'THB' check (length(currency) between 3 and 6),
  path text not null unique check (length(path) between 40 and 300),
  file_name text not null check (length(trim(file_name)) between 1 and 120),
  mime text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  status text not null default 'waiting' check (status in ('waiting', 'paid', 'rejected')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  handled_by uuid references auth.users(id) on delete set null,
  check (path like property_id::text || '/%')
);
create index if not exists maha_billing_slips_property_idx on public.maha_billing_slips(property_id);
create index if not exists maha_billing_slips_status_idx on public.maha_billing_slips(status);
create index if not exists maha_billing_slips_created_by_idx on public.maha_billing_slips(created_by);
create index if not exists maha_billing_slips_handled_by_idx on public.maha_billing_slips(handled_by);

alter table public.maha_billing_slips enable row level security;
revoke all on public.maha_billing_slips from public, anon, authenticated;
grant select, insert, update, delete on public.maha_billing_slips to authenticated;

drop policy if exists maha_billing_slips_select on public.maha_billing_slips;
create policy maha_billing_slips_select on public.maha_billing_slips for select to authenticated
using (public.maha_can_access_property(property_id) or public.maha_is_platform_admin());

drop policy if exists maha_billing_slips_insert on public.maha_billing_slips;
create policy maha_billing_slips_insert on public.maha_billing_slips for insert to authenticated
with check ((public.maha_can_access_property(property_id) or public.maha_is_platform_admin()) and status = 'waiting');

drop policy if exists maha_billing_slips_update on public.maha_billing_slips;
create policy maha_billing_slips_update on public.maha_billing_slips for update to authenticated
using (public.maha_is_platform_admin()) with check (public.maha_is_platform_admin());

drop policy if exists maha_billing_slips_delete on public.maha_billing_slips;
create policy maha_billing_slips_delete on public.maha_billing_slips for delete to authenticated
using (public.maha_is_platform_admin());

do $$
begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('billing-slips', 'billing-slips', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg'])
    on conflict (id) do update
      set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg'];

    drop policy if exists maha_billing_slips_obj_select on storage.objects;
    create policy maha_billing_slips_obj_select on storage.objects for select to authenticated
      using (bucket_id = 'billing-slips' and public.maha_billing_file_readable(name));

    drop policy if exists maha_billing_slips_obj_insert on storage.objects;
    create policy maha_billing_slips_obj_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'billing-slips' and public.maha_billing_file_readable(name));

    drop policy if exists maha_billing_slips_obj_delete on storage.objects;
    create policy maha_billing_slips_obj_delete on storage.objects for delete to authenticated
      using (bucket_id = 'billing-slips' and public.maha_is_platform_admin());
  end if;
end
$$;

-- platform setting 'nonvat' (bank details): hotels read, only the Mahaadmin account saves
alter table public.maha_platform_settings drop constraint if exists maha_platform_settings_key_check;
alter table public.maha_platform_settings add constraint maha_platform_settings_key_check check (key in ('catalog', 'pay_logos', 'nonvat'));

create or replace function public.maha_save_platform_setting(p_key text, p_data jsonb, p_expected_version bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  cur public.maha_platform_settings%rowtype;
  new_version bigint;
  max_bytes integer;
  who text;
begin
  if uid is null then
    raise exception 'authentication-required' using errcode = '28000';
  end if;
  if not public.maha_is_platform_admin() or not public.maha_owner_session_ok() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_key is null or p_key not in ('catalog', 'pay_logos', 'nonvat') then
    raise exception 'invalid-key' using errcode = '22023';
  end if;
  select username into who from public.maha_login_identities where user_id = uid;
  if p_key = 'nonvat' and lower(coalesce(who, '')) <> 'mahaadmin' then
    raise exception 'forbidden' using errcode = '42501';     -- the bank details are changed by the Mahaadmin account only
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid-data' using errcode = '22023';
  end if;
  max_bytes := case when p_key = 'catalog' then 300000 else 3000000 end;
  if octet_length(p_data::text) > max_bytes then
    raise exception 'too-large' using errcode = '22023';
  end if;

  select * into cur from public.maha_platform_settings where key = p_key for update;
  if not found then
    if coalesce(p_expected_version, 0) <> 0 then
      return jsonb_build_object('conflict', true, 'version', 0, 'data', null);
    end if;
    insert into public.maha_platform_settings(key, data, version, updated_by) values (p_key, p_data, 1, uid);
    new_version := 1;
  else
    if cur.version <> coalesce(p_expected_version, -1) then
      return jsonb_build_object('conflict', true, 'version', cur.version, 'data', cur.data);
    end if;
    new_version := cur.version + 1;
    update public.maha_platform_settings
    set data = p_data, version = new_version, updated_at = now(), updated_by = uid
    where key = p_key;
  end if;

  perform public.maha_log_event(uid, who, 'platform_setting_saved', p_key, null, true, 'version ' || new_version);

  return jsonb_build_object('ok', true, 'version', new_version);
end;
$$;
revoke all on function public.maha_save_platform_setting(text, jsonb, bigint) from public, anon;
grant execute on function public.maha_save_platform_setting(text, jsonb, bigint) to authenticated;

commit;
