-- Maha Hub Billing: a Receipt for every paid invoice, with its own gapless number.
--   * receipt_no    N-RCT-TH2026/12/001 (Non-VAT) or RCT-TH2026/12/001 (VAT): one counter for each series, country and month, shared by every hotel,
--                   like the invoice numbers. The database gives it at the moment an invoice turns Paid (card, slip, "Mark paid", chain payment: all go through the status).
--   * receipt_date  the real date (Bangkok) the receipt was made; it is the date on the red RECEIVED stamp.
--   * invoice_sent_at / receipt_sent_at   when the invoice / receipt was mailed to the hotel's billing email (empty = not sent yet).
-- A receipt number never changes and is never given twice: an invoice that is set back to open and paid again keeps its first receipt.
-- Older paid invoices have no receipt (empty). Needs 20261212100000_billing_vat_nonvat.sql and 20261216100000_billing_paid_at_and_quote_details.sql first.

begin;

alter table public.maha_billing_docs add column if not exists receipt_no text;
alter table public.maha_billing_docs add column if not exists receipt_date date;
alter table public.maha_billing_docs add column if not exists invoice_sent_at timestamptz;
alter table public.maha_billing_docs add column if not exists receipt_sent_at timestamptz;
create unique index if not exists maha_billing_docs_receipt_no_uq on public.maha_billing_docs(receipt_no) where receipt_no is not null;

-- the next receipt number: one counter for each series (RCT or N-RCT), country and month
create or replace function public.maha_next_receipt_no(p_country text, p_date date, p_nvat boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_cc text := public.maha_country_code(p_country);
  v_scope text;
  v_n integer;
begin
  if v_cc is null then raise exception 'unknown country for the receipt number: set the hotel country first' using errcode = '22023'; end if;
  if p_date is null then raise exception 'receipt date needed' using errcode = '22023'; end if;
  v_scope := case when p_nvat then 'N-RCT-' else 'RCT-' end || v_cc || to_char(p_date, 'YYYY') || '/' || to_char(p_date, 'MM');
  insert into public.maha_billing_counters as c (scope, last_no) values (v_scope, 1)
  on conflict (scope) do update set last_no = c.last_no + 1, updated_at = now()
  returning c.last_no into v_n;
  return v_scope || '/' || lpad(v_n::text, 3, '0');
end $$;
revoke all on function public.maha_next_receipt_no(text, date, boolean) from public, anon, authenticated;

create or replace function public.maha_billing_docs_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_country text;
  v_day date;
begin
  if tg_op = 'UPDATE' and old.receipt_no is not null then
    -- a receipt number and its date never change, whatever the caller sends
    new.receipt_no := old.receipt_no;
    new.receipt_date := old.receipt_date;
  else
    -- nobody can type a receipt number: only the line below gives one
    new.receipt_no := null;
    new.receipt_date := null;
  end if;
  -- only the moment an invoice turns Paid makes a receipt: an older paid invoice that is merely edited does not get one
  if new.kind = 'invoice' and new.status = 'paid' and new.receipt_no is null and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    select p.country into v_country from public.maha_properties p where p.id = new.property_id;
    v_day := (coalesce(new.paid_at, now()) at time zone 'Asia/Bangkok')::date;
    new.receipt_no := public.maha_next_receipt_no(v_country, v_day, new.tax_mode = 'nvat');
    new.receipt_date := v_day;
  end if;
  return new;
end $$;
revoke all on function public.maha_billing_docs_receipt() from public, anon, authenticated;

-- named so it runs after the paid_at trigger (maha_billing_docs_paid_at), which fills paid_at first
drop trigger if exists maha_billing_docs_receipt on public.maha_billing_docs;
create trigger maha_billing_docs_receipt before insert or update on public.maha_billing_docs
  for each row execute function public.maha_billing_docs_receipt();

commit;
