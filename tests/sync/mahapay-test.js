/* Maha Pay: a hotel can pay its own subscription invoice from inside the PMS Backend, via a real Stripe Checkout
   session under Maha Hub's own ("billing") account - never a hotel's own Stripe, never shown as "Stripe" to the
   hotel. Separate, unrelated to a hotel's own Stripe account for collecting its guests' card payments (unchanged).
     node tests/sync/mahapay-test.js ecosystem/index.html */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const rd = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const pms = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const migration = rd('supabase/migrations/20261117_044_stripe_keys.sql');
const keysFn = rd('supabase/functions/stripe-keys/index.ts');
const payFn = rd('supabase/functions/stripe-billing-pay/index.ts');
let fails = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };

T('maha_stripe_keys never lets the browser read it directly: no grant to authenticated, RLS on, two purposes kept apart (billing has no property_id, ever)',
  migration.includes('revoke all on public.maha_stripe_keys from public, anon, authenticated;') && !migration.includes('grant select on public.maha_stripe_keys') &&
  migration.includes("check (purpose <> 'billing' or property_id is null)") && migration.includes("purpose text not null default 'guest' check (purpose in ('billing', 'guest'))"));
T('one platform row per purpose, at most one row per hotel for the guest purpose', migration.includes('create unique index if not exists maha_stripe_keys_property_uidx on public.maha_stripe_keys(purpose, property_id) where property_id is not null;') && migration.includes('create unique index if not exists maha_stripe_keys_platform_uidx on public.maha_stripe_keys(purpose) where property_id is null;'));

T('stripe-keys never returns the secret except via get_secret to someone already allowed to write that row', keysFn.includes('if (action === "get_secret") out.secret = (r && r.secret_key) || "";') && !keysFn.includes('out.secret = (r && r.secret_key)') === false && keysFn.includes('const needWrite = action === "set" || action === "clear" || action === "get_secret";'));
T('a billing-purpose call can never carry a property_code - it is always the one platform account', keysFn.includes('if (purpose === "billing" && code) return json(req, { error: "bad_request" }, 400);'));
T('setting or clearing the platform (property_code-less) row always needs the platform admin, for either purpose', keysFn.includes('const { data: isAdmin } = await userClient.rpc("maha_is_platform_admin");'));

T('stripe-billing-pay creates a real Stripe Checkout session server-side, using only the platform billing secret - never a hotel\'s own key, never returned to the browser',
  payFn.includes('.eq("purpose", "billing").is("property_id", null)') && payFn.includes('https://api.stripe.com/v1/checkout/sessions') && payFn.includes('Authorization: "Bearer " + secret') && !payFn.includes('out.secret') && !payFn.includes('return json(req, { secret'));
T('the Checkout page itself is Maha Pay branded, not "Stripe", in the product name shown to the hotel', payFn.includes('"Maha Pay – " + (d.kind'));
T('confirm never trusts the query string alone - it re-fetches the session from Stripe and checks both paid and the right invoice before marking anything paid',
  payFn.includes('const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";') && payFn.includes('const same = ids.length === sIds.length') && payFn.includes('if (paid) {'));
T('only an open invoice or subscription can be paid, and an already-paid one is refused up front', payFn.includes('!["invoice", "subscription"].includes(d.kind)') && payFn.includes('return json(req, { error: "already_paid" }, 409);'));

T('the provider sets Maha Pay billing keys once, on its own whole-system page (no hotel to pick, purpose "billing", no property_code) - nothing to configure per hotel',
  pms.includes("body:JSON.stringify({action:'set',purpose:'billing',publishable,secret})") && pms.includes("VIEWS['prov.mahapay']=async el=>{") && pms.includes("pageHead('Hotel subscription payments')") && pms.includes('A hotel never sees the word "Stripe" for this, only <b>Maha Pay</b>.'));
T('Maha Pay billing is the Hotel subscription payments page of the Billing group in the provider menu, not nested under picking a hotel first', pms.includes("['Hotel subscription payments','prov.mahapay']") && !pms.includes("const PROV_WS_VIEWS=['prov.setup','prov.perms','prov.functions','prov.systems','prov.google','prov.distribution','prov.stripe','prov.billing','prov.approvals','prov.amend','prov.log','prov.userlogs','prov.terms','prov.mahapay']"));
T('the Backend prov.stripe page is admin-only key setup (publishable/secret, Save/Clear) - no Payment Link or card-charge forms there any more, since that moved into the hotel\'s own Advance Payment / Payment window',
  pms.includes("VIEWS['prov.stripe']=async el=>{") && !pms.includes('id="plGo"') && !pms.includes('id="ccGo"') && !pms.includes('id="ccCardMount"') && pms.includes('No Stripe keys shown there, just Maha Pay.'));

