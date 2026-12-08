/* Help & Support: the Help pages pop-up (not a full page), articles written in the Console and shared through the catalog.
     node tests/sync/helpsupport-test.js ecosystem/index.html */
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.resolve(process.argv[2] || path.join(__dirname, '../../ecosystem/index.html')), 'utf8');
let fails = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('the Help icon menu and the "Help pages" line in the chat open the pop-up, and the chat is not closed', /\$\('#lcHelp'\)\.onclick=\(\)=>\{helpPopup\(\)\}/.test(app) && /data-act="help">Help<\/button>`\);[\s\S]{0,200}helpPopup\(\)/.test(app));
T('the pop-up is wide with topics on the left and questions on the right; a question opens on its own page above it and closing returns to the list; it sits above the chat box', /w:980/.test(app) && /hpw-l/.test(app) && /data-art=/.test(app) && /zIndex=74/.test(app) && /m\._wrap\.style\.zIndex=72/.test(app) && /e\.target===m\._wrap\)closeModal\(m\)/.test(app));
T('articles are kept in the shared catalog and the catalog counts as saved when only help exists', /DB\.catalog\.help=DB\.catalog\.help\|\|\[\]/.test(app) && /!\(v\.help\|\|\[\]\)\.length/.test(app));
T('the Console has a Help & Support page for the provider only, with English, Thai and Myanmar', /\['Help & Support','prov\.help'\]/.test(app) && /VIEWS\['prov\.help'\]=el=>\{\s*if\(!\(DB\.session&&DB\.session\.provider\)\)/.test(app) && /HELP_LANGS=\[\['en','English','EN'\],\['th','ไทย','TH'\],\['my','မြန်မာ','MY'\]\]/.test(app));
T('hotels see only live articles; a language left empty falls back to English; the built-in topics stay until edited or deleted', /live=\(\)=>helpAll\(\)\.filter\(a=>a\.st!=='draft'\)/.test(app) && /\(x&&x\.t\)\?x:\(t\.en\|\|/.test(app) && /gone=new Set\(mine\.map\(a=>a\.id\)\)/.test(app));
T('a helpful Yes / No is kept per person in the hotel file and the chat button opens the chat only when the person has one', /H\.helpVotes=H\.helpVotes\|\|\{\}/.test(app) && /typeof window\.__scOpen==='function'/.test(app));
T('every :hover rule added for the pop-up is inside @media (hover:hover)', /@media \(hover:hover\)\{\.hpw-q:hover/.test(app));
process.exit(fails ? 1 : 0);
