/* Billing / Folio: a checked-out guest stays on the Billing / Folio page (same title) until Close Day or until another booking checks into the room */
const fs = require('fs'), path = require('path');
const pms = fs.readFileSync(path.join(__dirname, '../../ecosystem/index.html'), 'utf8');
let fail = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
T('rule: out, not closed by Close Day, room not taken by another in-house booking', pms.includes("const bfStays=b=>!!(b&&b.status==='out'&&!b.masterDummy&&b.room&&!closedBooking(b)&&!allBookings().some(x=>x.status==='inhouse'&&x.room===b.room&&x.id!==b.id));"));
T('the Billing / Folio list includes those folios', pms.includes("||bfStays(b));return keep?[keep]"));
T('the title stays Billing / Folio while it stays; Folio Inquiry only after', pms.includes("const title=(extra&&extra.status==='out'&&!bfStays(extra))?'Folio Inquiry':'Billing / Folio';"));
T('the Folio menu item drops a checked-out folio only when it no longer stays', pms.includes("if(cur&&cur.status!=='inhouse'&&!bfStays(cur))BF.sel=null}billingSplit(el,id)};"));
T('Check out button is replaced by Check back in at the same place on a checked-out folio', pms.includes("${FB.fBack||''}${simple?'':FB.fOut||''}"));
T('no Back button on Billing / Folio (it stays on the Folio Inquiry view)', pms.includes("id=\"bfSearch\"></div>','act',title==='Billing / Folio')"));
if (fail) { console.log(fail + ' failed'); process.exit(1); } console.log('all passed');
