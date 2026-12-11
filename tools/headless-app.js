/* Loads the whole app script of ecosystem/index.html without a browser (a few stand-ins for the page).
   The tests use it to run the app's own code, and the server job uses the same idea, so there is only ONE copy of
   the Close Day logic: the one the staff use.
     const {loadApp}=require('./tools/headless-app');  const app=loadApp(path);  app.run('1+1')  */
const fs = require('fs'), vm = require('vm');
function loadApp(file) {
  const html = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const scripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length);
  const mk = (name) => { const f = function () {}; return new Proxy(f, { get: (t, k) => { if (k === Symbol.toPrimitive) return () => ''; if (k === 'then') return undefined; if (k === 'length') return 0; if (k === Symbol.iterator) return function* () {}; return mk(name + '.' + String(k)); }, apply: () => mk(name + '()'), construct: () => mk('new ' + name), set: () => true, has: () => true }); };
  const store = {};
  const ls = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }, key: i => Object.keys(store)[i] || null, get length() { return Object.keys(store).length; }, clear: () => { for (const k in store) delete store[k]; } };
  const stub = () => function () {};
  const ctx = {
    console, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, localStorage: ls, sessionStorage: { ...ls, getItem: () => null, setItem() {}, removeItem() {} },
    document: mk('document'), navigator: { userAgent: 'node', language: 'en', onLine: true }, location: { href: 'http://x/solutions', hostname: 'x', pathname: '/solutions', hash: '', search: '', origin: 'http://x', protocol: 'http:' },
    history: { pushState() {}, replaceState() {} }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), requestAnimationFrame: () => 0, fetch: () => Promise.reject(new Error('no network')),
    Intl, Date, Math, JSON, URL, URLSearchParams, TextEncoder, TextDecoder, crypto: require('crypto').webcrypto, atob: s => Buffer.from(s, 'base64').toString('binary'), btoa: s => Buffer.from(s, 'binary').toString('base64'),
    Image: stub(), Blob: stub(), FileReader: stub(), MutationObserver: function () { this.observe = () => {}; }, IntersectionObserver: function () { this.observe = () => {}; }, ResizeObserver: function () { this.observe = () => {}; },
    HTMLElement: stub(), HTMLInputElement: stub(), HTMLSelectElement: stub(), HTMLTextAreaElement: stub(), HTMLButtonElement: stub(), HTMLImageElement: stub(), HTMLCanvasElement: stub(), SVGElement: stub(), Element: stub(), Node: stub(), Event: stub(), CustomEvent: stub(),
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, getComputedStyle: () => ({}), screen: {}, performance: { now: () => Date.now() }, BroadcastChannel: function () { this.postMessage = () => {}; this.close = () => {}; }, alert() {}, confirm: () => true
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(scripts[0], ctx, { filename: 'index-main.js', timeout: 30000 });
  return { ctx, run: code => vm.runInContext(code, ctx, { timeout: 30000 }) };
}
module.exports = { loadApp };
