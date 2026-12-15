-- Maha CRM: the authorised signature that is printed on an invoice after it is approved.
--   * One row only (id = 1). It is drawn once on the desktop in the CRM, by the provider (the authorised person).
--   * Only the provider can write or change it. The CRM team can read it, because every invoice the CRM makes prints it automatically (no signing one by one).
-- NOT APPLIED YET. Run it on the staging project first, then on the main project, only after the owner says yes.

begin;

create table if not exists public.maha_crm_signature (
  id integer primary key check (id = 1),
  image text not null check (length(image) between 100 and 300000 and image ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists maha_crm_signature_updated_by_idx on public.maha_crm_signature(updated_by);

alter table public.maha_crm_signature enable row level security;
revoke all on public.maha_crm_signature from public, anon, authenticated;
grant select, insert, update on public.maha_crm_signature to authenticated;

drop policy if exists maha_crm_signature_select on public.maha_crm_signature;
create policy maha_crm_signature_select on public.maha_crm_signature for select to authenticated
using (public.maha_is_crm_member() or public.maha_is_platform_admin());

drop policy if exists maha_crm_signature_insert on public.maha_crm_signature;
create policy maha_crm_signature_insert on public.maha_crm_signature for insert to authenticated
with check (public.maha_is_platform_admin());

drop policy if exists maha_crm_signature_update on public.maha_crm_signature;
create policy maha_crm_signature_update on public.maha_crm_signature for update to authenticated
using (public.maha_is_platform_admin()) with check (public.maha_is_platform_admin());

commit;
