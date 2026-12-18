/* Checks every website page at laptop and phone width: no sideways scroll, no text or button drawn over another one, and saves a picture of each page.
     node tools/site-check.mjs [outDir] [page ...] */
import { launch } from './cdp.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const out = path.resolve(root, process.argv[2] || 'tmp_check');
const only = process.argv.slice(3);
const pages = ['index', 'about', 'contact', 'maha-hub-academy', 'maha-hub-solutions', 'maha-travel', 'pricing', 'privacy', 'products', 'refund', 'security', 'terms'].filter(p => !only.length || only.includes(p));
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end('no'); return; } const t = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' }[path.extname(f)] || 'application/octet-stream'; r.writeHead(200, { 'content-type': t + '; charset=utf-8' }); r.end(d); }); }).listen(8793);
const b = await launch();
const CHECK = `(()=>{
  document.querySelectorAll('.rv,.reveal').forEach(e=>e.classList.add('in'));
  const bad=[];const g=[...document.querySelectorAll('.glass2')].filter(e=>getComputedStyle(e).display!=='none');for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length;j++){const A=g[i].getBoundingClientRect(),B=g[j].getBoundingClientRect();if(Math.min(A.right,B.right)-Math.max(A.left,B.left)>0&&Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top)>0&&getComputedStyle(g[i]).position==='absolute')bad.push('hero cards overlap');}const sw=document.documentElement.scrollWidth,iw=innerWidth;if(sw>iw+2)bad.push('sideways scroll '+sw+' > '+iw);
  const els=[...document.querySelectorAll('h1,h2,h3,h4,p,li,a,button,b,span,small,label,input,select,textarea,th,td')].filter(e=>{
    const r=e.getBoundingClientRect();if(r.width<4||r.height<4||e.getClientRects().length>1)return false;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||cs.display==='none'||+cs.opacity===0)return false;
    if(e.closest('.ov,.big,.bigword,.orb,#net,.mq2,.dd-menu,[aria-hidden="true"],.cyc,.stage2,.laptop'))return false;
    let p=e;while(p&&p!==document.body){const pc=getComputedStyle(p);if(pc.position==='fixed'&&!p.matches('.hh,.site-head'))return false;p=p.parentElement}
    const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());return own||e.matches('input,select,textarea,button');});
  for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){
    const a=els[i],c=els[j];if(a.contains(c)||c.contains(a))continue;
    const A=a.getBoundingClientRect(),B=c.getBoundingClientRect();
    const w=Math.min(A.right,B.right)-Math.max(A.left,B.left),h=Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top);
    if(w>6&&h>6&&w*h>0.2*Math.min(A.width*A.height,B.width*B.height))bad.push((a.textContent||a.tagName).trim().slice(0,28)+'  <>  '+(c.textContent||c.tagName).trim().slice(0,28));
    if(bad.length>8)return bad;}
  return bad;})()`;
let problems = 0;
try {
  for (const [w, h, label, mob] of [[1440, 900, 'desk', false], [390, 800, 'phone', true]]) {
    await b.size(w, h, 1, mob);
    for (const p of pages) {
      await b.go('http://localhost:8793/' + p + '.html'); await b.sleep(1800);
      const bad = await b.eval(CHECK); await b.sleep(400);
      if (bad.length) { problems++; console.log('PROBLEM', label, p, JSON.stringify(bad)); } else console.log('ok     ', label, p);
      const full = await b.eval('Math.min(document.documentElement.scrollHeight,9000)');
      await b.size(w, full, 1, mob); await b.sleep(600);
      await b.shot(path.join(out, label + '-' + p + '.webp'), { quality: 60 });
      await b.size(w, h, 1, mob);
    }
  }
} finally { b.close(); srv.close(); }
console.log(problems ? problems + ' page(s) with problems' : 'all pages clean');
