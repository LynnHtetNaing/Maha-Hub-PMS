/* A normal (non walk-in) reservation can be saved with the room on "Assign later" even when "all key boxes required" is on;
   the departures list button says "Back in", not "Auto". node tests/sync/res-room-optional-test.js ecosystem/index.html */
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.resolve(process.argv[2] || 'ecosystem/index.html'), 'utf8');
let fails = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++ };
T('only a walk-in must have a room', src.includes("if(!room){if(walkin)mark('nRm','a room')}"));
T('the room list is a blank box for a normal reservation (no Assign later text)', src.includes("(walkin?'':'<option value=\"\"></option>')") && !src.includes('Assign later</option>'));
T('the Departures list has no check-back-in button at all', !src.includes('class="sic cibig" data-back=') && !src.includes('<small>Auto</small></button>'));
process.exit(fails ? 1 : 0);
