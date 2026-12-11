// Stand-ins for the web page, so the app's own code (maha-app-core.mjs) can run on a server.
// Plain JavaScript only: it must work in Deno (Supabase Edge Functions) and in Node (tests).
const swallow = (name) => {
  const f = function () {};
  return new Proxy(f, {
    get: (_t, k) => {
      if (k === Symbol.toPrimitive) return () => "";
      if (k === "then") return undefined;
      if (k === "length") return 0;
      if (k === Symbol.iterator) return function* () {};
      return swallow(name + "." + String(k));
    },
    apply: () => swallow(name + "()"),
    construct: () => swallow("new " + name),
    set: () => true,
    has: () => true,
  });
};
const nothing = () => function () {};

export function makeEnv() {
  const store = {};
  const ls = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    key: (i) => Object.keys(store)[i] || null,
    get length() { return Object.keys(store).length; },
    clear: () => { for (const k in store) delete store[k]; },
  };
  const env = {
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {},
    localStorage: ls,
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null, length: 0 },
    document: swallow("document"),
    navigator: { userAgent: "server", language: "en", onLine: true },
    location: { href: "https://server/solutions", hostname: "server", pathname: "/solutions", hash: "", search: "", origin: "https://server", protocol: "https:" },
    history: { pushState() {}, replaceState() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    // nothing on the server may reach the network from inside the app code
    fetch: () => new Promise(() => {}),
    XMLHttpRequest: nothing(), WebSocket: nothing(), EventSource: nothing(),
    indexedDB: undefined, caches: undefined,
    Image: nothing(), Blob: nothing(), FileReader: nothing(), Audio: nothing(), Worker: nothing(), Notification: nothing(),
    MutationObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    IntersectionObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    ResizeObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    BroadcastChannel: function () { this.postMessage = () => {}; this.close = () => {}; },
    HTMLElement: nothing(), HTMLInputElement: nothing(), HTMLSelectElement: nothing(), HTMLTextAreaElement: nothing(),
    HTMLButtonElement: nothing(), HTMLImageElement: nothing(), HTMLCanvasElement: nothing(), SVGElement: nothing(),
    Element: nothing(), Node: nothing(), Event: nothing(), CustomEvent: nothing(),
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    getComputedStyle: () => ({}), screen: {}, performance: { now: () => Date.now() },
    alert() {}, confirm: () => true, prompt: () => null, open() {}, print() {},
  };
  env.window = env; env.self = env;
  return env;
}
export const ENV_NAMES = Object.keys(makeEnv());