T('Maha Pay is a payment option right inside the existing Advance Payment / Payment window (payModal) - a hotel-staff tile, not an admin-only page; the backend page only links the keys, front office then uses it without seeing them',
  pms.includes('let mahaPayOn=false;') && pms.includes('data-pc="__mahapay"') && pms.includes("if(code==='__mahapay'){if(mpStatus&&!mpStatus.configured){"));

T('the Maha Pay panel charges via Stripe Elements (never raw card data to our server) or sends a Payment Link, re-using the same guest-pay helpers; it tells the front office plainly when this hotel is not yet linked',
  pms.includes('const initMahaPayPanel=async()=>{') && pms.includes('await hotelStripeStatus(H.code)') &&
  pms.includes("Maha Pay is not set up for this hotel yet. Ask the provider to link this hotel's Stripe keys first.") &&
  pms.includes('await guestPayCharge(H.code,st.publishable,amount,currency,refv,guestv,cardEl)') &&
  pms.includes('await guestPayLink(H.code,amount,currency,refv,guestv)'));


T('an open invoice in the hotel\'s own Billing > Subscription page gets a "Pay with Maha Pay" button that starts the real Checkout flow', pms.includes("r.status==='open'?`<button type=\"button\" class=\"btn sm gold\" data-mahapay=\"${esc(r.id)}\">Pay with Maha Pay</button>`:''") && pms.includes("$$('[data-mahapay]',el).forEach(b=>b.onclick=()=>mahaPayStart(b.dataset.mahapay,b))"));
T('returning from Checkout re-confirms the payment with the server (never trusts the URL) before showing it as paid, and always cleans the pay params out of the address bar', pms.includes('const paid=await mahaPayConfirm(hq.get(\'doc\'),hq.get(\'session_id\'));') && pms.includes("history.replaceState(null,'',location.pathname+location.search+'#/sbill.subscription')"));

T('Recurring charge is just an on/off switch next to the subscription date, not a separate function or an automatic charge', pms.includes('id="pbRecChg"') && pms.includes("h.set.recurringCharge=$('#pbRecChg',box).checked;") && pms.includes('Never charges a card by itself.'));
T('when on, it auto-creates the next open invoice starting HOTEL_WARN_DAYS before the subscription date - never sooner, never after it already ran once for that date - with the same amount/currency as the latest Subscription record, or the latest Invoice if there is no Subscription record (many hotels are only ever billed as a plain invoice); it never creates a zero-amount invoice',
  pms.includes('async function recurringAutoInvoice(h){') &&
  pms.includes("if(!h||!h.set||!h.set.recurringCharge||!h.set.subUntil||!MahaAuth.on())return;") &&
  pms.includes("if(h.set.recurringInvoicedFor===h.set.subUntil)return;") &&
  pms.includes("if(!(days>=0&&days<=HOTEL_WARN_DAYS))return;") &&
  pms.includes("kind=eq.subscription&order=period_to.desc,doc_date.desc&limit=1") &&
  pms.includes("kind=eq.invoice&order=doc_date.desc,created_at.desc&limit=1") &&
  pms.includes("if(!basis||!(+basis.amount>0)){provLog('Recurring charge: no subscription or invoice amount on record for '+h.code+' - nothing auto-created yet. Add one first.');return}") &&
  pms.includes("kind:'invoice',tax_mode:hotelTaxMode(h),period_from:pf,period_to:pt,no,doc_date:iso(new Date()),due_date:h.set.subUntil") &&
  pms.includes("h.set.recurringInvoicedFor=h.set.subUntil;"));
T('the auto-created invoice is what the hotel pays itself with Pay with Maha Pay, checked whenever admin opens that hotel\'s Billing page or the whole Hotels list - never a hidden automatic charge',
  pms.includes("provBillRecords($('#pbRec',el),h);recurringAutoInvoice(h)};") &&
  pms.includes('Object.values(DB.hotels).forEach(h2=>recurringAutoInvoice(h2));'));
