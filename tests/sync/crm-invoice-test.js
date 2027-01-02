/* The CRM invoice made when a quotation is signed: lines from the quotation, 15 days credit, the database number (N-TIV series), A4 one page,
   Bill To, bilingual remarks, the Bank box, and the first invoice made at signing.
     node tests/sync/crm-invoice-test.js */
const fs = require('fs'), vm = require('vm');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const crm = fs.readFileSync('crm/index.html', 'utf8'), mig = fs.readFileSync('supabase/migrations/20261217100000_crm_invoice_numbers.sql', 'utf8');

/* the database function */
T('the invoice number comes from the same non-VAT series as the Provider console Billing, with no VAT yet', /maha_next_tax_invoice_no\(p_country, p_date, true\)/.test(mig) && /nvat boolean not null default true/.test(mig));
T('only a CRM member or the provider can take a number; an anonymous visitor cannot run it', /maha_is_crm_member\(\) or public\.maha_is_platform_admin\(\)/.test(mig) && /revoke all on function public\.maha_claim_invoice_no\(text, text, text, text, date\) from public, anon;/.test(mig));
T('the same invoice asked for again gets the same number (a lock per invoice, then a look-up)', /pg_advisory_xact_lock\(hashtext\('maha_invoice_no:'/.test(mig) && /where n\.invoice_key = p_invoice_key/.test(mig));
T('the table is closed to direct writes (numbers are given only by the function), has row level security and an index on every foreign key', /enable row level security/.test(mig) && /grant select on public\.maha_crm_invoice_numbers to authenticated/.test(mig) && !/grant (insert|update|delete)/.test(mig) && /maha_crm_invoice_numbers_property_idx/.test(mig) && /maha_crm_invoice_numbers_claimed_by_idx/.test(mig));
T('the migration says it is not applied yet and is a single transaction', /NOT APPLIED YET/.test(mig) && /^begin;$/m.test(mig) && /^commit;$/m.test(mig));

/* the CRM code, run for real */
const grab = re => { const m = crm.match(re); if (!m) throw new Error('missing ' + re); return m[0]; };
const a = crm.indexOf('const INV_CREDIT_DAYS'), b = crm.indexOf('function msaFromQuote(q)');
T('the invoice block is in the CRM, before the MSA code', a > 0 && b > a);
const code = [grab(/^const fmt = .*;$/m), grab(/^const esc = .*;$/m), grab(/^const uid = .*;$/m), grab(/^const today = .*;$/m), grab(/^const addDays = .*;$/m), grab(/^const longDate = .*;$/m), grab(/^const curOf = .*;$/m),
  grab(/^const qpNum = .*;$/m), grab(/^function qpDisc\(.*$/m), grab(/^const qpUnitCad = .*;$/m), grab(/^const ASSET_FONTS = .*;$/m), grab(/^const ASSET_LOGO = .*;$/m), grab(/^const QUOTE_TEMPLATE_RAW = .*;$/m), grab(/^const withAssets = .*;$/m), grab(/^const QUOTE_TEMPLATE = .*;$/m), crm.slice(a, b)].join('\n');
const saved = [], ctx = {console, localStorage: {_m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); }}, ACTIONS: {}, ICON: {pdf: ''}, convertLegacyQuote: q => q, K: () => [], byId: id => ({id, name: 'V Check Inn Sukhumvit 22', address: '318-318/1 Sukhumvit 22 Road Klongtoey, Bangkok 10110', country: 'Thailand'}), save: async r => { saved.push(r); return r; }, toast: () => {}, Auth: {required: false}, countryCode: () => 'TH', canonCountry: c => c, TextEncoder, download: () => {}, field: () => '', openSheet: () => {}, $: () => null, $$: () => [], window: {}};
vm.createContext(ctx); vm.runInContext(code + '\nthis.__x = {INV_CREDIT_DAYS, amountWords, numWords, invoiceLines, invTotal, invoiceFromQuote, buildInvoiceHTML, invRow, SIG_OK, sigGet, sigSet};', ctx);
const X = ctx.__x;
T('the credit term is 15 days (the MSA, clause 5)', X.INV_CREDIT_DAYS === 15);
T('the amount in words: whole baht, satang, thousands and hyphens', X.amountWords(15000, 'THB') === 'Fifteen Thousand Baht Only' && X.amountWords(5000, 'THB') === 'Five Thousand Baht Only' && X.amountWords(1234.5, 'THB') === 'One Thousand Two Hundred Thirty-Four Baht and Fifty Satang Only' && X.amountWords(0, 'THB') === 'Zero Baht Only');
const q = {id: 'q1', no: 'MH-TH2026/12/001', hotelId: 'h1', currency: 'THB', status: 'Accepted', items: [
  {id: 'lg_1', name: 'System Set-Up', on: true, price: '3000', unit: 'per / one time', disc: '100%', discNote: 'Waived', pay: ''},
  {id: 'pms', name: 'Property Management System (PMS)', on: true, price: '5000', unit: 'per / month', disc: '', pay: 'Per 6 months'},
  {id: 'be', name: 'Booking Engine', on: true, price: '12000', unit: 'per / year', disc: '10%', pay: 'Per year'},
  {id: 'rev', name: 'Revenue Management', on: true, price: '8', unit: '% per booking', disc: '', pay: 'Per booking'},
  {id: 'off', name: 'Not chosen', on: false, price: '999', unit: 'per / month', disc: '', pay: ''}]};
const lines = X.invoiceLines(q, '2026-12-01');
T('the lines come from the quotation: the waived set-up fee at 0.00, the first 6 months of the PMS, the yearly product after its discount; a commission and a product that is not ticked are left out', lines.length === 3 && lines[0].amount === 0 && /waived/.test(lines[0].desc) && lines[1].amount === 30000 && /per 6 months for December 2026 – May 2027/.test(lines[1].desc) && lines[2].amount === 10800 && !lines.some(l => /Revenue|Not chosen/.test(l.desc)));
T('the total is the sum of the lines', X.invTotal(lines) === 40800);
const inv = {id: 'i1', kind: 'invoice', no: 'N-TIV-TH2026/12/001', hotelId: 'h1', hotelName: 'V Check Inn Sukhumvit 22', date: '2026-12-01', creditDays: 15, dueDate: '2026-12-16', currency: 'THB', lines: [{desc: 'PMS per 6 months for December 2026 – May 2027', amount: 5000}, {desc: 'Set-up fee (waived)', amount: 0}], total: 5000, status: 'open'};
const html = X.buildInvoiceHTML(inv);
T('the invoice page: soft header with the invoice number, date and credit box, INVOICE title, A4 portrait with no page margin, backgrounds print', /<h1>INVOICE<\/h1>/.test(html) && /<span>Invoice No\.<\/span><b>N-TIV-TH2026\/12\/001<\/b>/.test(html) && /<b style="color:var\(--g6\)">15 days<\/b>/.test(html) && /@page\{size:A4 portrait;margin:0\}/.test(html) && /print-color-adjust:exact/.test(html));
T('Bill to (green title) with the hotel name and its address from the CRM', /<div class="sec">Bill to<\/div><b>V Check Inn Sukhumvit 22<\/b><div class="sub">318-318\/1 Sukhumvit 22 Road Klongtoey, Bangkok 10110<\/div>/.test(html));
T('the grid: invoice number, date, credit term 15, due date 16 December 2026', /<div class="gc">15<\/div><div class="gc">16 December 2026<\/div>/.test(html));
T('the description table, the green Grand total cell and the amount in words', /<div class="gl">PMS per 6 months for December 2026 – May 2027<\/div>/.test(html) && /<div class="gr">5,000\.00<\/div>/.test(html) && /<div class="gv">5,000\.00<\/div>/.test(html) && /Five Thousand Baht Only/.test(html));
T('the Bank box (SCB), a gap, then the bilingual Remarks (English and Thai for every clause) and the signature line just above Authorized signature', /Siam Commercial Bank \(SCB\)/.test(html) && /\.pay\{[^}]*margin-bottom:18px/.test(html) && /Remarks · หมายเหตุ/.test(html) && (html.match(/class="thx"/g) || []).length === 3 && /<div class="sl"><\/div><div class="au">Authorized signature<\/div>/.test(html));
T('the current gate logo and the PMS fonts are inside the page (nothing is fetched), and the watermark is in the body only', /data:image\/png;base64,/.test(html) && /@font-face/.test(html) && /\.pg::after\{[^}]*top:160px/.test(html));
T('the page fits itself to one A4 page (tighter spacing, then smaller remarks) and opens the print window', /document\.body\.classList\.add\('tight'\)/.test(html) && /document\.body\.classList\.add\('tight2'\)/.test(html) && /window\.print\(\)/.test(html) && /@media print\{\.qtb\{display:none!important\}/.test(html));


/* the stamp and the signature */
const sigData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const withSig = X.buildInvoiceHTML(inv, sigData), bad = X.buildInvoiceHTML(inv, 'javascript:alert(1)');
T('the company stamp (blue ink, the gate logo inside the ring, the company name and Bangkok Thailand curved round it) is on every invoice, upright and centred in the signatory box', /<div class="stamp"><svg viewBox="0 0 120 120">/.test(html) && /MAHA HUB GROUP OF COMPANIES LIMITED/.test(html.slice(html.indexOf('class="stamp"'))) && /BANGKOK · THAILAND/.test(html) && /<img class="lg"[^>]*src="data:image\/png;base64,/.test(html) && /\.stamp\{position:absolute;left:50%;top:50%;[^}]*transform:translate\(-50%,-50%\);color:#1d3f9a/.test(html) && !/rotate\(-/.test(html.slice(html.indexOf('.stamp{'), html.indexOf('.stamp{') + 300)));
T('with no signature saved the invoice prints the stamp only; with one saved it prints the signature above the Authorized signature line, with no signing one by one', !/<img class="sg"/.test(html) && withSig.includes('<img class="sg" src="' + sigData + '"') && /\.sg\{position:absolute;[^}]*bottom:30px/.test(html));
T('only a PNG picture is ever printed as the signature (anything else is ignored)', X.SIG_OK(sigData) && !X.SIG_OK('javascript:alert(1)') && !X.SIG_OK('data:image/svg+xml;base64,AAAA') && !/class="sg"/.test(bad));
T('the signature is drawn once in Admin > My signature (CEO only), kept in the database, and read by every invoice that is opened', /\['My signature', 'act:sigPad', 'userplus'\]/.test(crm) && /if \(!Auth\.isProvider\(\)\) \{ toast\('Only the CEO can set the signature'\); return; \}/.test(crm) && /buildInvoiceHTML\(inv, await sigGet\(\)\)/.test(crm) && /maha_crm_signature/.test(crm));
const sigMig = fs.readFileSync('supabase/migrations/20261218100000_crm_signature.sql', 'utf8');
T('the signature table: one row, a PNG picture only, the CRM team can read it, only the provider can write or change it, no delete, no anonymous access', /check \(id = 1\)/.test(sigMig) && /data:image\/png;base64/.test(sigMig) && /maha_crm_signature_select[\s\S]*?maha_is_crm_member\(\) or public\.maha_is_platform_admin\(\)/.test(sigMig) && /maha_crm_signature_insert[\s\S]*?with check \(public\.maha_is_platform_admin\(\)\)/.test(sigMig) && /maha_crm_signature_update[\s\S]*?using \(public\.maha_is_platform_admin\(\)\)/.test(sigMig) && !/grant [^;]*delete/.test(sigMig) && /revoke all on public\.maha_crm_signature from public, anon, authenticated/.test(sigMig) && /NOT APPLIED YET/.test(sigMig));


/* payment comes after the invoice: optional in the Sign window, and Record payment on the invoice */
T('the Sign window no longer needs the payment date, the amount paid or the tax invoice number (all optional)', /req\('Payment date', false\)/.test(crm) && /req\('Amount paid', false\)/.test(crm) && /req\('Tax invoice number', false\)/.test(crm) && !/\['payDate', 'Payment date'\], \['taxNo'/.test(crm) && /payDate: g\('payDate'\), payAmt: g\('payAmt'\), taxNo: g\('taxNo'\)/.test(crm));
T('an open invoice has Record payment (date, amount paid, tax invoice number, slip up to 5 images); a paid one shows Paid and its date and can no longer be edited', /data-act="invPay"/.test(crm) && /Record payment/.test(crm) && /Payment date <i class="req">\*<\/i>/.test(crm) && /Amount paid \(/.test(crm) && /slips\.length \+ fs\.length > 5/.test(crm) && /inv-paid/.test(crm) && /status: 'paid', paidDate: p\.date, paidAmount: amt/.test(crm) && /dis = inv\.status !== 'open'/.test(crm));
T('recording a payment also fills the quotation (payment date, amount, tax invoice number, slips) for the lists and reports', /q\.signInfo = \{\.\.\.\(q\.signInfo \|\| \{\}\), payDate: p\.date, payAmt: String\(amt\)/.test(crm));

/* the first invoice at signing */
T('signing a quotation makes its first invoice (once: a quotation that already has one gets no second)', /let inv0 = null; try \{ inv0 = await invoiceFromQuote\(q\); if \(inv0 && g\('payDate'\) && inv0\.status === 'open'\)/.test(crm) && /K\('invoice'\)\.find\(x => x\.quoteId === q\.id && x\.seq === 1\)/.test(crm));
T('the number is taken from the database before the invoice is saved; with no number nothing is saved', /const no = await claimInvoiceNo\(h, date, q\.id \+ ':1', q\.id\); if \(!no\) \{ toast\(NO_INV\); return null; \}/.test(crm));
T('the signed quotation shows its invoice (PDF, Edit) or Make invoice in the quotation list', /\$\{invRow\(q\)\}/.test(crm) && /invOpen/.test(crm) && /invEdit/.test(crm) && /invMake/.test(crm));
fs.writeFileSync(process.env.INV_OUT || require('os').tmpdir() + '/crm-invoice-sample-out.html', html);
(async () => { ctx.Auth.required = false; await X.sigSet(sigData); T('the signature is saved and read back (local test copy)', (await X.sigGet(true)) === sigData); const r = await X.invoiceFromQuote(q); T('invoiceFromQuote saves an open, non-VAT invoice of 40,800 with 15 days credit and a number in the N-TIV series', !!r && saved.length === 1 && /^N-TIV-TH\d{4}\/\d{2}\/\d{3}$/.test(r.no) && r.total === 40800 && r.creditDays === 15 && r.status === 'open' && r.taxMode === 'nvat' && r.seq === 1);
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0); })();
