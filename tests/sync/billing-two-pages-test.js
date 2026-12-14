/* The hotel Billing has two pages only: Subscription (the invoices, with the exact time of payment) and Quotation (items, terms and conditions).
     node tests/sync/billing-two-pages-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const mig = fs.readFileSync('supabase/migrations/20261216100000_billing_paid_at_and_quote_details.sql', 'utf8');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('the menu has only Subscription and Quotation', src.includes("['Subscription','sbill.subscription','setup'],['Quotation','sbill.quotation','setup']") && !src.includes("['Payments Made','sbill.payments'") && !src.includes("['Statements','sbill.statements'"));
T('the older addresses (and the Stripe return address) still open the right page', src.includes("['home','subscriptions','invoices','payments','statements'].forEach(k=>{VIEWS['sbill.'+k]=VIEWS['sbill.subscription']})") && src.includes("VIEWS['sbill.quotes']=VIEWS['sbill.quotation']"));
T('payments and statements no longer depend on hand-made Payment records: the page is built from the invoices only', src.includes('function billSubHtml(rows){') && src.includes("d.kind==='invoice'&&d.status!=='void'") && !/billView\([^)]*\)[\s\S]{0,400}'payments'/.test(src.slice(src.indexOf('function billView(tab,title)'), src.indexOf('function billView(tab,title)') + 600)));
T('a paid invoice shows the exact time of payment; the database sets it when the record turns Paid, and clears it otherwise', src.includes("'Paid '+esc(billPaidAt(r))") && /add column if not exists paid_at timestamptz/.test(mig) && /new\.status = 'paid'/.test(mig) && /new\.paid_at := now\(\)/.test(mig) && /create trigger maha_billing_docs_paid_at before insert or update/.test(mig));
T('an open invoice still has Pay with Maha Pay; the pay return and the 6-second refresh live on the Subscription page', src.includes('data-mahapay="${esc(r.id)}">Pay with Maha Pay</button>') && src.includes("if(tab==='subscription'&&rows.some(") && src.includes("if(tab==='subscription'){"));
T('the quotation shows items, total, note and all the terms and conditions (the default terms when the provider wrote none), and can be printed or saved as PDF', src.includes('function quoteDocHtml(q){') && src.includes('QUOTE_TERMS_DEFAULT') && (src.match(/\{t:'[^']+',x:/g) || []).length >= 8 && src.includes('d.terms&&d.terms.length?d.terms:QUOTE_TERMS_DEFAULT') && src.includes('function billQuotePrint(q)') && src.includes('Print / Save PDF'));
T('the provider fills a quotation with items and terms as text, or uses the default terms; the total is added up from the items', src.includes('id="pfQa"') && src.includes('id="pfTm"') && src.includes('id="pfTd"') && src.includes('body.details={items:its,terms:tm}') && src.includes("body.amount=Math.round(its.reduce((a,i)=>a+i.amt,0)*100)/100") && /add column if not exists details jsonb/.test(mig));
T('terms text: one paragraph per term, "Title — text"', src.includes('const quoteTermsFromText=') && src.includes("indexOf(' — ')"));
T('everything the provider types is escaped on the page', !/\$\{(q\.note|i\.name|i\.sub|t\.x|t\.t)\}/.test(src));
process.exit(fails ? 1 : 0);
