/* PMS Departures page: a Check out button in its own column, like the Check in button on Arrivals */
const fs = require('fs'), path = require('path');
const pms = fs.readFileSync(path.join(__dirname, '../../ecosystem/index.html'), 'utf8');
let fail = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
const dep = pms.slice(pms.indexOf("VIEWS['fo.departures']=(el,arg)=>{"), pms.indexOf("let DS={by:'room'"));
T('the Departures table has a Check out column after Status', /<th>Status<\/th><th class="c">Check out<\/th>/.test(dep));
T('an in-house guest due to leave gets a big Check out button (same style as the Check in button), a guest checked out today gets a Check back in button there, others show a dash', /b\.status==='inhouse'&&b\.dep<=bd0\?`<button type="button" class="sic cibig" data-co2="\$\{b\.id\}" title="Check out" aria-label="Check out">\$\{ic\('out',22\)\}<\/button>`:canCheckBack\(b\)\?`<button type="button" class="sic cibig" data-back="\$\{b\.id\}" title="Check back in" aria-label="Check back in">\$\{ic\('left',22\)\}<\/button>`:'<span class="sub">—<\/span>'/.test(dep));
T('the empty-list row spans the new column', /<td colspan="13" class="empty">No departures in this period\.<\/td>/.test(dep));
T('the button uses the same check-out rules as the row button (zero balance rule, early check-out question) and the page rebinds them', /\$\$\('\[data-co2\]',el\)\.forEach\(b=>b\.onclick=async e=>\{e\.stopPropagation\(\);const B=bookingById\(b\.dataset\.co2\);if\(ruleOn\(H,'requireZeroBalanceCheckout'\)/.test(pms) && /bindSide\(el,'',\(\)=>render\(\)\)/.test(dep));
T('the column is as compact as on Arrivals', /table\.grid\.depfit \.sic\.cibig\{width:26px;height:26px/.test(pms));
if (fail) { console.log(fail + ' failed'); process.exit(1); } console.log('all passed');
