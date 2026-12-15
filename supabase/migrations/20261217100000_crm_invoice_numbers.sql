-- Maha CRM: the invoice number of a hotel that is not in the PMS yet.
--   * The CRM makes the first invoice when a quotation is signed. The number comes from the same series as the Provider console Billing
--     (N-TIV-TH2026/12/001 for a non-VAT invoice, by country and month, no gap and no repeat), so the two systems can never give the same number.
--   * The same invoice asked for again (same key) gets the same number back.
--   * property_id stays empty until the hotel is set up in the PMS; then the PMS links it and the Subscription window can show it.
-- NOT APPLIED YET. Run it on the staging project first, then on the main project, only after the owner says yes.

begin;

create table if not exists public.maha_crm_invoice_numbers (
  invoice_key text primary key check (length(btrim(invoice_key)) between 1 and 120),
  quote_id text not null check (length(btrim(quote_id)) between 1 and 80),
  hotel_id text not null check (length(btrim(hotel_id)) between 1 and 80),
  no text not null unique,
  doc_date date not null,
  nvat boolean not null default true,
  property_id uuid references public.maha_properties(id) on delete set null,
  claimed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists maha_crm_invoice_numbers_property_idx on public.maha_crm_invoice_numbers(property_id);
create index if not exists maha_crm_invoice_numbers_claimed_by_idx on public.maha_crm_invoice_numbers(claimed_by);

alter table public.maha_crm_invoice_numbers enable row level security;
revoke all on public.maha_crm_invoice_numbers from public, anon, authenticated;
grant select on public.maha_crm_invoice_numbers to authenticated;   -- numbers are given only by the function below

drop policy if exists maha_crm_invoice_numbers_select on public.maha_crm_invoice_numbers;
create policy maha_crm_invoice_numbers_select on public.maha_crm_invoice_numbers for select to authenticated
using (public.maha_is_crm_member() or public.maha_is_platform_admin());

create or replace function public.maha_claim_invoice_no(p_invoice_key text, p_quote_id text, p_hotel_id text, p_country text, p_date date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_no text;
begin
  -- a signed-in person must be a CRM member or the provider; the trusted server / SQL editor (no sign-in) is let through, an anonymous visitor cannot run it at all
  if (select auth.uid()) is not null and not (public.maha_is_crm_member() or public.maha_is_platform_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_invoice_key is null or length(btrim(p_invoice_key)) not between 1 and 120 then raise exception 'invoice key needed' using errcode = '22023'; end if;
  if p_quote_id is null or length(btrim(p_quote_id)) not between 1 and 80 then raise exception 'quotation id needed' using errcode = '22023'; end if;
  if p_hotel_id is null or length(btrim(p_hotel_id)) not between 1 and 80 then raise exception 'hotel id needed' using errcode = '22023'; end if;
  if p_date is null then raise exception 'invoice date needed' using errcode = '22023'; end if;

  -- one request at a time for the same invoice: the second one waits here and then gets the same number
  perform pg_advisory_xact_lock(hashtext('maha_invoice_no:' || p_invoice_key));
  select n.no into v_no from public.maha_crm_invoice_numbers n where n.invoice_key = p_invoice_key;
  if found then return v_no; end if;

  -- no VAT registration yet: every invoice is non-VAT (N-TIV series, the same counters as the Provider console Billing)
  v_no := public.maha_next_tax_invoice_no(p_country, p_date, true);
  insert into public.maha_crm_invoice_numbers (invoice_key, quote_id, hotel_id, no, doc_date, nvat, claimed_by)
  values (p_invoice_key, p_quote_id, p_hotel_id, v_no, p_date, true, (select auth.uid()));
  return v_no;
end $$;
revoke all on function public.maha_claim_invoice_no(text, text, text, text, date) from public, anon;
grant execute on function public.maha_claim_invoice_no(text, text, text, text, date) to authenticated;   -- the function itself checks CRM member / provider

commit;
