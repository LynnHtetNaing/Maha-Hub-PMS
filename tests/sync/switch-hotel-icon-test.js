/* The top-bar swap icon is the Switch hotel button (chain hotels only); Frontend / Backend is one line in the profile menu.
     node tests/sync/switch-hotel-icon-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('inside a hotel the icon is "Switch hotel" and opens Your Chain Hotels; the provider console keeps the systems list', src.includes("sp.title='Switch hotel'") && src.includes('sp.onclick=e=>{e.stopPropagation();openChainHotels()}') && src.includes('openSystemsArrow(sp)'));
T('it shows only for a hotel of a chain and for a person who may switch (provider, or signs in without a shift)', src.includes("sp.style.display=(_chainOf[H.code]===true&&(DB.session.provider||DB.session.noShift))?'':'none'"));
T('the profile menu has one more line: Switch to Backend / Switch to Frontend', src.includes("data-act=\"area\">'+(curArea()==='front'?'Switch to Backend':'Switch to Frontend')") && src.includes("if(a==='area'){switchAreaTo(curArea()==='front'?'back':'front');return}"));
T('the old behaviour (icon = Frontend/Backend switch) is gone', !src.includes("const lab=()=>curArea()==='front'?'Switch to Backend':'Switch to Frontend';sp.title=lab()"));
process.exit(fails ? 1 : 0);
