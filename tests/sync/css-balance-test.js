/* Every <style> block of the app must close all its braces: one missing "}" makes the browser swallow every rule after it.
     node tests/sync/css-balance-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0, n = 0;
const blocks = src.match(/<style[^>]*>[\s\S]*?<\/style>/g) || [];
blocks.forEach((b, i) => {
  n++;
  let css = b.replace(/^<style[^>]*>/, '').replace(/<\/style>$/, '').replace(/\/\*[\s\S]*?\*\//g, '');
  css = css.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');
  let depth = 0, minDepth = 0;
  for (const ch of css) { if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth < minDepth) minDepth = depth; } }
  const ok = depth === 0 && minDepth === 0;
  if (!ok) { fails++; console.log('FAIL style block ' + (i + 1) + ': braces do not match (open minus close = ' + depth + ')'); }
});
console.log((fails ? 'FAIL' : 'PASS') + ' all ' + n + ' style blocks close every brace');
process.exit(fails ? 1 : 0);
