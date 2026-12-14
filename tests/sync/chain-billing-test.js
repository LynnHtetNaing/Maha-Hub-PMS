/* Chain billing: the provider ticks open invoices of the hotels of a chain together; the hotels see only what was ticked and pay once.
     node tests/sync/chain-billing-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const mig = fs.readFileSync('supabase/migrations/20261215120000_chain_billing_groups.sql', 'utf8');
const fn = fs.readFileSync('supabase/functions/stripe-billing-pay/index.ts', 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('migration: group_id on invoices and claims, claim keeps the hotels (property_ids)', /alter table public\.maha_billing_docs add column if not exists group_id uuid/.test(mig) && /maha_billing_slips add column if not exists property_ids uuid\[\]/.test(mig));
T('migration: only the provider groups; open invoices, 2+ hotels, one currency, one tax type, one country, max 12', /maha_is_platform_admin\(\)\) then raise exception 'forbidden'/.test(mig) && /only-open-invoices/.test(mig) && /two-or-more-hotels/.test(mig) && /different-currency/.test(mig) && /different-tax-type/.test(mig) && /different-country/.test(mig) && /cardinality\(p_doc_ids\) > 12/.test(mig));
T('migration: a hotel reads only the groups it has an own open invoice in', /g\.property_id = p_property and g\.kind = 'invoice' and g\.status = 'open' and g\.group_id is not null/.test(mig) && /maha_can_access_property\(p_property\)/.test(mig));
T('migration: a claim is checked by the server (invoices in the group or own, paying hotel owns one) and property_ids is filled there', /new\.doc_ids\) and d\.status = 'open' and d\.kind = 'invoice' and \(d\.group_id = new\.group_id or d\.property_id = new\.property_id\)/.test(mig) && /into new\.property_ids/.test(mig) && /before insert on public\.maha_billing_slips/.test(mig));
T('migration: every hotel of a claim can read it (waiting / not received shows at all of them)', /unnest\(coalesce\(property_ids/.test(mig));
T('card function: chain payment only inside ONE group the caller has an invoice in; one country; Non-VAT never by card', /gids\.length !== 1/.test(fn) && /rlsIds\.has\(d\.id\) && d\.group_id === gids\[0\]/.test(fn) && /new Set\(props\.map/.test(fn) && /non_vat_invoice/.test(fn) && /\(!chainPay && d\.property_id !== doc\.property_id\)/.test(fn));
T('hotel window: the chain list comes from the server (only what the provider ticked), same tax type, other hotels marked', /maha_billing_group_docs/.test(src) && /\(x\.tax_mode\|\|'vat'\)===mode&&!list\.some\(d=>d\.id===x\.id\)\)\.map\(x=>\(\{\.\.\.x,_other:true/.test(src));
T('rows: the hotel name in small grey text under the invoice number, only in a chain window', /\$\{d\._hotel\?`<small class="sp2-hn">/.test(src) && /\.sp2-hn\{display:block;font-size:11px;color:#7a8f82/.test(src));
T('bank slip: one claim with the group for the whole list', /if\(g\)body\.group_id=g\.group_id/.test(src));
T('card: only the own hotel date moves on this side; a hotel paid from another hotel catches up when it opens', /subApplyPaid\(h,\(root\._docs\|\|\[\]\)\.filter\(d=>!d\._other\)\)/.test(src) && /paid together with your chain/.test(src));
T('every hotel of a claim sees its waiting / not received notice', /or=\(property_id\.eq\.'\+pid\+',property_ids\.cs\.\{'\+pid\+'\}\)/.test(src));
T('provider: one grouped claim row, confirm / not received once, each hotel date moves by its own invoices', /<b>Chain total<\/b>/.test(src) && /for\(const q of parts\)/.test(src) && /d\.property_id===q\.id/.test(src));
T('provider: tick screen "Bill with the chain..." with Bill together / Separate again and plain error messages', /id="bgGrp"/.test(src) && /async function provGroupModal/.test(src) && /rpc\/maha_billing_group_set/.test(src) && /'different-tax-type':'VAT and Non-VAT invoices cannot be billed together\.'/.test(src));
T('invoices are not changed: no new invoice, number or amount is made by grouping', !/maha_billing_group_set[^;]*insert into public\.maha_billing_docs/.test(mig));
process.exit(fails ? 1 : 0);
