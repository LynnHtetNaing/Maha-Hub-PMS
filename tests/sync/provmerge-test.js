/* Provider Console restructuring, phase 1: where the same function already exists on both the hotel-staff side and the
   provider side, they now share one screen - the provider's fuller control appended to it, hotel staff's own view
   completely unchanged. Also: the provider's Hotels home is a list, not a grid of boxes.
     node tests/sync/provmerge-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };

T('Hotels home (prov.home) is a searchable list, not a grid of cards', src.includes("VIEWS['prov.home']=el=>{const hs=Object.values(DB.hotels);") && src.includes('<table class="grid"><tr><th>No.</th><th>Code</th><th>Hotel</th><th>Chain</th><th>Status</th><th>Subscription until</th><th>Currency</th><th>Business date</th><th>Locked through</th>') && !src.includes("class=\"pgrid") && !src.includes('class="pcard"'));
T('Hotels home (now the one and only Hotels page - Hotels list was merged into it) keeps a search box, a row number, and an Open hotel button beside Action - no Setup fraction, no Open shifts column, no Close Day shortcut',
  src.includes('id="phQ"') && src.includes("<button class=\"btn sm gold\" data-open=\"${h.code}\">Open hotel</button> <button type=\"button\" class=\"btn sm ghost\" data-pvact=\"${h.code}\"") &&
  !src.includes('data-cd=') && !src.includes('<th>Setup</th>') && !src.includes('<th class="n">Open shifts</th>') &&
  src.includes(" {t:'Hotels List',flat:'prov.home'},") && !src.includes("VIEWS['prov.hotels']"));
T('Open hotel on an unfinished property goes straight to the first setup step not done; a fully set-up property instead shows the exact same Select System (Frontend/Backend) layer a hotel user sees at sign-in, landing straight into that area',
  src.includes('const ck=propertyChecks(h);') && src.includes("if(ck.length&&!ck.every(c=>c.ok)){go(suNextView(h));return}") &&
  src.includes("const a=await selectSystemPage(h,false);SEL_ON=false;") &&
  src.includes("setArea(a);provLog(`Entered hotel ${h.code} (${a==='back'?'Backend':'front office'})`);saveDB();") &&
  src.includes("await withLoading(a==='back'?'Opening Backend':'Opening Frontend',1800,async()=>{applySysPath('hub');renderShell();go(a==='back'?firstBackendView():firstHotelView())});"));
T('a provider inside a hotel gets the exact same Frontend/Backend split a manager gets, but admin\'s own Backend is built fresh from the Provider Console\'s own sections (Hotel Setup, one subtitle per section), not the hotel-staff\'s merged Backend menu; hasBackend only switches on for a provider while inside a hotel',
  src.includes("function hasBackend(){try{return !!(DB&&DB.session&&H&&can('setup')&&(!DB.session.provider||DB.session.inHotel))}catch(e){return false}}") &&
  src.includes("if(!se.inHotel)return base;") && src.includes("return curArea()==='back'?ADMIN_BACKEND_MENU():base.filter(m=>m.t!=='Setup')}") &&
  src.includes("function ADMIN_BACKEND_MENU(){") && src.includes("return [{t:'Property Set Up',items:steps},") && src.includes("steps.splice(steps.length-1,0,['Shifts & Close day','prov.shifts'],['Functions & plan','prov.functions']);") && src.includes("{t:'Channel Manager',items:[['Google Hotels','prov.distribution']]}") && src.includes("{t:'Maha Pay',items:[['Stripe payments','prov.stripe']]}") && src.includes("{t:'People & access',items:[['Staff & Permissions','prov.perms'],['User Logs','prov.userlogs']]}") &&
  src.includes("function enterHotelBackend(code){if(!provOnly())return;openHotel(code);DB.session.inHotel=true;DB.session.at=Date.now();setArea('back');provLog(`Entered hotel ${code} (Backend)`);saveDB();applySysPath('hub');renderShell();go(firstBackendView());"));
T('the raw menu computation and the sidebar nav both stopped hard-coding the provider\'s extra items onto every area - areaMenu alone decides when they show',
  src.includes("const raw=DB.session.provider?(DB.session.inHotel?MENU:(provWsOn()?provWsMenu():PROV_MENU)):MENU;") &&
  src.includes("const src=areaMenu(DB.session.provider?(DB.session.inHotel?MENU:(provWsOn()?provWsMenu():PROV_MENU)):MENU);"));

T('Rate Codes: the hotel\'s own read-only table is unchanged; the provider additionally gets the real rate-code editor (SEC.rates) on the same page',
  src.includes("VIEWS['profile.rates']=el=>{\n  const prov=!!(user().provider||user().isProv);") && src.includes("${prov?'<div class=\"panel pad mt\" id=\"rcProv\"></div>':''}") && src.includes("if(prov){SEC_BARE=false;SEC.rates($('#rcProv',el))}"));

T('Transaction Codes: the hotel\'s own view-only table is unchanged; the provider additionally gets the real Charge codes and Payment methods editors (SEC.charges, SEC.pay) on the same page',
  src.includes("VIEWS['set.codes']=el=>{\n  const prov=!!(user().provider||user().isProv);") && src.includes('id="tcProvC"></div><div class="panel pad mt" id="tcProvP"></div>') && src.includes("if(prov){SEC_BARE=false;SEC.charges($('#tcProvC',el));SEC.pay($('#tcProvP',el))}"));

T('Rooms & Room Types: the hotel\'s own read-only tables (and its own dummy-room add/remove, unchanged) stay as they are; the provider additionally gets the real Room types and Rooms editors (SEC.types, SEC.rooms) on the same page',
  src.includes("VIEWS['set.rooms']=el=>{const prov=!!(user().provider||user().isProv);") && src.includes('bindDummyAdd(el,false);') && src.includes("if(prov){SEC_BARE=false;SEC.types($('#rmProvT',el));SEC.rooms($('#rmProvR',el))}"));

T('Company / Agency: the hotel-staff view (logo/email inline edit, Commission popup) is unchanged; the provider additionally gets the wizard\'s fuller company editor (SEC.companies) on the same page',
  src.includes("${prov?'<div class=\"panel pad mt\" id=\"coProvFull\"></div>':''}") && src.includes("if(prov){SEC_BARE=false;SEC.companies($('#coProvFull',el))}"));

T('Functions: hotel staff (without provider access) see the exact same read-only summary and Signature-only Save as before; the provider sees the fuller Package/Style/PMS-titles/feature-switch editor (planEditorHtml(true) + bindPlanEditor), reached from inside the hotel instead of being told to leave it',
  src.includes("VIEWS['set.features']=el=>{if(!can('setup')&&!user().isProv){el.innerHTML='<div class=\"empty\">Hotel setup opens this page.</div>';return}") &&
  src.includes("if(prov){   /* the provider's fuller control") &&
  src.includes("el.innerHTML=pageHead('Functions')+`<div class=\"panel pad\" id=\"fnBox\">${planEditorHtml(true)}") &&
  src.includes("bindPlanEditor($('#fnBox',el));return}") &&
  src.includes("el.innerHTML=pageHead('Functions')+`<div class=\"panel pad\">${planEditorHtml(false)}") &&
  src.includes("$('#ftSave',el).onclick=()=>{if(!need('setup'))return;H.set.signature=$('#ftSig',el).value.trim();log('Booking confirmation signature saved');saveDB();toast('Saved')};"));

T('prov.functions (Functions & plan) runs inside a hotel and while setting one up: no more "leave the hotel first"',
  !src.includes("pageHead('Functions & plan')+`<div class=\"panel pad\"><p>Leave the hotel first.") && src.includes("el.innerHTML=pageHead('Functions & plan',provHotelPicker())"));

T('Direct Booking Engine has no hotel-staff equivalent, so it is a genuinely new, provider-only addition: reachable now from inside the hotel (the trimmed Provider menu group - Hotel Setup and EDC Card Link moved out/removed), no longer forced to "leave the hotel first"; Amendment Records and Amendment Log split out into their own Records group, not bundled in with it',
  src.includes("const PROV_HOTEL_GROUP={t:'Provider',items:[['Back to provider console','prov.exit'],['Stripe payments (this hotel)','prov.stripe']]};") &&
  src.includes("const PROV_HOTEL_RECORDS_GROUP={t:'Records',items:[['Amendment Records','prov.amend'],['Amendment Log','prov.log']]};") &&
  !src.includes("if(DB.session.inHotel){el.innerHTML=pageHead('Direct Booking Engine')"));
T('This hotel\'s own Stripe keys (guest/OTA card payments) are reachable from the Provider menu while inside the hotel too, since they are set up one hotel at a time', src.includes("['Stripe payments (this hotel)','prov.stripe']"));
T('prov.systems stays provider-console-only; prov.distribution lists every hotel from the console and just the open hotel inside a hotel (Channel Manager in the admin Backend)',
  src.includes("if(!(DB.session&&DB.session.provider)||DB.session.inHotel){el.innerHTML=pageHead('Systems & Access')+'<div class=\"empty\">Open this from the provider console (leave the hotel first).</div>';return}") &&
  src.includes("rows=provHotels().filter(h=>!(DB.session.inHotel||(DB.session.wsIn&&H))||h===H)") && !src.includes("pageHead('Distribution')+'<div class=\"empty\">Open this from the provider console (leave the hotel first)"));

T('each Hotel Setup subtitle page has its own icon in the title (not the same folder icon for every one)',
  ['hotel profile','currency, tax & service','business date & times','floors','room types','rooms','floor plan','charge codes','payment methods','companies & agents','room totals','registration card & invoice','tax invoice reference','booking confirmation mail','review & activate']
    .every(k => src.includes(`'${k}':`)));

T('a Hotel Setup subtitle page (hset.*) shows its section once, under the page\'s own title - no second numbered heading or blurb, and no box nested inside another box',
  src.includes('let SEC_BARE=false,SEC_PART=false;') &&
  src.includes("const secHead=(t,d)=>SEC_BARE?'':SEC_PART?") && src.includes("</h2>${d?`<p class=\"sub\">${d}</p>`:''}`;") &&
  src.includes("el.innerHTML=pageHead(title)+'<div id=\"hsBox\"></div>';\n  SEC_BARE=true;SEC[k]($('#hsBox',el))}});") &&
  src.includes("SEC_BARE=st.parts.length===1;SEC_PART=st.parts.length>1;try{SEC[k](d)}finally{SEC_PART=false;SEC_BARE=false}"));

T('Terms & Conditions as a Hotel Setup subtitle page drops the embedded page\'s own duplicate title and hotel picker, keeping just the editor',
  src.includes("terms(box){VIEWS['prov.terms'](box);if(SEC_BARE){const ph=box.querySelector('.phead');if(ph)ph.remove()}else box.insertAdjacentHTML('afterbegin',secHead('15. Terms & Conditions'))},"));

T('Direct Booking Engine is real subtitles (same pattern as Hotel Setup\'s own hset.* pages), not one page with a "wrap" class pretending to be sections - each one bare, its title already coming from the outer page, reachable from inside the hotel\'s own Booking Engine sidebar group; Property Information and Booking Theme merged into Hotel Setup\'s own Hotel profile, and no hotel picker shows on any of these pages any more (the provider is already inside this one hotel)',
  src.includes("const BE_SECTIONS=[['amenities','1','Amenities'],['policies','2','Policies & Notices'],['photos','3','Photos'],['pending','4','Booking Engine Bookings'],['channels','5','Channel Rates'],['promotions','6','Promotions & Discount Codes'],['allotment','7','Central Allotment'],['guestCountry','8','Guest Country Set Up'],['reports','9','Reports'],['emailAlerts','10','Email Alerts'],['theme','11','Booking Theme'],['bookButton','12','Booking Button Code']];") &&
  src.includes("BE_SECTIONS.forEach(([k,num,title])=>{VIEWS['prov.be.'+k]=el=>{") &&
  src.includes("el.innerHTML=pageHead(title)+`<div id=\"gBody\"></div>`;\n  SEC_BARE=true;BE[k]($('#gBody',el))") &&
  src.includes("const PROV_HOTEL_BE_GROUP={t:'Booking Engine',items:[['Amenities','prov.be.amenities'],['Policies & Notices','prov.be.policies'],['Photos','prov.be.photos'],['Booking Engine Bookings','prov.be.pending'],['Channel Rates','prov.be.channels'],['Promotions & Discount Codes','prov.be.promotions'],['Central Allotment','prov.be.allotment'],['Guest Country Set Up','prov.be.guestCountry'],['Reports','prov.be.reports'],['Email Alerts','prov.be.emailAlerts'],['Booking Theme','prov.be.theme'],['Booking Button Code','prov.be.bookButton']]};") &&
  src.includes("VIEWS['prov.google']=()=>go('prov.su.profile');") &&
  src.includes("function provHotelPicker(){if(provWsOn()||(DB.session&&DB.session.inHotel))return '';"));

T('saving one Booking Engine subtitle never blanks another\'s fields - every BE.* section (and the merged Hotel profile Direct Booking Engine card) reads and writes the same H.set.google record, just its own slice of it (Object.assign, not a wholesale replace)',
  src.includes('Object.assign(g,{enabled:en,lat,lng,countryCode:cc,category:') &&
  src.includes('g.amenities=$$(\'[data-am]\',box).filter(x=>x.checked).map(x=>x.dataset.am);') &&
  src.includes("g.cancelPolicyLines=cancelLines;g.cancelPolicy=cancelLines.join('\\n');g.importantNoticeLines=noticeLines;g.importantNotice=noticeLines.join('\\n');"));

T('provOnly() accepts a provider operating inside a hotel too (user().isProv), not just user().provider - otherwise every provider-only Save silently does nothing the moment that provider has actually entered the hotel it is editing (caught testing the new Booking Engine subtitles, but it is the one gate used by all 42 provider-only actions in the app)',
  src.includes('function provOnly(){const u=user();if(!u.provider&&!u.isProv){') );

T('a handful of pale light-mode-only badges/boxes on the Hotel Setup pages (payment methods, hotel logo, terms preview, Ready/Match/Active pills, card-details box) get a real dark-mode colour instead of staying a stray light patch',
  ['.cbh{color:var(--m-ink)}', '.payitem.on{border-color:#2f6b47', '.autoadd{background:#17304f;color:#9cc7f0}', '.rg{background:#ffffff14', '.logoprev{background:var(--m-card)', '.tclang .tcprev{color:var(--m-mut)}', '.pill.g{background:#16a34a33;color:#4ade80}', '.pst.on{background:#16a34a2e;color:#4ade80}', '.pst.off{background:#e11d4833;color:#fb7185}']
    .every(frag => src.includes('html[data-skin="modern"][data-mode=dark] ' + frag)));

T('Modern is the only design left - no Classic choice anywhere: skinIsModern is unconditional, applySkin only ever sets data-skin="modern", and the per-hotel Style picker (Classic/Modern) is gone from Functions',
  src.includes('function skinIsModern(){return true}') &&
  src.includes(`function applySkin(){try{const root=document.documentElement;root.setAttribute('data-skin','modern');root.setAttribute('data-pal',userTheme());const mode=userMode();root.setAttribute('data-mode',mode);const cs=document.getElementById('csMeta');if(cs)cs.setAttribute('content',mode)}catch(e){}}`) &&
  !src.includes('HOTEL_SKINS') && !src.includes('data-skin-pick') && !src.includes("root.setAttribute('data-skin','classic')"));

T('the Provider Console now renders with the Modern sidebar shell even with no hotel open at all (a brand-new provider, or any whole-system page) - the sidebar shows "Provider console" / "Maha Hub" instead of crashing on a missing H',
  src.includes("<div class=\"msb-prop\"><small>${H?'Current property':'Provider console'}</small><b>${H?esc(H.set.name):'Maha Hub'}</b>${H?'<button type=\"button\" class=\"msb-chain\" id=\"msbChain\" hidden>Your Chain Hotels</button>':''}</div>"));

T('every Hotel Setup subtitle and the rest of the Provider group get a real sidebar icon (MV_ICON) instead of the same generic folder, and the group headers (Hotel Setup, Hotels, Whole system, Team & records, Account, Hotel, Connections, Records) do too (MG_ICON)',
  ['hset.profile','hset.tax','hset.bd','hset.floors','hset.types','hset.rooms','hset.plan','hset.rates','hset.charges','hset.pay','hset.companies','hset.allot','hset.docs','hset.tiref','hset.terms','hset.mailpol','hset.activate','prov.google','prov.stripe','prov.amend']
    .every(k => new RegExp("'"+k.replace('.','\\.')+"':'\\w+'").test(src)) &&
  ["'Hotels':'building'","'Whole system':'layers'","'Team & records':'users'","'Account':'user'","'Hotel':'building'","'Connections':'swap'","'Records':'clip'","'Hotel Setup':'building'"].every(f => src.includes(f)));

T('Company / Agency logos are a column right in the one All companies & agents list (no separate table above it any more) - Credit limit was dropped to make room, and listEditor gained a reusable "logo" column type (upload/remove, saved at once, not waiting for the main Save button) for this',
  !src.includes("const logoBox=document.createElement('div')") && !src.includes('Company / Agency logos</h3>') &&
  src.includes("{k:'logo',h:'Logo',type:'logo',") && !src.includes("{k:'creditLimit',h:'Credit limit',type:'number',w:'110px'}") &&
  src.includes("c.type==='logo'?`<div class=\"row gap\" style=\"align-items:center\">${r[c.k]?`<img src=\"${r[c.k]}\" class=\"chb chblogo\" alt=\"\">`:''}<label class=\"btn sm ghost\">${ic('upload',12)}<input type=\"file\" accept=\"image/*\" data-logoup=\"${i}\" data-logok=\"${c.k}\" hidden></label>") &&
  src.includes("onUpload:(r,url)=>{const c=H.companies.find(x=>x.id===r.id);if(!c){toast('Save this row first, then add its logo.');return false}c.logo=url;") &&
  src.includes("onRemove:r=>{const c=H.companies.find(x=>x.id===r.id);if(!c)return;delete c.logo;"));

T('the Non-VAT toggle (Charge codes) gets a real dark-mode colour instead of staying light-mode white',
  src.includes('html[data-skin="modern"][data-mode=dark] .tog{background:color-mix(in srgb,var(--a1) 8%,var(--m-card));color:var(--m-ink);border-color:#ffffff22}'));

T('Rooms and Room totals are one Hotel Setup page now (hset.rooms covers both, each with its own subtitle), not two separate subtitles - Room totals is no longer listed on its own in the Backend sidebar',
  src.includes("VIEWS['hset.rooms']=el=>{") && src.includes("box.insertAdjacentHTML('beforeend','<h3 style=\"margin-top:0\">Room list</h3>');") && src.includes("box.insertAdjacentHTML('beforeend','<h3 class=\"mt\">Room totals</h3>');") &&
  src.includes("const steps=SET_STEPS.map(st=>[nm(st.t),'prov.su.'+st.k]);"));

T('the Setup Floor plan editor\'s room/facility tiles are rounded with a shadow, matching the Frontend Housekeeping Status floor plan look, instead of the old flat sharp-edged boxes',
  src.includes('.fpi{position:absolute;box-sizing:border-box;border:2px solid #eceff1;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.3);'));

T('the User Details & Permission list shows the Active/Inactive/Cancelled chip and the access term on one horizontal line, not stacked',
  src.includes('.pptbl td .uat{display:inline-block!important;margin:0 0 0 8px!important;vertical-align:middle}'));

T('Hotels list was folded into Hotels (one title, not two) - the merged table keeps a row number, the Chain/Subscription/Locked-through columns, drops the Open shifts column, and puts Open hotel right beside Action (no Setup fraction, no Close Day shortcut); the Active/Not active chip (.hst) gets a real dark-mode colour too',
  src.includes("<td>${i+1}</td><td><b>${h.code}</b></td><td>${esc(h.set.name)}</td><td data-chain=\"${h.code}\">") &&
  src.includes("<button class=\"btn sm gold\" data-open=\"${h.code}\">Open hotel</button> <button type=\"button\" class=\"btn sm ghost\" data-pvact=\"${h.code}\"") &&
  src.includes('html[data-skin="modern"][data-mode=dark] .hst.on{background:#16a34a2e;color:#4ade80}') &&
  src.includes('html[data-skin="modern"][data-mode=dark] .hst.off{background:#e11d4833;color:#fb7185}'));

T('Chain / Group box (Hotel profile and the Chains/Groups page) is a plain drop-down plus a Save chain button sitting right beside it, on one line - no "+ New chain..." option baked into the drop-down any more; creating a chain lives only on the Chains/Groups page (chainListPanel\'s own New chain / group button), and every chain created there is what fills this drop-down',
  src.includes('${fld(\'Chain / Group\',`<div class="row gap"><select id="chSel" style="flex:1"><option value="">None (stand-alone hotel)</option>${info.chains.map(c=>opt(c.chain_code,chainLabel(c),cur?cur.chain_code:\'\')).join(\'\')}</select><button class="btn" id="chGo">Save chain</button></div>`)}') &&
  !src.includes('<option value="__new">+ New chain...</option>') && !src.includes("if(sel==='__new')") &&
  src.includes("$('#chNew',el).onclick=()=>newChainForm(async()=>{await ChainInfo.load(true);if(after)after();else chainListPanel(el)})"));

T('Hotels List is one flat sidebar entry, not a group with a single nested subtitle - no title/subtitle double layer; it still highlights when open and still works in the hidden classic menubar build (no crash on a group with no items array)',
  src.includes("if(m.flat){if(m.items&&!m.items.some(x=>(!x[2]||can(x[2]))&&(!x[3]||feat(x[3]))))return;groups.push({t:m.t,flat:m.flat});return}") &&
  src.includes(':g.flat\n    ?`<div class="mg"><button type="button" class="mgb" data-go="${esc(g.flat)}" title="${esc(g.t)}">${mIc(MG_ICON[g.t]||MV_ICON[g.flat]||\'folder\')}<span>${esc(g.t)}</span></button></div>`') &&
  src.includes("return `<button class=\"mtop\" data-go=\"${esc(m.flat)}\">${esc(m.t)}</button>`}") &&
  src.includes("$$('.mg>.mgb[data-go]',nav).forEach(b=>{const on=b.dataset.go===VIEW") &&
  src.includes('.mgb.on{background:linear-gradient(90deg,var(--a1),color-mix(in srgb,var(--a1) 65%,var(--a2)));color:#fff;box-shadow:0 6px 16px color-mix(in srgb,var(--a1) 45%,transparent)}'));

T('City Ledger invoice terms moved from Registration card & invoice to Tax Invoice Reference - it is about what prints on a tax invoice, not the registration card',
  !/docs\(box\)\{[\s\S]*?clTermsEditor/.test(src.slice(src.indexOf(' docs(box){'), src.indexOf(' tiref(box){'))) &&
  /tiref\(box\)\{[\s\S]*?clTermsEditor\(clBox\)/.test(src.slice(src.indexOf(' tiref(box){'), src.indexOf(' terms(box){'))));

T('Sign-in and the idle lock screen stay light, never the Dark theme, even though skinIsModern() is now unconditional - both strip data-skin/data-mode/data-pal off <html> directly instead of going through applySkin() (which would just put the user\'s Dark preference straight back)',
  src.includes("function showLogin(msg){\n  /* no one is signed in: the sign-in page keeps its own light look, never the Dark theme - skinIsModern() is\n     unconditional now, so drop the attributes directly instead of going through applySkin() */\n  try{document.documentElement.removeAttribute('data-skin');document.documentElement.removeAttribute('data-mode');document.documentElement.removeAttribute('data-pal')}catch(e){}\n  forceLightMeta();") &&
  src.includes("try{document.documentElement.removeAttribute('data-skin');document.documentElement.removeAttribute('data-mode');document.documentElement.removeAttribute('data-pal')}catch(e){}\n  forceLightMeta();\n  const d=document.createElement('div');d.id='idleLock';d.className='idlelock';") &&
  src.includes("d.remove();try{applySkin()}catch(e){}armIdle()};"));

