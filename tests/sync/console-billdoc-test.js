/* Console billing: the Invoice and Receipt pages (shared with the CRM design), the receipt number from the database, the Billing email and the mail function */
const fs = require('fs'), path = require('path'), rd = p => fs.readFileSync(path.join(__dirname, '../../', p), 'utf8');
const crm = rd('crm/index.html'), pms = rd('ecosystem/index.html'), js = rd('brand/maha/maha-billdoc.js'), sql = rd('supabase/migrations/20261219100000_billing_receipts.sql'), fn = rd('supabase/functions/maha-billing-mail/index.ts');
let fail = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
global.window = {}; new Function(js)(); const D = window.MahaBillDoc;
const d = {no: 'N-TIV-TH2026/12/013', date: '2026-12-01', creditDays: 15, due: '2026-12-16', cur: 'THB', total: 10000, billName: 'V Management Company', billAddr: '318 Sukhumvit 22',
  lines: [{desc: 'PMS 6 Months for (Evo Resort) from Dec 2026 - May 2027', amount: 5000}, {desc: 'PMS 6 Months for (Sab Residence) from Dec 2026 - May 2027', amount: 5000}],
  bank: {bank: 'Krungthai Bank (KTB)', accNo: '678-954-4488', accName: 'Leah Genova Escopin'}, sig: '', receiptNo: 'N-RCT-TH2026/12/004', paidDate: '2026-12-08', forNo: 'N-TIV-TH2026/12/013'};
