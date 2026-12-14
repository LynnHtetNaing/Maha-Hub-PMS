-- Maha Hub Billing: the exact time an invoice was paid, and the items / terms of a quotation.
--   * paid_at is set by the database the moment a record turns Paid (card, slip, "Mark paid", chain payment: all go through the status).
--   * details (jsonb) holds a quotation's items and its terms and conditions (text written by the provider, or the default terms).
-- Older paid invoices keep paid_at empty: the pages then show the date only.

begin;

alter table public.maha_billing_docs add column if not exists paid_at timestamptz;
alter table public.maha_billing_docs add column if not exists details jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'maha_billing_docs_details_size') then
    alter table public.maha_billing_docs add constraint maha_billing_docs_details_size
      check (details is null or pg_column_size(details) <= 40000);
  end if;
end $$;

create or replace function public.maha_billing_docs_paid_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') and new.paid_at is null then
    new.paid_at := now();
  elsif new.status is distinct from 'paid' then
    new.paid_at := null;
  end if;
  return new;
end $$;

drop trigger if exists maha_billing_docs_paid_at on public.maha_billing_docs;
create trigger maha_billing_docs_paid_at before insert or update on public.maha_billing_docs
  for each row execute function public.maha_billing_docs_paid_at();

commit;
