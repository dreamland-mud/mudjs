// Regression test for trigger and alias folders: what is read from the server's
// blob, what a switched-off folder stops, what goes back to the server, and the
// settings pages drawn from it. Bundles the real modules with esbuild (comes
// with vite) and runs them in jsdom with only the socket stubbed. Run from the
// repo root: npm i --no-save jsdom && npm test. Exits 1 on any failure.
const path = require('path');
const { JSDOM } = require('jsdom');
const esbuild = require('esbuild');

const src = path.join(__dirname, '..', 'src');
const dom = new JSDOM(
  '<!doctype html><body><div id="rpc-events"></div><div class="terminal"></div><div id="app"></div></body>',
  { url: 'https://localhost/' }
);
for (const k of ['window', 'document', 'localStorage', 'NodeFilter', 'HTMLElement', 'Node']) global[k] = k === 'window' ? dom.window : dom.window[k];
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;
global.__sent = [];
global.__rpc = [];

const entry = `
  export { default as $ } from 'jquery';
  export * as triggers from './triggers.js';
  export * as folders from './folders.js';
  export { default as React } from 'react';
  export { act } from 'react-dom/test-utils';
  export { createRoot } from 'react-dom/client';
  export { default as TriggersPage } from './components/settings/TriggersPage.jsx';
  export { default as AliasesPage } from './components/settings/AliasesPage.jsx';
`;
const stub = {
  name: 'stub-socket',
  setup(b) {
    b.onResolve({ filter: /websock(\.js)?$/ }, () => ({ path: 'websock', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export const send = x => __sent.push(x); export const rpccmd = (...a) => { __rpc.push(a); return true; }; export const ws = {};',
    }));
  },
};

let failed = 0;
const check = (what, ok) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + what);
  if (!ok) failed++;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const b64 = o => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');
const unb64 = s => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));

