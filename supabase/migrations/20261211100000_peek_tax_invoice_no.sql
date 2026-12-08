-- Tax Invoice number preview (provider Billing page): shows the number the next Tax Invoice of a hotel will get, so the Number box
-- is not empty. It only LOOKS at the counter (it never uses a number); the real number is still given, gapless, when the invoice is saved
-- (maha_next_tax_invoice_no). Same rule as that function: one counter for each country (of the hotel) and month (of the invoice date).
-- Platform admin only.
create or replace function public.maha_peek_tax_invoice_no(p_property uuid, p_date date) returns text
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
  v_scope := 'TIV-' || v_cc || to_char(p_date, 'YYYY') || '/' || to_char(p_date, 'MM');
  select c.last_no into v_last from public.maha_billing_counters c where c.scope = v_scope;
  return v_scope || '/' || lpad((coalesce(v_last, 0) + 1)::text, 3, '0');
end $$;
revoke all on function public.maha_peek_tax_invoice_no(uuid, date) from public, anon;
grant execute on function public.maha_peek_tax_invoice_no(uuid, date) to authenticated;