T('a browser\'s own "force dark site colours" feature (which some check a color-scheme meta tag for, not just the page\'s CSS) gets the same light-only signal on the sign-in page and the idle lock screen - a static meta tag alone would be wrong, since it would also force the real in-app Dark theme to look light everywhere else',
  src.includes('<meta name="color-scheme" content="light dark" id="csMeta">') &&
  src.includes("function forceLightMeta(){try{const cs=document.getElementById('csMeta');if(cs)cs.setAttribute('content','light')}catch(e){}}"));

T('a provider (admin) operating a hotel\'s PMS stays on the console\'s own address (/solutions) - only a real hotel-staff sign-in gets /solutions-PMS; this is DB.session.provider-aware so it works from every caller of applySysPath(\'hub\') (enterHotel, enterHotelBackend, switchHotel, the Frontend/Backend area switch) without having to touch each one',
  src.includes("const provHub=kind==='hub'&&typeof DB!=='undefined'&&!!(DB.session&&DB.session.provider);const want=!kind||provHub?pre+'/solutions':kind==='hub'?pre+'/solutions-PMS':pre+'/ecosystem/'+seg+'/';"));

T('on the sign-in page, the subtitle ("Enter your username and password.") sits centred under the title, not flush left - the title and subtitle boxes are the same width (the wider of the two stretches the shared container), so centring the subtitle text visually puts it under the middle of the title',
  src.includes('.eco-shell .eco-login .eco-hisub{margin:2px 0 0;text-align:center;font-size:12.5px;line-height:1.3;white-space:nowrap}'));

