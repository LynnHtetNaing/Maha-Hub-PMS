/* the Departures list page has no Back button at the top right. node tests/sync/departures-no-back-btn-test.js ecosystem/index.html */
const fs=require('fs'),path=require('path');const src=fs.readFileSync(path.resolve(process.argv[2]||'ecosystem/index.html'),'utf8');
const ok=/pageHead\('Departures',[^\n]*id="dpGo"[^\n]*,'under',true\)/.test(src)&&src.includes('class="sic cibig" data-back=');
console.log((ok?'PASS':'FAIL')+' Departures has no Back button and keeps the check-back-in button');process.exit(ok?0:1);