T('the Maha Pay tile is checked against this hotel\'s Stripe status as soon as the Payment window opens (not only after it is clicked), and is shown locked, never a dead-end click, when the hotel is not linked',
  pms.includes('let mpStatus=null;hotelStripeStatus(H.code).then(st=>{mpStatus=st;') &&
  pms.includes("mpStatus&&!mpStatus.configured?'off':''") &&
  pms.includes('Ask the provider to link Stripe for this hotel first.') &&
  pms.includes("if(mpStatus&&!mpStatus.configured){toast(\"Maha Pay is not set up for this hotel yet. Ask the provider to link Stripe first.\");return}"));
T('leaving Maha Pay for another payment type has a real, labelled way back right inside the Maha Pay panel, not a bare icon', pms.includes('id="mpBack">&larr; Choose a different payment type</button>'));
T('a successful Maha Pay card charge posts the same way a normal card payment does - postPayment, frozen open bills, folio/report-visible - and auto-closes; the VCC charge code (991) is an auto / system code, never pickable from the ordinary tile list',
  pms.includes("code:'991',desc:'Maha Pay (card)',type:'p',ptab:'CREDIT CARD',pic:'cardp',auto:true") &&
  pms.includes("const postMahaPay=(amount,ref,desc)=>noShiftGate('payment',sh=>{") &&
  pms.includes("const P_=postPayment(H,B,'991',amount,{...lineCtx(sh),folio,ref,remark:'',desc,adv,deposit});") &&
  pms.includes('await guestPayCharge(H.code,st.publishable,amount,currency,refv,guestv,cardEl);') && pms.includes('postMahaPay(amount,refv,'));
T('a failed Maha Pay charge shows the failure under the box (no full-screen loader) and leaves the window open to retry - it never silently posts anything', pms.includes("$('#mpErr',m).textContent='Failed: '+e.message;"));
T('a Payment Link never posts anything by itself - it is kept as a pending record on the booking (with the Stripe session id) until someone checks it, so a guest who never pays leaves no silent gap',
  pms.includes('B.mahaPayLinks=B.mahaPayLinks||[];B.mahaPayLinks.push({id:') && pms.includes('posted:false});saveDB();') &&
  pms.includes('Nothing is posted until the guest pays.'));
T('Check status re-asks Stripe directly (never trusts the browser) before posting a pending link as a real payment, and only then', pms.includes('const paid=await guestPayLinkStatus(H.code,row.sessionId);') && pms.includes("if(!paid){b.disabled=false;b.innerHTML=lbl;toast('Not paid yet. Try again later.');return}") && pms.includes('row.posted=true;postMahaPay(row.amount,row.ref,'));
T('the MAHA PAY tile is one title under Credit Card, not repeated under every payment method (Cash, City Ledger, ...); Credit Card stays open as a tab even for a hotel with Maha Pay but no other card method enabled',
  pms.includes("(!payRef&&payTab==='CREDIT CARD')?`<button type=\"button\" class=\"nitile ptile mahapay") &&
  pms.includes("||(t==='CREDIT CARD'&&mpStatus&&mpStatus.configured));return a.length?a:PAY_TABS};"));
T('Recurring charge now has a billing period (Monthly / 3 months / 6 months / Annually), and the subscription date only rolls forward to the next period once the renewal invoice this hotel paid itself is actually marked paid - never just because it was created',
  pms.includes("const RECURRING_PERIODS={m1:['Monthly',1],m3:['Every 3 months',3],m6:['Every 6 months',6],m12:['Annually',12]};") &&
  pms.includes('id="pbRecPeriod"') &&
  pms.includes("let prev=await ctx0.call('maha_billing_docs?select=status&property_id=eq.'+ctx0.pid+'&kind=eq.invoice&period_from=eq.'+addD(h.set.recurringInvoicedFor,1)") &&
  pms.includes("prev=await ctx0.call('maha_billing_docs?select=status&property_id=eq.'+ctx0.pid+'&kind=eq.invoice&no=eq.'+encodeURIComponent(prevNo));") &&
  pms.includes("if(prev&&prev[0]&&prev[0].status==='paid'){") &&
  pms.includes("const months=(RECURRING_PERIODS[h.set.recurringPeriod]||RECURRING_PERIODS.m12)[1];"));