T('Direct Booking Engine amenities actually wrap onto new lines instead of overflowing off the edge of the panel - the markup used a "wrap" class that was never defined anywhere, so flex-wrap never happened; it is now a proper grid of checkbox pills (the same look as the currency picker), each one highlighting green when ticked',
  src.includes('.row.wrap{flex-wrap:wrap}') &&
  src.includes("$$('[data-am]',box).forEach(x=>x.onchange=()=>x.closest('label').classList.toggle('on',x.checked));"));

T('amenities are grouped into named subtitles the way a real booking engine (1HotelRez) sets them up - Hotel Facilities, then Sports and Recreation - not one long alphabetical list, on Amenities\' own BE subtitle page',
  src.includes(" amenities(box){const g=H.set.google,prov=!!(user().provider||user().isProv),d=prov?'':'disabled';") &&
  src.includes("{t:'Hotel Facilities',items:[") &&
  src.includes("{t:'Sports and Recreation',items:[") &&
  src.includes("'parking']},") &&
  ['coffee_shop','executive_floor','nightclub','safety_deposit_boxes','salon','shops','valet_parking','babysitting','bicycle_rental','casino','smoking_room','golf_course','jacuzzi','squash_courts','steamroom','tennis_courts','water_sports_motorized','water_sports_non_motorized','outdoor_pool','indoor_pool','pool_kids'].every(a=>src.includes("'"+a+"'")));

