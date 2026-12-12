/* The close button of every pop-up, alert and warning page is one thin cross drawn as an icon in a 30px round button (36px on a phone).
     node tests/sync/close-button-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('one shared cross icon', src.includes('function xIcon(){return \'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>\'}'));
T('the pop-up box uses it', src.includes('<button class="mx" aria-label="Close">${xIcon()}</button></div><div class="mbody">'));
T('the booking confirmation uses it', src.includes("id=\"bkpX\" aria-label=\"Close\">'+xIcon()+'</button>"));
T('the Authenticator card is a glass box with a Cancel link instead of the cross', src.includes('id="mfa2No">Cancel</button>') && !src.includes('class="mfa2-x"'));
T('the Subscription warning page uses it', src.includes('class="sp-expx" id="spExpX" aria-label="Close">${xIcon()}</button>'));
T('no text cross (x, times, check) is left as a close button', !src.includes('class="mx" aria-label="Close">×') && !src.includes('id="bkpX" aria-label="Close">&times;') && !src.includes('class="mfa2-x" aria-label="Close">✕') && !src.includes('id="spExpX" aria-label="Close">&times;'));
const css = src.slice(src.indexOf('<style id="maha-close-button">'), src.indexOf('</style>', src.indexOf('<style id="maha-close-button">')));
T('the size rule is the last style block of the head and wins over the older rules', css.length > 100 && src.indexOf('<style id="maha-close-button">') > src.indexOf('<style id="maha-solutions-chooser-panel-offset">'));
T('30px round on a computer', /width:30px!important;height:30px!important/.test(css) && /border-radius:50%!important/.test(css));
T('36px on a phone', /max-width:700px[^}]*\{[^}]*width:36px!important;height:36px!important/.test(css));
T('the cross is 16px (18px on a phone) with a thin line', /\.modal \.mx svg,\.bkp \.mx svg\{width:16px;height:16px;stroke:currentColor;stroke-width:2\.2/.test(css) && /width:18px;height:18px/.test(css));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
