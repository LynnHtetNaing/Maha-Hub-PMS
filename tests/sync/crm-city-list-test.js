/* CRM Add new hotel: Address City is a list of the main cities of the chosen Country (type to find; a new city can be typed) */
const fs = require('fs'), path = require('path');
const crm = fs.readFileSync(path.join(__dirname, '../../crm/index.html'), 'utf8');
let fail = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
const list = crm.match(/const COUNTRY_LIST = \[([^\]]*)\]/)[1].match(/'([^']+)'/g).map(x => x.slice(1, -1));
const cl = crm.slice(crm.indexOf('const CITY_LIST = {'), crm.indexOf('const citiesOf'));
const missing = list.filter(c => !new RegExp("\\n  '" + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "': \\[").test(cl));
T('every country of the Country list has its cities' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), !missing.length);
T('Thailand starts with Bangkok, Phuket and Chiang Mai', /'Thailand': \['Bangkok', 'Phuket', 'Chiang Mai'/.test(cl));
T('the city box is a list you can type in, next to the Country list', /data-hf=\\?"city\\?" autocomplete=\\?"off\\?"[^>]*><div class=\\?"cbl cty\\?" hidden>/.test(crm) && /bindCombo\(root, !isNew\); bindCity\(root\)/.test(crm));
T('the list follows the chosen Country and adds the cities already in the CRM', /citiesOf\(co && co\.value\)/.test(crm) && /K\('hotel'\)\.filter\(h => !c \|\| canonCountry\(h\.country\) === c\)/.test(crm));
T('a city that is not in the list can still be typed', /No city in the list\. Type the city\./.test(crm) && !/Choose the city from the list/.test(crm));
if (fail) { console.log(fail + ' failed'); process.exit(1); } console.log('all passed');
