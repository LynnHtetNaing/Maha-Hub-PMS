/* The CRM quotation: A4 portrait, two fixed pages inside the printable area, soft header, set-up fee row,
   body-only watermark, PMS fonts, and the fit script that keeps it on two pages.
     node tests/sync/crm-quote-a4-test.js */
const fs = require('fs');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const crm = fs.readFileSync('crm/index.html', 'utf8');
const m = crm.match(/^const QUOTE_TEMPLATE_RAW = (".*");$/m);
T('the quotation template is in the CRM', !!m);
const tpl = m ? JSON.parse(m[1]) : '';
T('A4 portrait with no page margin, so the browser prints no header or footer line', /@page\{ size:A4 portrait; margin:0; \}/.test(tpl));
T('two fixed A4 pages (210 x 297 mm) with 8 mm of padding all round (the printable area)', (tpl.match(/class="pg p[12]"/g) || []).length === 2 && /\.pg\{ width:210mm; height:297mm; padding:8mm;/.test(tpl));
T('backgrounds print (print-color-adjust exact)', /print-color-adjust:exact/.test(tpl));
T('the watermark (Maha Hub Group of Companies Limited) is on both pages, inside the body only', (tpl.match(/<div class="wm"><\/div>/g) || []).length === 2 && /MAHA HUB GROUP OF COMPANIES LIMITED/.test(decodeURIComponent(tpl.match(/data:image\/svg\+xml;utf8,([^"]+)/)[1])) && /<div class="main"><div class="wm">/.test(tpl) && /\.wm\{[^}]*pointer-events:none/.test(tpl));
T('the brand name and QUOTATION use Cinzel, the text uses Inter and Noto Sans Thai (the PMS fonts)', /\.wordmark\{[^}]*'Cinzel'/.test(tpl) && /\.qlabel\{[^}]*'Cinzel'/.test(tpl) && /body\{ font-family:Inter,'Noto Sans','Noto Sans Thai'/.test(tpl) && tpl.includes('family=Cinzel') && tpl.includes('family=Noto+Sans+Thai'));
T('the soft header: pale green gradient (no dark block), gate logo, company line under the tagline, quote box straddling the header line', /\.band\{[^}]*linear-gradient\(120deg,#f4faf7/.test(tpl) && /\.brand img\.logo/.test(tpl) && /<div class="tag">[^<]*<\/div>\s*<div class="corp">Maha Hub Group of Companies Limited[^<]*Bangkok, Thailand[^<]*\+66 \(0\) 641 081 434[^<]*www\.maha-hub\.com<\/div>/.test(tpl) && /\.qbox\{[^}]*bottom:-34px/.test(tpl));
T('quote number, issued date and validity are three separated columns', /<div class="qbox"><div><span>Quote No\.<\/span>[\s\S]*<div><span>Issued<\/span>[\s\S]*<div><span>Valid<\/span>/.test(tpl) && /\.qbox\{[^}]*grid-template-columns:1\.45fr 1\.1fr \.8fr/.test(tpl));
T('every placeholder and marker the builder fills is still there', ['{{QUOTE_NO}}', '{{DATE}}', '{{VALIDITY_DAYS}}', '{{PREPARED_BY}}', '{{CUSTOMER_NAME}}', '{{CUSTOMER_ADDRESS}}', '{{ROOMS}}', '{{CONTACT_PERSON}}', '{{CUSTOMER_EMAIL}}', '{{CUSTOMER_PHONE}}', '{{NOTES}}', '{{DISCOUNT_NOTE}}', '<!-- ITEMS -->', '<!-- /ITEMS -->', '<!-- TOTALS -->', '<!-- /TOTALS -->', '<div class="terms">', '<div class="term">', '<div class="sign">', 'CHARGEBACKS_CLAUSE', 'Fill {{PLACEHOLDERS}}'].every(s => tpl.includes(s)));
T('the Rooms line the builder can hide is the same text in the template and in the builder', tpl.includes('<span>Rooms</span><b>{{ROOMS}}</b>') && crm.includes("html.replace('<span>Rooms</span><b>{{ROOMS}}</b>', '')"));
T('the signature boxes: Signature line is taller, with a clear gap under the heading, for both parties', /\.sign \.box h5\{[^}]*margin-bottom:24px/.test(tpl) && /\.sign \.l\.s i\{ height:34px; \}/.test(tpl) && (tpl.match(/<div class="l s">Signature<i><\/i><\/div>/g) || []).length === 2 && tpl.includes('For the hotel · {{CUSTOMER_NAME}}'));
T('page 1 has the Ready to go ahead strip, removed first when page 1 is full', tpl.includes('data-fit="cta"') && crm.includes("var steps1=[function(){[].forEach.call(document.querySelectorAll('[data-fit=cta]')"));
T('the fit script measures the two A4 pages, makes the terms text smaller only when they do not fit, and tightens page 1 when it is full', crm.includes("document.querySelector('.p1 .main')") && crm.includes("document.querySelector('.p2 .main')") && crm.includes('var sizes=[[12.5,9]') && crm.includes("classList.add('tight1')") && crm.includes("classList.add('tight2')"));
T('Save as PDF / email link keep working (print call and button text the email copy removes are unchanged)', crm.includes("setTimeout(function(){window.print();},400);") && crm.includes('Save PDF again') && crm.includes("const shareHtml = html => html.replace('setTimeout(function(){window.print();},400);', '')"));
T('the on-screen toolbar is hidden when printing and the pages lose their shadow and spacing', /@media print\{\.qtb\{display:none!important\}body\{padding:0\}\.pg\{margin:0;box-shadow:none\}\}/.test(crm));
T('the Thai text is hidden for a hotel outside Thailand (enOnly still removes the Thai part of the heading)', /Terms &amp; Conditions · ข้อกำหนดและเงื่อนไข<\/div>/.test(tpl) && crm.includes('.th,.cl-th{display:none!important}'));
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
