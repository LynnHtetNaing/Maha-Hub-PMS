-- Maha Hub billing: invoices of several hotels of one chain billed and paid together.
--
--   * The provider ticks open invoices of different hotels and groups them (maha_billing_group_set). Nothing is created or changed in the
--     invoices themselves: each keeps its own hotel, number, price and tax number. The group is only a shared group_id.
--   * A hotel that has an open invoice in a group sees the other hotels' open invoices of that group (maha_billing_group_docs) and pays them all
--     in one payment. Hotels without a group see exactly what they see today.
--   * One transfer slip (maha_billing_slips) can carry the invoices of every hotel of a group: group_id + property_ids. Every hotel of the group
--     can read that claim, so a waiting / "not received" notice shows at all of them. The provider confirms or rejects it once.
-- Needs 20261103_030_billing_records.sql and 20261212100000_billing_vat_nonvat.sql first.

begin;

alter table public.maha_billing_docs add column if not exists group_id uuid;
create index if not exists maha_billing_docs_group_idx on public.maha_billing_docs(group_id) where group_id is not null;

alter table public.maha_billing_slips add column if not exists group_id uuid;
alter table public.maha_billing_slips add column if not exists property_ids uuid[];
create index if not exists maha_billing_slips_property_ids_idx on public.maha_billing_slips using gin (property_ids);

-- Provider: group open invoices (p_clear = false) or ungroup them (p_clear = true).
-- Only open tax invoices; two or more hotels; one currency, one tax type (VAT / Non-VAT) and one country (the VAT rate follows the country).
create or replace function public.maha_billing_group_set(p_doc_ids uuid[], p_clear boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
  v_gid uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication-required' using errcode = '28000'; end if;
  if not public.maha_is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_doc_ids is null or cardinality(p_doc_ids) = 0 then raise exception 'no-invoices' using errcode = '22023'; end if;
  if p_clear then
    update public.maha_billing_docs set group_id = null where id = any(p_doc_ids) and status = 'open';
    return null;
  end if;
  if cardinality(p_doc_ids) < 2 or cardinality(p_doc_ids) > 12 then raise exception 'two-or-more-invoices' using errcode = '22023'; end if;
  select count(*) into v_n from public.maha_billing_docs d where d.id = any(p_doc_ids) and d.kind = 'invoice' and d.status = 'open';
  if v_n <> cardinality(p_doc_ids) then raise exception 'only-open-invoices' using errcode = '22023'; end if;
  if (select count(distinct d.property_id) from public.maha_billing_docs d where d.id = any(p_doc_ids)) < 2 then
    raise exception 'two-or-more-hotels' using errcode = '22023';
  end if;
  if (select count(distinct upper(d.currency)) from public.maha_billing_docs d where d.id = any(p_doc_ids)) <> 1 then
    raise exception 'different-currency' using errcode = '22023';
  end if;
  if (select count(distinct d.tax_mode) from public.maha_billing_docs d where d.id = any(p_doc_ids)) <> 1 then
    raise exception 'different-tax-type' using errcode = '22023';
  end if;
  if (select count(distinct coalesce(p.country, '')) from public.maha_billing_docs d join public.maha_properties p on p.id = d.property_id where d.id = any(p_doc_ids)) <> 1 then
    raise exception 'different-country' using errcode = '22023';
  end if;
  v_gid := gen_random_uuid();
  update public.maha_billing_docs set group_id = v_gid where id = any(p_doc_ids);
  return v_gid;
end $$;
revoke all on function public.maha_billing_group_set(uuid[], boolean) from public, anon;
grant execute on function public.maha_billing_group_set(uuid[], boolean) to authenticated;

-- A hotel: its own open invoices that are in a group, plus the open invoices of the other hotels in the same groups.
create or replace function public.maha_billing_group_docs(p_property uuid)
returns table (id uuid, property_id uuid, property_code text, property_name text, group_id uuid, kind text, no text, doc_date date,
               period_from date, period_to date, amount numeric, currency text, tax_mode text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'authentication-required' using errcode = '28000'; end if;
  if not (public.maha_can_access_property(p_property) or public.maha_is_platform_admin()) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select d.id, d.property_id, p.property_code::text, p.name::text, d.group_id, d.kind::text, d.no::text, d.doc_date, d.period_from, d.period_to,
         d.amount, d.currency::text, d.tax_mode::text, d.status::text, d.created_at
  from public.maha_billing_docs d
  join public.maha_properties p on p.id = d.property_id
  where d.kind = 'invoice' and d.status = 'open'
    and d.group_id in (select g.group_id from public.maha_billing_docs g
                       where g.property_id = p_property and g.kind = 'invoice' and g.status = 'open' and g.group_id is not null)
  order by d.doc_date, d.created_at;
end $$;
revoke all on function public.maha_billing_group_docs(uuid) from public, anon;
grant execute on function public.maha_billing_group_docs(uuid) to authenticated;

-- A claim with a group: every invoice must be open and in that group (or be an open invoice of the paying hotel itself), and the paying hotel must own at least one.
-- property_ids (every hotel of the claim) is filled by the server, never by the browser.
create or replace function public.maha_billing_slips_group() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  if new.group_id is null then
    new.property_ids := array[new.property_id];
    return new;
  end if;
  select count(*) into v_n from public.maha_billing_docs d
   where d.id = any(new.doc_ids) and d.status = 'open' and d.kind = 'invoice' and (d.group_id = new.group_id or d.property_id = new.property_id);
  if v_n <> cardinality(new.doc_ids) then raise exception 'the invoices do not belong to this group' using errcode = '22023'; end if;
  if not exists (select 1 from public.maha_billing_docs d where d.id = any(new.doc_ids) and d.property_id = new.property_id) then
    raise exception 'the paying hotel has no invoice in this group' using errcode = '42501';
  end if;
  select array_agg(distinct d.property_id) into new.property_ids from public.maha_billing_docs d where d.id = any(new.doc_ids);
  return new;
end $$;
revoke all on function public.maha_billing_slips_group() from public, anon, authenticated;
drop trigger if exists maha_billing_slips_group_trg on public.maha_billing_slips;
create trigger maha_billing_slips_group_trg before insert on public.maha_billing_slips for each row execute function public.maha_billing_slips_group();

-- every hotel of a group claim can read the claim (so the waiting / "not received" notice shows at all of them)
drop policy if exists maha_billing_slips_select on public.maha_billing_slips;
create policy maha_billing_slips_select on public.maha_billing_slips for select to authenticated
using (public.maha_can_access_property(property_id) or public.maha_is_platform_admin()
       or exists (select 1 from unnest(coalesce(property_ids, '{}'::uuid[])) x where public.maha_can_access_property(x)));

commit;
