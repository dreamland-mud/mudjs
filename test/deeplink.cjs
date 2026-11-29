// Regression test for the ?whois= deep link (src/deeplink.js): only a
// character name or @ plus an account id may become a command, the parameter
// leaves the address bar, the command goes out once, and a login redirect
// within ten minutes keeps it. Runs the real module with a fake window. Run
// from the repo root: npm test. Exits 1 on any failure.
const fs = require('fs');
const path = require('path');

function load(file) {
  let src = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
  src = src.replace(/^export \{([^}]*)\};?/m, 'return {$1};');
  return new Function(src)();
}

let failed = 0;
function check(what, got, want) {
  if (got !== want) {
    failed++;
    console.log('FAIL ' + what + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
  }
}

function fakeWindow(href, store) {
  const w = {
    location: { href },
    sessionStorage: {
      data: store || {},
      getItem(k) { return k in this.data ? this.data[k] : null; },
      setItem(k, v) { this.data[k] = String(v); },
      removeItem(k) { delete this.data[k]; },
    },
    history: {
      state: null,
      replaceState(s, t, url) { w.location.href = 'https://dreamland.rocks' + url; },
    },
  };
  return w;
}

const passes = ['Trank', 'trank', 'Ab', 'Abcdefghijklmnop', '@NU3D8Y', '@j83zbp'];
const refused = ['', 'A', 'Abcdefghijklmnopq', 'Trank mark bad', 'Trank;quit', 'Trank\nquit', 'quit\n',
  '@NU3D8', '@NU3D8YX', '@NU3-8Y', 'Транк', 'Trank1', '%20Trank', 'whois Trank', null, undefined, 42];

for (const a of passes) {
  const m = load('deeplink.js');
  check('clean ' + a, m.cleanWhoisArg(a), a);
  const w = fakeWindow('https://dreamland.rocks/play/?src=ds&whois=' + encodeURIComponent(a) + '#x');
  m.readDeepLink(w);
  check('scrubbed ' + a, w.location.href, 'https://dreamland.rocks/play/?src=ds#x');
  check('first take ' + a, m.takeDeepLinkCommand(w), 'whois ' + a);
  check('second take ' + a, m.takeDeepLinkCommand(w), '');
  check('store cleared ' + a, w.sessionStorage.getItem('dl.whois'), null);
}

for (const a of refused) {
  const m = load('deeplink.js');
  check('clean ' + JSON.stringify(a), m.cleanWhoisArg(a), '');
  if (typeof a !== 'string') continue;
  const w = fakeWindow('https://dreamland.rocks/play/?whois=' + encodeURIComponent(a));
  m.readDeepLink(w);
  check('scrubbed ' + JSON.stringify(a), w.location.href, 'https://dreamland.rocks/play/');
  check('take ' + JSON.stringify(a), m.takeDeepLinkCommand(w), '');
  check('nothing kept ' + JSON.stringify(a), w.sessionStorage.getItem('dl.whois'), null);
}

// No parameter: nothing to send.
{
  const m = load('deeplink.js');
  const w = fakeWindow('https://dreamland.rocks/play/');
  m.readDeepLink(w);
  check('no param', m.takeDeepLinkCommand(w), '');
  check('no param href', w.location.href, 'https://dreamland.rocks/play/');
}

// A login redirect: the page comes back without the parameter, the tab kept it.
{
  const store = {};
  const m1 = load('deeplink.js');
  m1.readDeepLink(fakeWindow('https://dreamland.rocks/play/?whois=Trank', store));
  const m2 = load('deeplink.js');
  const w2 = fakeWindow('https://dreamland.rocks/play/', store);
  m2.readDeepLink(w2);
  check('after redirect', m2.takeDeepLinkCommand(w2), 'whois Trank');
  const m3 = load('deeplink.js');
  const w3 = fakeWindow('https://dreamland.rocks/play/', store);
  m3.readDeepLink(w3);
  check('reload after send', m3.takeDeepLinkCommand(w3), '');
}

// A kept link older than ten minutes is dropped, and a planted one is checked again.
{
  const store = { 'dl.whois': JSON.stringify({ arg: 'Trank', at: Date.now() - 11 * 60 * 1000 }) };
  const m = load('deeplink.js');
  const w = fakeWindow('https://dreamland.rocks/play/', store);
  m.readDeepLink(w);
  check('stale', m.takeDeepLinkCommand(w), '');
  check('stale removed', w.sessionStorage.getItem('dl.whois'), null);
  const planted = { 'dl.whois': JSON.stringify({ arg: 'Trank mark bad', at: Date.now() }) };
  const m2 = load('deeplink.js');
  const w2 = fakeWindow('https://dreamland.rocks/play/', planted);
  m2.readDeepLink(w2);
  check('planted', m2.takeDeepLinkCommand(w2), '');
  check('planted removed', w2.sessionStorage.getItem('dl.whois'), null);
}

// peek shows what waits without taking it, and is empty once it went out.
{
  const m = load('deeplink.js');
  const w = fakeWindow('https://dreamland.rocks/play/?whois=Alexsus');
  check('peek before read', m.peekDeepLink(), '');
  m.readDeepLink(w);
  check('peek waiting', m.peekDeepLink(), 'Alexsus');
  check('peek leaves it', m.peekDeepLink(), 'Alexsus');
  check('take after peek', m.takeDeepLinkCommand(w), 'whois Alexsus');
  check('peek after take', m.peekDeepLink(), '');
}

if (failed) {
  console.log(failed + ' deeplink check(s) failed');
  process.exit(1);
}
console.log('deeplink: all checks passed');
