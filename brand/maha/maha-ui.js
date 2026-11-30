/* Maha shared interface pieces: one look for every Maha system (PMS, Console, Booking Engine, CRM, and every system added later).
   Load it with <script src="/brand/maha/maha-ui.js"></script> and use:
     MahaUI.closeIcon()                    the thin cross for the close button of any pop-up, alert or warning page (give the button class "maha-x")
     MahaUI.enhanceSignIn(form, opts)      the sign-in box: a person icon on the username box, a key icon on the password box, an eye to show or hide
                                           the password (crossed out = hidden, open = shown), and a "Remember me" box
         opts = { user:'#userInput', pass:'#passInput', remember:{label:'Remember me', checked:true, before:'#errorLine'} }
         returns { remember(): true/false }
     MahaUI.offerSavePassword(user, pass, on)   after a sign-in worked and "Remember me" is ticked: asks the browser's own password manager to save the
                                           password (the person decides; the app itself never keeps a password)
   The Maha PMS and Console sign-in box (ecosystem/index.html) draws the same icons itself and follows the same rules. Rules for a new system:
   its sign-in uses enhanceSignIn, every close button is a "maha-x" with closeIcon(), and it asks the browser to save the password only after the
   sign-in (and the code step, if any) has fully worked. */
(function () {
  'use strict';
  if (window.MahaUI) return;
  var SV = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICON = {
    user: SV + '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4.5 14.5-4.5 16 0"/></svg>',
    key: SV + '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/></svg>'
  };
  function eye(shown) { return SV.replace('width="19" height="19"', 'width="20" height="20"') + '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (shown ? '' : '<path d="M4 4l16 16"/>') + '</svg>'; }
  function closeIcon() { return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>'; }

  var CSS = ''
    /* the close button: 30px round, a thin 16px cross (36px on a phone) */
    + '.maha-x,.sheet-head .iconbtn[data-act="close"],.amen-modal .amx{all:unset;box-sizing:border-box;cursor:pointer;width:30px!important;height:30px!important;flex:0 0 30px!important;border-radius:50%!important;display:inline-grid!important;place-items:center!important;padding:0!important;font-size:0!important;line-height:1!important;color:#6b7a84;background:transparent!important;border:0!important;box-shadow:none!important;position:static;transition:background .15s,color .15s}'
    + '.maha-x svg,.amen-modal .amx svg{width:16px!important;height:16px!important;stroke:currentColor;stroke-width:2.2!important;stroke-linecap:round;fill:none;display:block}'
    + '.sheet-head .iconbtn[data-act="close"] svg{width:19px!important;height:19px!important;stroke:currentColor;stroke-width:2.2!important;stroke-linecap:round;fill:none;display:block}'   /* the CRM icon is drawn on a 24 grid: 19px gives the same 9px cross */
    + '.maha-x:hover,.maha-x:focus-visible,.sheet-head .iconbtn[data-act="close"]:hover,.sheet-head .iconbtn[data-act="close"]:focus-visible,.amen-modal .amx:hover,.amen-modal .amx:focus-visible{background:rgba(217,48,37,.12)!important;color:#d93025}'
    + '.amen-modal .amx{position:absolute!important;top:10px;right:10px}'
    + '@media (max-width:700px){.maha-x,.sheet-head .iconbtn[data-act="close"],.amen-modal .amx{width:36px!important;height:36px!important;flex:0 0 36px!important}.maha-x svg,.amen-modal .amx svg{width:18px!important;height:18px!important}.sheet-head .iconbtn[data-act="close"] svg{width:22px!important;height:22px!important}}'
    /* the sign-in box fields */
    + '.mu-field{position:relative;display:flex;align-items:center;width:100%}'
    + '.mu-field input{width:100%;padding-left:42px!important;padding-right:44px!important}'
    + '.mu-field .mu-ic{position:absolute;left:12px;top:50%;transform:translateY(-50%);display:grid;place-items:center;color:currentColor;opacity:.55;pointer-events:none}'
    + '.mu-eye{all:unset;box-sizing:border-box;position:absolute;right:6px;top:50%;transform:translateY(-50%);width:32px;height:32px;border-radius:8px;display:grid;place-items:center;cursor:pointer;color:currentColor;opacity:.6}'
    + '.mu-eye:hover,.mu-eye:focus-visible{opacity:1;background:rgba(0,0,0,.06)}'
    + '.mu-remember{display:flex;gap:8px;align-items:center;font-size:13px;margin:10px 0 2px;cursor:pointer}.mu-remember input{width:auto!important;min-height:0!important;padding:0!important;margin:0}'
    /* a filled-in username or password keeps the page's own box colour (the browser paints its own pale blue / white). A dark system sets --mu-field-bg and --mu-field-ink. */
    + '.mu-field input:-webkit-autofill,.mu-field input:-webkit-autofill:hover,.mu-field input:-webkit-autofill:focus,.mu-field input:autofill,.au-box input:-webkit-autofill,.au-box input:-webkit-autofill:hover,.au-box input:-webkit-autofill:focus,.au-box input:autofill{-webkit-box-shadow:0 0 0 1000px var(--mu-field-bg,#fff) inset!important;box-shadow:0 0 0 1000px var(--mu-field-bg,#fff) inset!important;-webkit-text-fill-color:var(--mu-field-ink,#1a272f)!important;caret-color:var(--mu-field-ink,#1a272f);transition:background-color 99999s ease-out 0s!important}';
  function css() {
    if (document.getElementById('mahaUiCss')) return;
    var s = document.createElement('style'); s.id = 'mahaUiCss'; s.textContent = CSS; (document.head || document.documentElement).appendChild(s);
  }
  css();

  function wrap(input, icon) {
    if (!input) return null;
    if (input.parentNode && input.parentNode.classList && input.parentNode.classList.contains('mu-field')) return input.parentNode;
    var w = document.createElement('div'); w.className = 'mu-field';
    input.parentNode.insertBefore(w, input);
    var i = document.createElement('span'); i.className = 'mu-ic'; i.setAttribute('aria-hidden', 'true'); i.innerHTML = icon;
    w.appendChild(i); w.appendChild(input);
    return w;
  }
  function enhanceSignIn(form, o) {
    css(); o = o || {};
    var u = form && form.querySelector(o.user || 'input[autocomplete="username"]'), p = form && form.querySelector(o.pass || 'input[type="password"]');
    if (!u || !p) return { remember: function () { return true; } };
    if (!u.name) u.name = 'username';
    if (!p.name) p.name = 'password';
    wrap(u, ICON.user);
    var pw = wrap(p, ICON.key);
    if (pw && !pw.querySelector('.mu-eye')) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'mu-eye'; b.setAttribute('aria-label', 'Show password'); b.title = 'Show password'; b.innerHTML = eye(false);
      b.onclick = function () { var shown = p.type === 'password'; p.type = shown ? 'text' : 'password'; b.innerHTML = eye(shown); b.setAttribute('aria-label', shown ? 'Hide password' : 'Show password'); b.title = shown ? 'Hide password' : 'Show password'; };
      pw.appendChild(b);
    }
    var cb = null;
    if (o.remember) {
      var r = o.remember, lab = document.createElement('label'); lab.className = 'mu-remember';
      cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = r.id || 'muRemember'; cb.checked = r.checked !== false;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + (r.label || 'Remember me')));
      var at = r.before && form.querySelector(r.before);
      if (at) at.parentNode.insertBefore(lab, at); else form.appendChild(lab);
    }
    return { remember: function () { return cb ? cb.checked : true; } };
  }
  /* Remember me keeps only the username in the app. The password is kept (if the person agrees) by the browser's own password manager. */
  function offerSavePassword(user, pass, on) {
    try {
      if (!on || !user || !pass) return;
      if (!window.PasswordCredential || !navigator.credentials || !navigator.credentials.store) return;
      navigator.credentials.store(new window.PasswordCredential({ id: user, password: pass, name: user })).catch(function () {});
    } catch (e) {}
  }
  window.MahaUI = { closeIcon: closeIcon, enhanceSignIn: enhanceSignIn, offerSavePassword: offerSavePassword, icons: { user: ICON.user, key: ICON.key, eye: eye } };
})();
