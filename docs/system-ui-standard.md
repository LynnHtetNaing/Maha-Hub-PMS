# Maha system interface standard (every system, today and later)

One look for every Maha system: Maha PMS, Console, Booking Engine, CRM, and each system added later.

Shared file: `brand/maha/maha-ui.js` (load it in the page with `<script src="/brand/maha/maha-ui.js"></script>`, and list it in `sw.js` ASSETS).

## Sign-in box
- Username box: person icon. Password box: key icon.
- Eye on the password box: crossed-out eye while the password is hidden, open eye while it is shown.
- "Remember me": the app keeps only the username (and the Property ID where the system has one). It never keeps the password.
- After the sign-in has fully worked (including the emailed-code step, if the system has one) and Remember me is ticked, the page asks the browser's own
  password manager to save the password: `MahaUI.offerSavePassword(user, pass, rememberTicked)`. The person decides.
- A new system's sign-in form calls `MahaUI.enhanceSignIn(form, {user:'#id', pass:'#id', remember:{label:'Remember me', checked:true, before:'#errorLine'}})`.
- The Maha PMS and Console sign-in box (`ecosystem/index.html`) draws the same icons itself and follows the same rules (one box for every hotel system and the Console).

- A username or password filled in by the browser keeps the box colour of the page (no pale blue / white box). A dark system sets `--mu-field-bg` and `--mu-field-ink` for its fields; `maha-ui.js` does the rest.

## Close button (pop-ups, alerts, warning pages)
- 30px round, a thin 16px cross (36px on a phone so a finger can hit it). Colours follow the page.
- A new system gives its close buttons the class `maha-x` and the cross from `MahaUI.closeIcon()`.
- In the PMS the pop-up box, booking confirmation, Authenticator card and Subscription warning page use the same size (`xIcon()` in `ecosystem/index.html`).

## Tests
`tests/sync/remember-me-test.js`, `tests/sync/close-button-test.js` and `tests/sync/maha-ui-test.js` keep these rules in place.