(async () => {
  const out = await esbuild.build({
    stdin: { contents: entry, resolveDir: src, loader: 'js' },
    bundle: true, write: false, format: 'cjs', platform: 'browser', plugins: [stub],
    loader: { '.png': 'dataurl', '.svg': 'dataurl', '.css': 'empty' }, define: { 'import.meta.env': '{}' }, logLevel: 'error',
  });
  const mod = { exports: {} };
  new Function('module', 'exports', out.outputFiles[0].text)(mod, mod.exports);
  const { $, triggers: T, folders: F, React, act, createRoot, TriggersPage, AliasesPage } = mod.exports;
  await wait(20);

  const say = text => {
    const el = document.createElement('div');
    el.textContent = text;
    T.applyTriggers(el);
  };
  const lastPut = () => {
    const puts = __rpc.filter(r => r[0] === 'triggers_put' && r[1] === 'char');
    return puts.length ? unb64(puts[puts.length - 1][2]) : null;
  };
  const load = char => $('#rpc-events').trigger('rpc-triggers_data', [{ account: false, char: { b64: b64(char) }, acct: { b64: '' } }]);
  const list = [
    { id: 'a', pattern: 'you are hungry', on: true, cmd: 'eat bread' },
    { id: 'b', pattern: 'you are poisoned', on: true, cmd: 'quaff', folder: 'Лечение' },
    { id: 'c', pattern: 'you are blind', on: false, cmd: 'pray', folder: 'Лечение' },
  ];

  load({ v: 1, list });
  say('you are poisoned');
  check('a trigger in a folder fires', __sent.join() === 'quaff');

  T.setFolderOn('char', 'Лечение', false);
  __sent.length = 0;
  say('you are poisoned');
  say('you are hungry');
  check('a switched-off folder is silent, loose triggers still fire', __sent.join() === 'eat bread');

  T.setAliasFolder('kk', 'Бой');
  await wait(1400);
  const saved = lastPut();
  check('saved blob keeps list, off and alias folders', saved && saved.list.length === 3 && saved.off.join() === 'Лечение' && saved.aliasFolders.kk === 'Бой');

  load(saved);
  __sent.length = 0;
  say('you are poisoned');
  check('the folder is still off after a reload', __sent.length === 0);
  T.setFolderOn('char', 'Лечение', true);
  say('you are poisoned');
  say('you are blind');
  check('back on: each trigger keeps its own switch', __sent.join() === 'quaff');

  T.setFolderOn('char', 'Лечение', false);
  T.setTriggerList('char', T.getTriggers().char.filter(x => !x.folder));
  check('an emptied folder leaves no off mark', T.getTriggers().off.char.length === 0);
  T.setAliasFolder('zz', 'Бой', 'kk');
  check('a renamed alias takes its folder along', JSON.stringify(T.getTriggers().aliasFolders) === '{"zz":"Бой"}');
  T.setTriggerList('char', []);
  await wait(1400);
  check('alias folders survive an empty trigger list', lastPut() && lastPut().aliasFolders.zz === 'Бой');

  load({ v: 1, list: [{ id: 'x', pattern: 'old blob', on: true, cmd: 'ok' }] });
  __sent.length = 0;
  say('old blob');
  check('a blob from before folders still works', __sent.join() === 'ok');
  check('names join by case, spaces trimmed', F.cleanFolder('  лечение ', ['Лечение']) === 'Лечение' && F.cleanFolder(' ', ['A']) === '');

  // The pages.
  load({ v: 1, list, off: ['Лечение'], aliasFolders: { kk: 'Бой' } });
  $('#rpc-events').trigger('rpc-aliases_char', [{ max: 10, aliases: [['kk', 'kick'], ['constructor', 'x']] }]);
  const app = document.getElementById('app');
  const root = createRoot(app);
  await act(async () => root.render(React.createElement(TriggersPage, { lang: 'en' })));
  const head = () => app.querySelector('.fold-name');
  check('triggers page: one folder, marked off, two rows inside', head() && /Лечение/.test(head().textContent) && app.querySelectorAll('.fold .ab-item').length === 2 && app.querySelector('.fold-off'));
  const sw = app.querySelector('.fold-head [role=switch]');
  check('folder switch is named and off', sw.getAttribute('aria-checked') === 'false' && /Лечение/.test(sw.getAttribute('aria-label')));
  await act(async () => sw.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  check('clicking it turns the folder on', T.getTriggers().off.char.length === 0 && !app.querySelector('.fold-off'));
  await act(async () => head().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  check('the heading closes the folder', head().getAttribute('aria-expanded') === 'false' && app.querySelectorAll('.fold .ab-item').length === 0);
  await act(async () => root.render(React.createElement(AliasesPage, { lang: 'en' })));
  check('aliases page: kk in its folder, a name like constructor is loose', app.querySelectorAll('.fold .ab-item').length === 1 && /constructor/.test(app.querySelector('.ab-list').textContent));
  const flips = () => app.querySelector('.fold-name').getAttribute('aria-expanded');
  const press = () => act(async () => app.querySelector('.fold-name').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  const setItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = () => {
    throw new Error('blocked');
  };
  await press();
  const shut = flips();
  await press();
  dom.window.Storage.prototype.setItem = setItem;
  check('a folder reopens when the browser refuses storage', shut === 'false' && flips() === 'true');
  const seed = JSON.stringify(['other-list/Heal']);
  dom.window.localStorage.setItem('settingsFoldersClosed', seed);
  await press();
  const stored = JSON.parse(dom.window.localStorage.getItem('settingsFoldersClosed'));
  check('closing a folder keeps the other list\'s marks', stored.length === 2 && stored.includes('other-list/Heal'));
  await press();
  check('the heading names what it counts', /, entries: 1$/.test(app.querySelector('.fold-name').getAttribute('aria-label')));
  await act(async () => $('#rpc-events').trigger('rpc-triggers_saved', [{ scope: 'char', ok: false, reason: 'too_big' }]));
  check('a failed folder save shows on the aliases page', /Folder: Could not save/.test(app.textContent));
  await act(async () => root.unmount());

  // Folders follow aliases changed by typed commands.
  const aliases = names => $('#rpc-events').trigger('rpc-aliases_char', [{ max: 10, aliases: names.map(n => [n, 'x']) }]);
  const kept = () => Object.keys(T.getTriggers().aliasFolders).sort().join();
  $('#rpc-events').trigger('rpc-version');
  aliases(['a', 'b']);
  load({ v: 1, list: [], aliasFolders: { a: 'F', b: 'F', old: 'F' } });
  check('first list drops folders of aliases deleted elsewhere', kept() === 'a,b');
  T.setAliasFolder('c', 'F', 'b');
  aliases(['a']);
  check('a rename in progress keeps its new folder', kept() === 'a,c');
  aliases(['a', 'c']);
  aliases(['c']);
  check('unalias in the game drops the folder', kept() === 'c');
  load({ v: 1, list: [{ id: 'q', pattern: 'p', on: true, cmd: 'x', folder: 7 }], off: ['ghost'] });
  check('damaged folder data is dropped', !T.getTriggers().char[0].folder && T.getTriggers().off.char.length === 0);
  load({ v: 1, list, off: ['Лечение'] });
  check('#action sees a folder that is off', !T.triggerOn(list[1], 'char') && T.triggerOn(list[0], 'char'));

  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
