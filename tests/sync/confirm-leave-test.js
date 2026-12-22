/* Every confirmation box is Confirm / Cancel; New Reservation asks before leaving with unsaved information.
   node tests/sync/confirm-leave-test.js ecosystem/index.html */
const fs = require('fs');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
const src = fs.readFileSync(process.argv[2] || 'ecosystem/index.html', 'utf8');
T('dlgConfirm always has Cancel and Confirm', src.includes("[{t:'Cancel',cls:'ghost',v:false,cancel:false},{t:'Confirm',cls:") && !/t:o\.no\|\|'Cancel',cls:'ghost',v:false/.test(src));
T('the old No button is Cancel', src.includes('id="gmNo">Cancel</button>') && !src.includes('id="gmNo">No</button>'));
T('go() asks before leaving a page with unsaved information', src.includes("Leave this page without saving?") && src.includes('go.leaveGuard'));
T('New Reservation page marks itself unsaved when something is typed and clears on save', src.includes('go.leaveGuard=()=>nrDirty') && src.includes('nrDirty=false;window.onbeforeunload=null;'));
T('after the first save New Reservation opens the saved reservation (buttons active), not a blank page', src.includes("go('res.open',B.id)},700)}};") && !src.includes("newReservation(el,pre,walkin,o);toast(`Reservation "));
process.exit(fails ? 1 : 0);
