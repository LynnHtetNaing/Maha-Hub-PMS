/* Each PMS address lets in only its own brand's hotels. Run: node tests/sync/brandhost-test.js ecosystem/index.html */
const fs=require('fs');
const src=fs.readFileSync(process.argv[2]||'ecosystem/index.html','utf8').replace(/\r\n/g,'\n');
const a=src.indexOf('function hostBrandOnly('),b=src.indexOf('const BRAND_BLOCK_MSG');
let failed=0;const T=(n,ok)=>{console.log((ok?'PASS ':'FAIL ')+n);if(!ok)failed++};
const at=(host,sys)=>new Function('location','lgTargetSys','BRANDS',src.slice(a,b)+';return brandBlocked')({hostname:host},sys,{onehotel:{}});
const maha={set:{}},one={set:{brand:'onehotel'}};
for(const host of ['pms.maha-hub.com','solutions.maha-hub.com','maha-hub.com']){
  T(host+' lets in a Maha hotel',!at(host,'hub')(maha));T(host+' refuses a OneHotel hotel',at(host,'hub')(one))}
T('the OneHotel address lets in a OneHotel hotel',!at('rebrand.maha-hub.com','hub')(one));
T('the OneHotel address refuses a Maha hotel',at('rebrand.maha-hub.com','hub')(maha));
T('the rule also holds when no system is chosen yet',at('rebrand.maha-hub.com',null)(maha));
T('another system is not limited',!at('solutions.maha-hub.com','book')(one));
T('a test copy is not limited',!at('localhost','hub')(one)&&!at('localhost','hub')(maha));
T('the sign-in, the cloud sign-in and Switch hotel all check it',(src.match(/(brandBlocked|wrongHere)\(/g)||[]).length>=7);
process.exit(failed?1:0);
