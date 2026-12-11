/* Hotel Setup wizard: 10 steps (each stacks the old sections), closed charge codes, rate code editor.
     node tests/sync/setup-steps-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const steps = (src.match(/const SET_STEPS=\[(.*?)\];\nconst stepOf/s) || [])[1] || '';
T('10 wizard steps', (steps.match(/\{k:'/g) || []).length === 10);
T('steps 1+2+3 are one, Floors+Floor plan, Room types+Rooms+Room totals, Registration card+Tax invoice reference+Terms',
  steps.includes("parts:['profile','tax','bd']") && steps.includes("parts:['floors','plan']") && steps.includes("parts:['types','rooms','allot']") && steps.includes("parts:['docs','tiref','terms']"));
T('every old section is still in a step, so no field is lost', ['profile','tax','bd','floors','types','rooms','plan','rates','charges','pay','companies','allot','docs','tiref','terms','mailpol','activate'].every(k => steps.includes("'" + k + "'")));
T('the standalone hset.* pages still come from SET_SECTIONS (17 entries)', /SET_SECTIONS\.forEach\(\(\[k,num,title\]\)=>\{VIEWS\['hset\.'\+k\]/.test(src) && (src.match(/const SET_SECTIONS=\[(.*?)\];/s)[1].match(/\['/g) || []).length === 17);
T('room totals no longer block Next, they show as a banner', !src.includes("Check the totals in section 5 or the rooms in section 6, then continue.") && src.includes("if(st.k==='types'&&!roomTotalsOk(H))box.insertAdjacentHTML('beforeend',roomTotalsBanner())"));
T('closed charge codes: default {}, helper, Room Charge (auto) cannot be closed', src.includes('h.set.codeOff={}') && src.includes('function codeClosed(c,h)') && src.includes('if(tc.auto)return false;'));
T('staff posting list hides closed codes', src.includes("const codes=()=>TCODES.filter(c=>c.type==='c'&&!c.auto&&!c.hidden&&!codeClosed(c)&&"));
T('charge codes page: Open/Closed switch per code, Open all, Close all, logged', src.includes('data-cdo=') && src.includes('id="cdAllOn"') && src.includes('id="cdAllOff"') && src.includes("Closed':'Opened'"));
T('rate codes: list on the left, blocks Code / Price / Meals / Special use and dates, same validation and save', src.includes('id="rcL"') && ['<h4>Code</h4>', '<h4>Price</h4>', '<h4>Meals</h4>', '<h4>Special use and dates</h4>'].every(x => src.includes(x)) && src.includes('A zero rate must be Complimentary or House use.') && src.includes('Rate codes saved for'));
T('the new look has a Light/Dark safe sticky footer and progress bar', src.includes('.suprog{') && src.includes('.sunext{display:flex;') && src.includes('position:sticky;bottom:0'));
T('the provider inside a not-yet-active hotel is not signed out by need(); staff still are', src.includes("if(H&&H.active===false&&!user().isProv){toast('This hotel is not active. Please contact Maha Hub support.');signOut(true);return false}"));
const menu=(src.match(/const PROV_WS_MENU=\[(.*?)\n function provWsOn|const PROV_WS_MENU=\[(.*?)\];\nfunction provWsOn/s)||[])[0]||'';
T('hotel menu by service: PMS, Channel Manager, Booking Engine, Maha Pay (+ Billing & records, Hotels)', ["t:'PMS'","t:'Channel Manager'","t:'Booking Engine'","t:'Maha Pay'","t:'Billing & records'","t:'Hotels'"].every(x=>menu.includes(x)));
T('no menu item was lost: every old workspace view is still in the menu', ['prov.perms','prov.shifts','prov.functions','prov.distribution','prov.stripe','prov.billing','prov.amend','prov.log','prov.userlogs','prov.enter','prov.home','prov.be.profile','prov.be.inventory','prov.be.rates','prov.be.amenities','prov.be.policies','prov.be.photos','prov.be.bookings','prov.be.channels','prov.be.promotions','prov.be.allotment','prov.be.guestCountry','prov.be.reports','prov.be.emailAlerts','prov.be.theme','prov.be.bookButton'].every(v=>menu.includes("'"+v+"'")));
T('every setup step is its own menu item and its own page', ['profile','floors','types','rates','charges','pay','companies','docs','mailpol','activate'].every(k=>menu.includes("'prov.su."+k+"'")&&src.includes("'prov.su."+k+"'")) && src.includes("VIEWS['prov.su.'+st.k]=") && menu.includes("['Setup progress','prov.setup']"));
T('Open hotel for an unfinished property goes to the first step not done; create property goes to step 1', src.includes('go(suNextView(h));return}') && src.includes("closeModal(m);SET_SEC='profile';go('prov.su.profile');"));
T('steps show a done / to do mark in the menu', src.includes('function suMarkMenu()') && src.includes('.sudot.ok'));
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
