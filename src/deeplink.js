/* A link from an immortal's Discord alert: /play/?whois=Name or
 * /play/?whois=@ACCOUNT (the game's utils/immortals fileLink). Once the
 * character is in the world the client sends `whois <arg>` one time. Only a
 * character name or an account id passes, so a crafted link can never send
 * anything but a whois. The parameter leaves the address bar at once: a
 * reload must not send it again. A login through Discord leaves the page and
 * comes back without it, so the tab's session storage keeps it a few minutes. */
const NAME_RE = /^[A-Za-z]{2,16}$/;
const ACCOUNT_RE = /^@[A-Za-z0-9]{6}$/;
const STORE_KEY = 'dl.whois';
const STORE_MS = 10 * 60 * 1000;

let pending = '';

/** raw if it is a character name or @ plus an account id, else ''. */
function cleanWhoisArg(raw) {
  if (typeof raw !== 'string') return '';
  if (NAME_RE.test(raw) || ACCOUNT_RE.test(raw)) return raw;
  return '';
}

/** Reads ?whois= from win's address and removes it from the address bar, or
 *  picks up the one this tab kept before a login redirect. */
function readDeepLink(win) {
  try {
    const u = new URL(win.location.href);
    if (u.searchParams.has('whois')) {
      pending = cleanWhoisArg(u.searchParams.get('whois'));
      u.searchParams.delete('whois');
      win.history.replaceState(win.history.state, '', u.pathname + u.search + u.hash);
      if (pending) win.sessionStorage.setItem(STORE_KEY, JSON.stringify({ arg: pending, at: Date.now() }));
      return;
    }
    const kept = JSON.parse(win.sessionStorage.getItem(STORE_KEY) || 'null');
    if (kept && Date.now() - kept.at < STORE_MS) pending = cleanWhoisArg(kept.arg);
    if (!pending) win.sessionStorage.removeItem(STORE_KEY);
  } catch (e) {
    /* older browser or blocked storage: the link works without a redirect only */
  }
}

/** The name or @account a link is waiting to open, without taking it: '' when
 *  none. The login screen shows it so a visitor who is not logged in on this
 *  browser knows the link is waiting for them to enter the game. */
function peekDeepLink() {
  return pending;
}

/** The command to send now that the character is in the world, once; '' after.
 *  Called on every prompt: with nothing waiting it touches nothing. */
function takeDeepLinkCommand(win) {
  const arg = pending;
  if (!arg) return '';
  pending = '';
  try {
    win.sessionStorage.removeItem(STORE_KEY);
  } catch (e) {
    /* blocked storage */
  }
  return 'whois ' + arg;
}

export { cleanWhoisArg, readDeepLink, takeDeepLinkCommand, peekDeepLink };