const inv = D.invoiceHTML(d), rc = D.receiptHTML(d);
T('the shared page file copies the CRM invoice design (CSS, Thai remarks, stamp ring, gate logo)', ['INV_CSS', 'INV_TH', 'INV_EN', 'STAMP_RING', 'STAMP_GATE', 'ASSET_LOGO'].every(k => {
  const m = {INV_CSS: /const INV_CSS = `([\s\S]*?)`;\nconst INV_TH/, INV_TH: /const INV_TH = (\[[^\n]*\]);/, INV_EN: /const INV_EN = (\[[^\n]*\]);/, STAMP_RING: /const STAMP_RING = ('(?:[^'\\]|\\.)*');/, STAMP_GATE: /const STAMP_GATE = '([A-Za-z0-9+\/=]+)';/, ASSET_LOGO: /const ASSET_LOGO = "([A-Za-z0-9+\/=]+)";/}[k];
  const v = crm.match(m)[1]; return k === 'INV_CSS' ? js.includes(JSON.stringify(v)) : js.includes(k === 'STAMP_RING' || k.startsWith('INV_T') || k === 'INV_EN' ? v : JSON.stringify(v));
}));
T('the invoice shows the number, the two hotel lines, the total in words and the bank box', inv.includes('N-TIV-TH2026/12/013') && inv.includes('PMS 6 Months for (Evo Resort) from Dec 2026 - May 2027') && inv.includes('PMS 6 Months for (Sab Residence) from Dec 2026 - May 2027') && inv.includes('Ten Thousand Baht Only') && inv.includes('10,000.00') && inv.includes('Krungthai Bank (KTB)') && inv.includes('678-954-4488') && inv.includes('Leah Genova Escopin'));
T('an invoice with no bank details has no bank box', !D.invoiceHTML({...d, bank: {}}).includes('Please make payment to'));
T('the receipt has its own number, the invoice it pays, Amount received, no bank box', rc.includes('<h1>RECEIPT</h1>') && rc.includes('N-RCT-TH2026/12/004') && rc.includes('For Invoice') && rc.includes('Amount received') && !rc.includes('Please make payment to') && !rc.includes('Leah Genova'));
T('the receipt has the big red RECEIVED stamp with the real receipt date inside the table', rc.includes('<div class="paid">RECEIVED<small>08 DEC 2026</small></div>') && /class="gd rg">[\s\S]*class="paid"/.test(rc) && /\.paid\{[^}]*color:#d11a2a/.test(js));
T('the stamp date follows the date of the receipt', D.receiptHTML({...d, paidDate: '2027-01-05'}).includes('<small>05 JAN 2027</small>'));
T('the company stamp prints on both pages and the signature only when it is a valid PNG', inv.includes('class="stamp"') && rc.includes('class="stamp"') && !inv.includes('class="sg"') && D.invoiceHTML({...d, sig: 'data:image/png;base64,' + 'A'.repeat(120)}).includes('class="sg"') && !D.invoiceHTML({...d, sig: 'javascript:alert(1)'}).includes('class="sg"'));
T('text from the database is escaped', !D.invoiceHTML({...d, billName: '<img src=x onerror=1>'}).includes('<img src=x'));
T('the page opens the print window by itself only when asked', D.invoiceHTML({...d, auto: true}).includes('window.print()},400') && !D.invoiceHTML(d).includes('window.print()},400'));
T('the Console loads the shared page file', pms.includes('<script src="/brand/maha/maha-billdoc.js"></script>'));
T('receipt numbers: own counter N-RCT / RCT by country and month, gapless, from the database only', /maha_next_receipt_no/.test(sql) && /'N-RCT-' else 'RCT-'/.test(sql) && /maha_billing_counters/.test(sql) && /unique index[^;]*receipt_no/.test(sql) && /revoke all on function public\.maha_next_receipt_no/.test(sql));
T('a receipt is made only when an invoice turns Paid, its number and date never change and nobody can type one', /tg_op = 'INSERT' or old\.status is distinct from 'paid'/.test(sql) && /new\.receipt_no := old\.receipt_no/.test(sql) && /nobody can type a receipt number/.test(sql) && /'Asia\/Bangkok'/.test(sql));
T('mail columns for the invoice and the receipt', /invoice_sent_at/.test(sql) && /receipt_sent_at/.test(sql));
T('Hotel Billing has one Billing email box that is saved on the hotel', /id="pbMail"/.test(pms) && /h\.set\.billingEmail=v/.test(pms) && /Billing email \(the owner of the account\)/.test(pms));
T('Non-VAT invoices have Invoice PDF, Email invoice, Receipt PDF and Email receipt buttons, and the table shows the receipt number', /data-bd="inv:/.test(pms) && /data-bd="rcp:/.test(pms) && /data-bm="rcp:/.test(pms) && /\['Receipt #',r=>r\.receipt_no/.test(pms));
T('the description reads PMS N Months for (hotel) from Mon YYYY - Mon YYYY', /'PMS '\+m\+' Month'\+\(m===1\?'':'s'\)\+' for \('\+\(S\.name\|\|h\.code\)\+'\) from '\+billMon\(sp\.f\)\+' - '\+billMon\(sp\.t\)/.test(pms));
T('the invoice mails when it is made (form and recurring charge) and the receipt mails when it is marked paid or a slip is confirmed', /billDocMail\(h,ctx,made\[0\],'invoice',true\)/.test(pms) && /billDocMail\(h,ctx,nr,'invoice',true\)/.test(pms) && /billDocMail\(h,ctx,pr,'receipt',true\)/.test(pms) && /billAutoReceipts\(hh,docs\.filter/.test(pms));
T('the bank details come from the Non-VAT Setting, nothing is typed into the page', /NV=DB\.nonvat\|\|\{\}/.test(pms) && /bank:\{bank:NV\.bank/.test(pms));
T('the renewal invoice is found by the period it covers (the database renumbers every invoice)', /period_from=eq\.'\+addD\(h\.set\.recurringInvoicedFor,1\)\+'&note=like\./.test(pms) && /note\.like\./.test(pms));
T('the mail function: provider only, token link page, a mail log, a mail limit, no attachment', /maha_is_platform_admin/.test(fn) && /maha_shared_docs/.test(fn) && /maha_pms_mail_log/.test(fn) && /HOURLY_LIMIT = 60/.test(fn) && !/attachment/i.test(fn.replace(/no attachment/gi, '')));
T('the mail function never logs addresses or keys', !/console\.(log|error|warn)/.test(fn));
if (fail) { console.log(fail + ' failed'); process.exit(1); } console.log('all passed');