T('the PMS subscription notice pays inside the page: the server makes an embedded Checkout session with no payment-method list (so Stripe offers every method for the buyer country), returns only the client secret and the PUBLISHABLE key, never the secret key',
  payFn.includes('if (action === "embed") {') && payFn.includes('set("ui_mode", "embedded");') && payFn.includes('set("redirect_on_completion", "if_required");') && !/payment_method_types[0]", "card"[sS]*action === "embed"/.test(payFn.slice(payFn.indexOf('if (action === "embed")'), payFn.indexOf('if (action === "create")'))) && payFn.includes('{ sent: 1, client_secret: data.client_secret, publishable_key: pk, session_id: data.id }') && !payFn.includes('secret_key: secret'));
T('a delayed payment method that is only "complete" but not yet paid is never marked paid', !payFn.includes('session.status === "complete"'));
T('the notice shows the form right in the box (no tabs, no second page), finds the open invoice of the hotel, confirms with the server before renewing, and falls back to the billing page only when online payment is not possible',
  pms.includes('async function subEmbedStart(root,code){') && pms.includes("subFn({action:'intent',method:m,doc_ids:ids})") && pms.includes('subPaid(root,h,idStr,d.pi)') && pms.includes('subPaid(root,h,idStr,pi.id)') && pms.includes('ok=await mahaPayConfirm(docId,sid)') && pms.includes('if(ok){subApplyPaid(h,(root._docs||[]).filter(d=>!d._other));') && pms.includes('id="spExpGo">Pay on the billing page') && !pms.includes('class="sub-tabs"'));
T('the browser may load the Stripe script and frames, and nothing else changes in the security headers', (() => { const h = rd('_headers'); return h.includes('https://js.stripe.com;') && h.includes('frame-src https://crm.maha-hub.com https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com;') && h.includes("frame-ancestors 'none'"); })());
T('Pay by Maha Pay: the PMS shows its own method page (PromptPay QR or Card), the PromptPay QR is the real next_action QR of a PaymentIntent, the card goes through Stripe Elements boxes and confirmCardPayment',
  pms.includes('const choose=async()=>{') && pms.includes("subFn({action:'methods',doc_ids:ids})") && pms.includes('data-m="${esc(m)}"') && pms.includes('const qrPage=d=>{') && pms.includes('const cardPage=d=>{') && pms.includes("el.create('cardNumber'") && pms.includes("el.create('cardExpiry'") && pms.includes("el.create('cardCvc'") && pms.includes('S.confirmCardPayment(d.client_secret') &&
  payFn.includes('"payment_intents"') && payFn.includes('https://api.stripe.com/v1/') && payFn.includes('_display_qr_code') && payFn.includes('promptpay_thb_only') && payFn.includes('"payment_method_options[card][request_three_d_secure]", "any"'));
T('PromptPay only for Thai baht (the page greys it out otherwise) and the intent amount is always the server quote (net + VAT), never a number from the page',
  pms.includes("isThb?['promptpay']:[]") && payFn.includes('set("amount", totalMinor);') && payFn.includes('const totalMinor = netMinor + vatMinor;'));
T('confirm of a pi_ payment re-reads the PaymentIntent from Stripe, checks invoices, amount, currency and succeeded before marking paid; the webhook also settles payment_intent.succeeded made by this page only',
  payFn.includes('sessionId.startsWith("pi_")') && payFn.includes('Number(pi.amount) !== totalMinor') && payFn.includes('pi.status === "succeeded"') && rd('supabase/functions/stripe-billing-webhook/index.ts').includes('ev.type === "payment_intent.succeeded"') && rd('supabase/functions/stripe-billing-webhook/index.ts').includes('if (m && docIds.length'));
T('the page lists every method Stripe would accept for this invoice (asked from the server with a throwaway PaymentIntent, cancelled at once); other methods are confirmed on the server and answer with a QR code or a page to go to',
  payFn.includes('action === "methods"') && payFn.includes('automatic_payment_methods[enabled]') && payFn.includes('/cancel') && payFn.includes('redirect_to_url') && payFn.includes('_display_qr_code') && payFn.includes('const OFFER = [') && pms.includes('d.redirect'));
T('Apple Pay / Google Pay: the page offers a wallet tile only when the browser has a ready wallet (Stripe paymentRequest), pays through a card PaymentIntent from the server, and the headers allow the payment feature',
  pms.includes('const walletInit=async()=>{') && pms.includes('S.paymentRequest({country:') && pms.includes('wallet.pr.show()') && pms.includes("pr.on('paymentmethod'") && payFn.includes('total_minor: totalMinor') && rd('_headers').includes('payment=(self "https://js.stripe.com"'));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
