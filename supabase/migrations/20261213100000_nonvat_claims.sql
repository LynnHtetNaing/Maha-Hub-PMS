-- Non-VAT payment claims.
-- A Non-VAT hotel presses "I have paid" (the slip is optional). The claim waits in the Console (Non-VAT Setting) until the admin
-- confirms it or says "Not received" (with a reason the hotel sees). A slip that passes the automatic check (amount, date, receiver,
-- not used before) is marked auto_ok - it still waits for the admin, but the hotel is not asked again meanwhile.
-- Builds on maha_billing_slips from 20261212100000_billing_vat_nonvat.sql.

begin;

alter table public.maha_billing_slips alter column path drop not null;
alter table public.maha_billing_slips alter column file_name drop not null;
alter table public.maha_billing_slips alter column mime drop not null;
alter table public.maha_billing_slips alter column size_bytes drop not null;

alter table public.maha_billing_slips add column if not exists reject_reason text;
alter table public.maha_billing_slips add column if not exists file_hash text;
alter table public.maha_billing_slips add column if not exists check_result jsonb;
alter table public.maha_billing_slips add column if not exists auto_ok boolean not null default false;

alter table public.maha_billing_slips drop constraint if exists maha_billing_slips_reason_len;
alter table public.maha_billing_slips add constraint maha_billing_slips_reason_len check (reject_reason is null or length(reject_reason) <= 300);
alter table public.maha_billing_slips drop constraint if exists maha_billing_slips_hash_len;
alter table public.maha_billing_slips add constraint maha_billing_slips_hash_len check (file_hash is null or length(file_hash) = 64);

create index if not exists maha_billing_slips_hash_idx on public.maha_billing_slips(file_hash) where file_hash is not null;

-- a hotel may only start a plain waiting claim: the check result and "auto ok" are written by the server only
drop policy if exists maha_billing_slips_insert on public.maha_billing_slips;
create policy maha_billing_slips_insert on public.maha_billing_slips for insert to authenticated
with check ((public.maha_can_access_property(property_id) or public.maha_is_platform_admin())
            and status = 'waiting' and auto_ok = false and check_result is null and reject_reason is null and file_hash is null);

commit;