T('The pages before a system (sign-in, notices, Select System / Property) are Light on every load, refresh and sign-out; a Dark choice lives only in the page view (memory, nothing stored). The sign-in follows that choice, so the button always matches what is shown. Its Light/Dark button is there for the hotel systems and hidden only for the Provider console',
  src.includes("${pmsOn?' pms-sign':lgDark()?' eco-dk':''}") && !src.includes("${(!lgOpen&&lgDark())?' eco-dk':''}") &&
  src.includes("var PRE_MODE='light';") && src.includes("function preMode(){return PRE_MODE}") && !src.includes("maha.pre.mode") &&
  src.includes("clearPending();PRE_MODE='light';") &&
  src.includes("id=\"lgMode2\" aria-label=\"Switch Light and Dark\"${(hostRole()==='console'||lgProvider||pmsOn)?' hidden':''}>"));

T('Hotels (prov.home) is the provider\'s main landing page, so it never shows a Back button, whatever the nav stack happens to hold',
  src.includes("el.innerHTML=pageHead('Hotels','',undefined,true)+`"));

T('Booking / Reservation detail panel text is smaller throughout (header and every body section), not just the header strip',
  src.includes('.bkp-h small{') && /\.bkp-h small\{[^}]*font-size:10\.5px/.test(src) &&
  /\.bkp-h h2\{[^}]*font-size:14px/.test(src) &&
  /\.bkp-chip\{[^}]*font:700 9\.5px/.test(src) &&
  /\.bkp-c h3\{[^}]*font-size:13px/.test(src) &&
  /\.bkp-kv\{[^}]*font-size:11\.5px/.test(src) &&
  /\.bkp-d b\{[^}]*font-size:12px/.test(src) &&
  /\.bkp-n\{[^}]*font-size:10px/.test(src) &&
  /\.bkp-pay\{[^}]*font-size:11px/.test(src) &&
  /\.bkp-sent\{[^}]*font-size:10\.5px/.test(src));

