/* VAT / Non-VAT hotels, several invoices in one payment, transfer slips.
   node tests/sync/vatnonvat-test.js ecosystem/index.html */
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(process.argv[2],'utf8').replace(/\r\n/g,'\n');
const root=path.join(__dirname,'..','..');
const rd=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
let fails=0;const T=(n,ok)=>{console.log((ok?'PASS ':'FAIL ')+n);if(!ok)fails++};

/* the period of the listed invoices: months when every invoice is whole months, otherwise the exact calendar days */
const a=src.indexOf('const subMonthsOf='),b=src.indexOf('function pmsSubHtml');
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,P=s=>new Date(s+'T00:00:00'),addD=(s,n)=>{const d=P(s);d.setDate(d.getDate()+n);return iso(d)},diff=(x,y)=>Math.round((P(y)-P(x))/864e5);
const RECURRING_PERIODS={m1:['Monthly',1],m12:['Annually',12]};
const fn=new Function('iso','P','addD','diff','RECURRING_PERIODS',src.slice(a,b)+';return {subCover,subDocSpan,subWholeMonths}');
const {subCover,subWholeMonths}=fn(iso,P,addD,diff,RECURRING_PERIODS);
const h={set:{recurringPeriod:'m1'}};
const d=(f,t)=>({period_from:f,period_to:t,doc_date:f});
T('1 Dec - 31 Dec is one whole month',subWholeMonths('2026-12-01','2026-12-31')===1);
T('15 Jan - 14 Feb is one whole month',subWholeMonths('2027-01-15','2027-02-14')===1);
T('1 Feb - 28 Feb is one whole month',subWholeMonths('2027-02-01','2027-02-28')===1);
T('1 Feb - 15 Feb is not whole months',subWholeMonths('2027-02-01','2027-02-15')===0);
let c=subCover([d('2026-12-01','2026-12-31'),d('2027-01-01','2027-01-31'),d('2027-02-01','2027-02-28')],h);
T('three whole months show "3 months"',c.text==='3 months'&&c.from==='2026-12-01'&&c.to==='2027-02-28');
c=subCover([d('2026-12-01','2026-12-31'),d('2027-01-01','2027-01-31'),d('2027-02-01','2027-02-15')],h);
T('1 month + 1 month + 15 days show the real calendar days (77)',c.text==='77 days');
c=subCover([d('2027-02-01','2027-02-28'),d('2027-03-01','2027-03-31'),d('2027-04-01','2027-04-15')],h);
T('Feb + Mar + 15 days show 74 days on the real calendar',c.text==='74 days');
c=subCover([{doc_date:'2026-12-01',period_from:null,period_to:null}],h);
T('an invoice without dates counts the hotel billing period from its date (1 month)',c.text==='1 month'&&c.to==='2026-12-31');

/* the payment window */
T('unpaid invoices are listed oldest first',/\.sort\(\(a,b\)=>a\.s<b\.s\?-1/.test(src));
T('only invoices of the hotel tax mode are listed',/d\.status==='open'&&\(d\.tax_mode\|\|'vat'\)===mode/.test(src));
T('the VAT total comes from the server quote',src.includes("subFn({action:'quote',doc_ids:ids})"));
T('Stripe slides in on the right pane (no pop-up)',src.includes("Pay now &middot; Renew by Maha Pay")&&src.includes('Back to invoices')&&src.includes("subFn({action:'embed',doc_ids:ids})"));
T('Non-VAT note names the real property ID and name',/Please add the property ID <b>\$\{esc\(h\.code\|\|''\)\}<\/b> or the name <b>\$\{esc\(\(h\.set&&h\.set\.name\)\|\|''\)\}<\/b> at the Remark of the transfer/.test(src));
T('the transfer slip goes to the billing-slips bucket and the slips table',src.includes("/storage/v1/object/billing-slips/")&&src.includes("/rest/v1/maha_billing_slips"));
T('a new invoice carries the hotel tax mode',src.includes("tax_mode:hotelTaxMode(h)"));
T('the VAT / Non-VAT switch is in the Billing window and on the Hotel Billing page',src.includes('hotelTaxSwitchBind(m,h,draw)')&&src.includes('hotelTaxSwitchBind(box,h,()=>render())'));
T('Non-VAT Setting page and menu item exist',src.includes("VIEWS['prov.nonvat']")&&src.includes("['Non-VAT Setting','prov.nonvat']"));
T('only the Mahaadmin account can edit the bank details on the page',src.includes("toLowerCase()==='mahaadmin'")&&src.includes('const can=isMahaAdminUser()'));
T('the bank details are a shared platform setting (nonvat)',src.includes("nonvat:{get:()=>DB.nonvat"));
T('marking a slip paid moves the subscription date',src.includes('subApplyPaid(h,docs.filter('));

T('the automatic Recurring-charge invoice carries the hotel tax mode and the next period dates',src.includes('tax_mode:hotelTaxMode(h),period_from:pf,period_to:pt'));

/* the server */
const fnSrc=rd('supabase/functions/stripe-billing-pay/index.ts');
T('the payment function takes several invoices and quotes VAT',fnSrc.includes('doc_ids')&&fnSrc.includes('action === "quote"')&&fnSrc.includes('const vatRate'));
T('VAT is added as its own line on top of the net amounts',fnSrc.includes('"VAT " + rate + "%"'));
T('Non-VAT invoices are refused by the card payment',fnSrc.includes('non_vat_invoice'));
T('confirm checks the session is for exactly these invoices',fnSrc.includes('const same = ids.length === sIds.length'));
const wh=rd('supabase/functions/stripe-billing-webhook/index.ts');
T('the webhook settles every invoice of one payment',wh.includes('metadata.doc_ids')&&wh.includes('for (const id of docIds)'));
const mg=rd('supabase/migrations/20261212100000_billing_vat_nonvat.sql');
T('migration: Non-VAT own number series N-TIV, mode never changes',mg.includes("'N-TIV-'")&&mg.includes('new.tax_mode is distinct from old.tax_mode'));
T('migration: slips table, private bucket and hotel-only paths',mg.includes('maha_billing_slips')&&mg.includes("'billing-slips'")&&mg.includes('maha_billing_file_readable'));
T('migration: only the Mahaadmin account saves the bank details',mg.includes("p_key = 'nonvat' and lower(coalesce(who, '')) <> 'mahaadmin'"));
process.exit(fails?1:0);
