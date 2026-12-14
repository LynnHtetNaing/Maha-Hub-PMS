/* New Reservation / Walk-In: saving never checks the guest in; the Reservation page Back goes to where the person started.
     node tests/sync/reservation-back-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('a walk-in is saved as a normal reservation: no check-in on save', !src.includes('if(checkIn(B,true)){saveDB();go(\'bill.open\',B.id)}') && src.includes('check-in is a separate step'));
T('the clean-room restriction is gone from New Reservation', !src.includes("mark('nRm','a vacant clean (VC) room')") && !src.includes("not VC ('+hkShort(r)+')"));
T('Back on the Reservation page skips the New Reservation / Walk-In page and goes to where the person started', src.includes("t.v==='res.new'||t.v==='res.walkin'") && src.includes('if(navBackInfo())goBack();else go(b.dataset.go)'));
T('check-in of a dirty room still says to make it VC', src.includes('Housekeeping must mark it vacant clean (VC) before check-in.'));
process.exit(fails ? 1 : 0);