T('Hotel Settings (hotel-staff Backend) and Hotel profile (provider\'s Hotel Setup, section 1 / hset.profile) are the same form - one renderer, not two pages that could drift apart',
  src.includes("VIEWS['set.hotel']=el=>{el.innerHTML=pageHead('Hotel Settings')+'<div id=\"hsBox\"></div>';SEC_BARE=true;SEC.profile($('#hsBox',el))};") &&
  src.includes(' profile(box){const s=H.set,prov=!!(user().provider||user().isProv),E=prov||can(\'setup\'),d=E?\'\':\'disabled\';') &&
  src.includes("fld('Check-in time',`<input id=\"p_ci\"") && src.includes("fld('Country',`<input id=\"p_country\"") &&
  src.includes('<h3>Hotel settings</h3>') && src.includes('id="chBox"'));

T('switching to Backend lands the provider (inside a hotel) on Hotel profile, and hotel staff on Hotel Settings',
  src.includes("function firstBackendView(){if(DB.session&&DB.session.provider)return 'prov.su.profile';for(const g of BACKEND_MENU())"));

T('native form controls (text inputs, scrollbars) default to light even when the browser/OS itself is set to Dark - without this, the lock screen, sign-in and Select Property pages looked part-Dark (dark input boxes) even after their own data-skin/data-mode/data-pal were stripped off <html>, because nothing had told the browser the page itself is light',
  /html\{color-scheme:light\}/.test(src) &&
  src.indexOf('html{color-scheme:light}')<src.indexOf('html[data-skin="modern"][data-mode=dark]{color-scheme:dark;'));

T('Backend > Hotel Billing is two clear blocks (subscription, then the billing ledger) - each person\'s own access term is admin\'d under People & access already, so it is not repeated here',
  src.includes("el.innerHTML=pageHead('Hotel Billing',provHotelPicker())+`<div class=\"panel pad\" id=\"pbSub\"></div><div class=\"panel pad mt\" id=\"pbRec\"></div>`;") &&
  src.includes("bindPicker(el);provSubCard($('#pbSub',el),h);provBillRecords($('#pbRec',el),h);recurringAutoInvoice(h)};") &&
  !/VIEWS\['prov\.billing'\]=el=>\{[\s\S]{0,400}userAccessAdmin/.test(src));

T('a Tax Invoice added from Backend > Hotel Billing gets the same auto-generated gapless number as everywhere else, never one typed by hand - only editing an already-numbered invoice still shows it (disabled)',
  src.includes('const e=row||{},st=PB_STATUS[kind],sub=kind===\'subscription\',inv=kind===\'invoice\';') &&
  src.includes('${inv||row?\'disabled\':\'autofocus\'} ${inv&&!row?\'placeholder="Given automatically (TIV-TH2026/11/001)"\':\'\'}') &&
  src.includes("const body={kind,...(inv&&!row?{tax_mode:hotelTaxMode(h)}:{no}),") &&
  src.includes("let gotNo=no,made0=null;if(row)await ctx.call('maha_billing_docs?id=eq.'+row.id,{method:'PATCH',body:JSON.stringify(body)});else{const made=await ctx.call('maha_billing_docs',{method:'POST',body:JSON.stringify(Object.assign({property_id:ctx.pid},body))});made0=made;gotNo=(made&&made[0]&&made[0].no)||no}"));

T('a .scroll panel (Rate codes, Charge codes, Companies & agents, and every other admin table wider than its panel) really scrolls sideways in the Modern skin, instead of being silently clipped to nothing - a .panel:has(>table) rule meant to round off a table\'s corners was overriding it with no scrollbar at all',
  src.includes('html[data-skin="modern"] .panel:has(>table):not(.scroll),html[data-skin="modern"] .panel:has(>.ph):not(.scroll){overflow:hidden}'));

T('Direct booking & Google is renamed Direct Booking Engine everywhere (menus and page titles), and its amenities list covers a lot more of what a property can actually have, not just the original ten',
  src.includes("{t:'Booking Engine',items:[['Amenities','prov.be.amenities'],['Policies & Notices','prov.be.policies'],['Photos','prov.be.photos'],['Booking Engine Bookings','prov.be.pending'],['Channel Rates','prov.be.channels'],['Promotions & Discount Codes','prov.be.promotions'],['Central Allotment','prov.be.allotment'],['Guest Country Set Up','prov.be.guestCountry'],['Reports','prov.be.reports'],['Email Alerts','prov.be.emailAlerts'],['Booking Theme','prov.be.theme'],['Booking Button Code','prov.be.bookButton']]}") &&
  src.includes("{k:'google',t:'Direct Booking Engine metadata'") &&
  ['front_desk','bar','room_service','business_center','meeting_room','elevator','non_smoking_rooms','family_rooms','laundry','concierge','luggage_storage','currency_exchange','ev_charging','kids_club','sauna','kitchen','balcony','beachfront','tour_desk','atm','bbq','garden','heating','accessible_facilities'].every(a=>src.includes("'"+a+"'")));

T('the hotel\'s own Backend reaches the Booking Engine subtitles as a real sidebar group, not a single crowded page',
  src.includes("const PROV_HOTEL_BE_GROUP={t:'Booking Engine',items:[['Amenities','prov.be.amenities'],['Policies & Notices','prov.be.policies'],['Photos','prov.be.photos'],['Booking Engine Bookings','prov.be.pending'],['Channel Rates','prov.be.channels'],['Promotions & Discount Codes','prov.be.promotions'],['Central Allotment','prov.be.allotment'],['Guest Country Set Up','prov.be.guestCountry'],['Reports','prov.be.reports'],['Email Alerts','prov.be.emailAlerts'],['Booking Theme','prov.be.theme'],['Booking Button Code','prov.be.bookButton']]};") &&
  src.includes("{t:'Booking Engine',items:[['Direct booking','prov.be.direct']].concat(PROV_HOTEL_BE_GROUP.items.map(([t,v])=>[nm(t),v]))}") && src.includes("{t:'Billing',items:[['Hotel Billing','prov.billing']]},") && src.includes("{t:'Records',items:PROV_HOTEL_RECORDS_GROUP.items},") && src.includes("{t:'Provider',flat:'prov.exit'}]}"));

T('Amendment Records and Amendment Log are their own Records group inside a hotel\'s Provider menu, not bundled in with Direct Booking Engine / Stripe payments / Back to provider console; both names are now parallel (Amendment Records, Amendment Log) everywhere, not the old mismatched "Amend records"',
  src.includes("const PROV_HOTEL_RECORDS_GROUP={t:'Records',items:[['Amendment Records','prov.amend'],['Amendment Log','prov.log']]};") &&
  src.includes("el.innerHTML=pageHead('Amendment Records',") &&
  (src.match(/\['Amendment Records','prov\.amend'\]/g) || []).length === 2);

T('Booking Engine > Photos: the hotel logo is never re-uploaded here - it follows Hotel Setup\'s own logo automatically; cover photos (up to 8) are the hero\'s rotating gallery; room type photos are managed right here (no limit, order + enable/disable + delete, a Save button) instead of linking out to Room types',
  src.includes(" photos(box){const g=H.set.google,s=H.set,covers=g.coverPhotos||[],prov=!!(user().provider||user().isProv);let managing=null;") &&
  src.includes('Synced automatically from Hotel Setup') &&
  src.includes('covers.length<8') &&
  src.includes('const roomPhotos=t=>{if(!Array.isArray(t.photos))t.photos=t.photo?[{url:t.photo,name:\'Photo 1\',order:1,enabled:true}]:[];return t.photos};') &&
  src.includes("$$('[data-rpopen]',box).forEach(b=>b.onclick=()=>{managing=H.roomTypes.find(x=>x.code===b.dataset.rpopen);if(managing)paintManage()})") &&
  src.includes("$('#rpSave',box).onclick=()=>{if(!provOnly())return;t.photos=ph;"));

T('a room type\'s photo survives the Room types list\'s own Save - the rebuild on save (Object.assign over the existing record) keeps the photo instead of silently dropping it, the same pattern Companies & agents already uses for its logo column',
  src.includes("{k:'photo',h:'Photo',type:'logo',") &&
  src.includes("save:d=>{H.roomTypes=d.map(t=>Object.assign({},H.roomTypes.find(o=>o.code===String(t.code).toUpperCase())||{},{code:String(t.code).toUpperCase(),name:t.name,base:Math.max(0,+t.base||0),max:+t.max||2,allot:Math.max(0,Math.floor(+t.allot||0))}));"));

T('Amenities, Photos, Policies, Central Allotment, Email Alerts and Booking Theme are view only for a hotel manager - the provider still has every control in full (provOnly() guards every write, not beOnly())',
  src.includes("$$('[data-covx]',box).forEach(b=>b.onclick=()=>{if(!provOnly())return;covers.splice(") &&
  src.includes("if($('#g_covup',box))$('#g_covup',box).onchange=e=>{if(!provOnly())return;"));

T('Booking Engine > Booking Engine Bookings (Phase 3, auto-confirm): every request not yet materialised (confirmed_reservation_no is null) is turned into a real reservation the moment the page opens - no staff click - the same way the PMS always has (confirmBookingRequest - a real guest, a real reservation wrapper, newBooking), then tells the cloud it was decided; a staff Cancel is still offered for anything not yet materialised',
  src.includes(" pending(box){box.innerHTML=secHead('4. Booking Engine Bookings',") &&
  src.includes("rows=await ctx.call('maha_booking_requests?select=*&property_id=eq.'+ctx.pid+'&status=neq.declined&order=created_at.desc&limit=100')") &&
  src.includes("const todo=rows.filter(r=>!r.confirmed_reservation_no&&r.payment_status!=='awaiting');") &&
  src.includes('function confirmBookingRequest(row){') &&
  src.includes("const B=newBooking(H,{guestId:g.id,type:row.room_type,arr:row.arr,dep:row.dep,adults:row.adults,children:row.children,rateCode:row.rate_code,status:'confirmed',market:'FIT',channel:'WEB',source:'DIRECT'});") &&
  src.includes("await ctx.call('rpc/maha_be_decide_request',{method:'POST',body:JSON.stringify({p_request:row.id,p_confirm:true,p_reservation_no:String(nr.no)})});") &&
  src.includes("if(!beOnly())return;if(!await dlgConfirm('Cancel this booking request before it is confirmed?"));

T('Channel Rates: direct is a markup over Rack, every OTA is a commission grossed up so the hotel always nets the Rack Rate, the direct channel can never be removed, every row is frozen by default (locked!==false) until explicitly unlocked, and a new channel is picked from the PMS\'s own CHANNEL_CATALOG, not typed freely',
  src.includes(" channels(box){const g=H.set.google;if(!Array.isArray(g.channels)||!g.channels.length)g.channels=[{key:'direct',label:'Booking Engine (direct)',kind:'markup',value:10}];") &&
  src.includes("const avail=()=>CHANNEL_CATALOG.filter(([code])=>!g.channels.some(c=>c.key==='chan'+code));") &&
  src.includes("const isDirect=c.key==='direct',locked=c.locked!==false;") &&
  src.includes("${isDirect?'':`<button type=\"button\" class=\"btn sm ghost\" data-rmchan=\"${i}\" ${locked?'disabled':''}") &&
  src.includes("g.channels.push({key:'chan'+code,label:name,kind:'commission',value:15,locked:false});"));

T('Promotions & Discount Codes never touch the Rack Rate - they are dated, active-flagged deltas off the channel sell price',
  src.includes(" promotions(box){const g=H.set.google,promos=g.promotions||[];") &&
  src.includes("it never touches the Rack Rate itself, so switching a promotion off always cleanly restores the normal price"));

T('Central Allotment can only ever hold rooms back from direct booking, never release more than the PMS\'s own room count for that type',
  src.includes(" allotment(box){const g=H.set.google,prov=!!(user().provider||user().isProv),d=prov?'':'disabled';g.directAllot=g.directAllot||{};") &&
  src.includes('if(t&&n>(t.allot||0))bad=code;'));

T('Guest Country Set Up defaults to allowing everyone, offers a real searchable country picker (COUNTRY_LIST) instead of a free-text ISO code textarea, and hides the picker entirely unless a restriction mode is chosen',
  src.includes(" guestCountry(box){const g=H.set.google,gc=g.guestCountry||{mode:'all',list:[]};let picked=new Set(gc.list||[]);") &&
  src.includes("const COUNTRY_LIST=[['AF','Afghanistan']") &&
  src.includes("r.onchange=()=>{\$('#gcPick',box).hidden=r.value==='all'}") &&
  src.includes("<input id=\"gcQ\" placeholder=\"Search country name or code...\""));

T('two real preview entry points on the Direct booking page: the real, live booking page, and a clearly-watermarked Google mockup built from this hotel\'s own photo/name/amenities/lowest direct rate - never claiming to be a live listing',
  src.includes('<button class="lnkb" id="pgOpen" type="button">Preview booking page</button>') &&
  src.includes('<button class="lnkb" id="pgMock" type="button">Preview on Google</button>') &&
  src.includes('function googleMockupPreview(h){') &&
  src.includes('<b>Mockup only - not a live Google listing.</b>') &&
  src.includes('background:#fff;border:1px solid #dadce0;'));

T('Reports (Booking Engine) is a real production report with a date-range filter - a row per confirmed direct reservation (RSVN#, guest, room, dates, nights, country, revenue, status), not just summary tiles - plus bookings on hand, revenue in range, today\'s arrivals/departures and by-nationality, never OTA data which Maha has no live connection to report on',
  src.includes(" reports(box){") &&
  src.includes('<label class="sub">From <input type="date" id="rpFrom"></label><label class="sub">To <input type="date" id="rpTo"></label>') &&
  src.includes("const direct=allBookingsH(H).filter(b=>b.channel==='WEB'&&b.source==='DIRECT'&&b.status!=='cancelled');") &&
  src.includes("const inRange=direct.filter(b=>(!from||b.arr>=from)&&(!to||b.arr<=to));") &&
  src.includes('<h3 class="mt">Production report') &&
  src.includes('B2B / OTA production reports, ARI logs and auto-yield logs are not shown here'));

console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
