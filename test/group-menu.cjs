// Regression test for link groups, "<m g='label'>[cmd=...] [cmd=...]</m>":
// the server wraps nonce-checked links in a dropdown. Player text can open an
// <m> tag too, so a group must only ever hold links that passed the nonce
// check, and anything else must leave the tag's content on screen as it came.
//
// Runs the real manip.js (colorParseAndReplace, manipParseAndReplace, click
// handlers) in jsdom with websock/input/i18n/walk stubbed. Run from the repo
// root: npm i --no-save jsdom && npm test. Exits 1 on any failure.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><body><div id="term"></div></body>', { runScripts: 'dangerously' });
global.window = dom.window;
global.document = dom.window.document;
const jq = require('jquery');
const $ = jq.fn ? jq : jq(dom.window);

const NONCE = 'K7QW2M9P';
const sent = [];
const echoed = [];
const filled = [];

// Load an ES module's body as a function of its imports.
function load(file, deps) {
  let src = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
  src = src.replace(/^import [^;]*;$/gm, '');
  src = src.replace(/^export default \{([^}]*)\};?/m, 'return {$1};');
  src = src.replace(/^export \{([^}]*)\};?/m, 'return {$1};');
  const names = Object.keys(deps);
  return new Function(...names, src)(...names.map(n => deps[n]));
}

const placeholders = load('placeholders.js', {});
const manip = load('manip.js', {
  $,
  send: s => sent.push(s),
  ws: { nonce: NONCE },
  echo: s => echoed.push(s),
  t: k => k,
  replacePlaceholders: placeholders.replacePlaceholders,
  fillInput: a => filled.push(a),
});

// What the server does to player text (mudtags.cpp html_escape).
const player = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cmd = (c, see, n) => `[cmd=${c},see=${see},nonce=${n || NONCE}]`;
const fill = (c, see) => `[fill=${c},see=${see},nonce=${NONCE}]`;
const group = (g, body) => `<m g="${g}">${body}</m>`;
const four = ['trusted', 'unknown', 'suspicious', 'bad'].map(l => ' [' + cmd('whois Trank mark ' + l, l) + ']').join('');

function render(serverHtml) {
  sent.length = 0;
  echoed.length = 0;
  filled.length = 0;
  const span = $('<span/>');
  span.html(serverHtml);
  manip.colorParseAndReplace(span);
  manip.manipParseAndReplace(span);
  $('#term').empty().append(span);
  const el = span[0];
  return {
    el,
    toggles: [...el.querySelectorAll('.dropdown-toggle')].map(a => a.textContent),
    items: [...el.querySelectorAll('.dropdown-menu .dropdown-item')].map(a => a.getAttribute('data-action')),
    text: el.textContent,
  };
}

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name.padEnd(28) + (detail ? ' ' + detail : ''));
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const marks = ['trusted', 'unknown', 'suspicious', 'bad'].map(l => 'whois Trank mark ' + l);

// After manip.js's own ready handler has bound the click handlers.
$(function () {
  // The server's own group: four links become a dropdown, clicks echo + send.
  let r = render(`<c c="fgby">SUSPICIOUS</c>  Multing.   ${group('mark', four)} [${fill('whois Trank note ', '+ note')}]`);
  check('group_server', same(r.toggles, ['mark']) && same(r.items, marks), JSON.stringify(r));
  r.el.querySelector('.dropdown-menu .dropdown-item').click();
  check('group_click_sends', same(sent, [marks[0]]) && echoed.length === 1, JSON.stringify({ sent, echoed }));
  const fillLink = [...r.el.querySelectorAll('.manip-fill')].filter(a => !a.closest('.dropdown-menu'));
  sent.length = 0;
  fillLink[0].click();
  check('fill_outside_group', same(filled, ['whois Trank note ']) && sent.length === 0, JSON.stringify({ filled, sent }));

  // A group inside a colour span still works.
  r = render(`<c c="fgdw">${group('mark', four)}</c>`);
  check('group_in_colour', same(r.items, marks), JSON.stringify(r.items));

  // The server's real shape: colour closed before the tag, reopened inside.
  r = render(`<c c='fgby'>SUSPICIOUS</c><c c='fgdw'>  Multing.   </c><m g="mark"><c c='fgdw'>${four}</c></m><c c='fgdw'> [${fill('whois Trank note ', '+ note')}]</c>`);
  check('group_server_colours', same(r.toggles, ['mark']) && same(r.items, marks), JSON.stringify(r.items));

  // A fill link inside a group stays a fill.
  r = render(group('why', ` [${fill('whois Trank mark bad ', 'own words')}]`));
  r.el.querySelector('.dropdown-menu .dropdown-item').click();
  check('group_fill_entry', same(filled, ['whois Trank mark bad ']) && sent.length === 0, JSON.stringify({ filled, sent }));

  // A player look link inside a group: no group, everything stays visible.
  r = render(group('mark', ' ' + player('[look=north,see=north]') + four));
  check('group_player_look', r.toggles.length === 0 && r.items.length === 0 && r.text.includes('north'), JSON.stringify(r));

  // <hc> inside a group never becomes an entry.
  r = render(group('mark', '<hc>quit</hc>' + four));
  check('group_hc', r.toggles.length === 0 && !r.items.includes('quit'), JSON.stringify(r));

  // A link with the wrong nonce (forged): no group, label as text.
  r = render(group('x', ' [' + cmd('quit', 'Trank', 'AAAAAAAA') + ']'));
  check('group_wrong_nonce', r.toggles.length === 0 && r.items.length === 0, JSON.stringify(r));

  // An unclosed group swallows the rest of the chunk: the text must stay.
  r = render(`Vasya ${group('x', '')}`.replace('</m>', '') + '<br>Petya the Brave<br>Olga ' + four);
  check('group_unclosed', r.toggles.length === 0 && r.text.includes('Petya the Brave'), JSON.stringify(r.text));

  // A group with no links at all: dropped, text kept.
  r = render(group('x', 'hello'));
  check('group_text_only', r.toggles.length === 0 && r.text.includes('hello'), JSON.stringify(r));

  // A group holding an item menu tag: refused, the inner menu still renders.
  r = render(group('x', '<m i="123" c="look $">sword</m>' + four));
  check('group_nested_m', !r.toggles.includes('x') && r.text.includes('sword'), JSON.stringify(r));

  // Markup in g stays text.
  r = render(group('&lt;img src=x onerror=alert(1)&gt;', four));
  const handlers = [...r.el.querySelectorAll('*')].filter(e => [...e.attributes].some(a => /^on/i.test(a.name))).length;
  check('group_label_text', handlers === 0 && r.el.querySelectorAll('img').length === 0, JSON.stringify(r.toggles));

  // A player colour span that tries to look like a link class: refused.
  r = render(group('x', '<c c="manip-nonce">fake</c>' + four));
  check('group_colour_class', r.toggles.length === 0, JSON.stringify(r));

  // The old item menu is unchanged.
  r = render('<m i="123" c="look $,wear $">sword</m>');
  check('item_menu', same(r.toggles, ['sword']) && same(r.items, ['look 123', 'wear 123']), JSON.stringify(r));

  // <r>: the server lets '<r ' through unescaped inside {Iw, and nothing
  // renders it. A title that got one past the filter must lose the tag and
  // its handlers, and keep its text.
  const handlerCount = el => [...el.querySelectorAll('*')].filter(e => [...e.attributes].some(a => /^on/i.test(a.name))).length;
  const hover = el => el.querySelectorAll('*').forEach(e => e.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true })));
  r = render(`Vasya <r onmouseover="window.PWNED=1" tabindex=0 autofocus onfocus="window.PWNED=2">the Brave</r> is here.`);
  hover(r.el);
  check('r_tag_dropped', r.el.querySelectorAll('r').length === 0 && handlerCount(r.el) === 0 && r.text === 'Vasya the Brave is here.', JSON.stringify(r.text));

  // Nested, and inside an item menu: every <r> goes, the menu still works.
  r = render('<r onclick="window.PWNED=3"><r onmouseover="window.PWNED=4">x</r></r> <m i="123" c="look $"><r onmouseover="window.PWNED=5">sword</r></m>');
  hover(r.el);
  check('r_tag_nested', r.el.querySelectorAll('r').length === 0 && handlerCount(r.el) === 0 && same(r.items, ['look 123']), JSON.stringify(r));

  // A pocket name inside an item menu, the wire shape of 'look in rack':
  // the server turns < and > into entities, and the browser turns them back
  // inside the c attribute. The menu entry must show it as text.
  const evil = '&lt;img src=x onerror=window.PWNED=6&gt;';
  r = render(`<m c="look in $:${evil},get all $:${evil}," i="123">${evil}</m>`);
  check('pocket_label_text', r.el.querySelectorAll('img').length === 0 && handlerCount(r.el) === 0
    && same(r.items, ['look in 123:<img src=x onerror=window.PWNED=6>', 'get all 123:<img src=x onerror=window.PWNED=6>'])
    && [...r.el.querySelectorAll('.dropdown-menu .dropdown-item')].every(a => a.textContent.includes('<img')), JSON.stringify(r));

  // The local (l) commands go through the same entry builder.
  r = render(`<m l="look in $:${evil}," i="123">box</m>`);
  check('pocket_local_text', r.el.querySelectorAll('img').length === 0 && handlerCount(r.el) === 0, JSON.stringify(r));

  // A help link label is text too.
  r = render('<hh>&lt;img src=x onerror=window.PWNED=7&gt;</hh>');
  check('help_label_text', r.el.querySelectorAll('img').length === 0 && handlerCount(r.el) === 0 && r.text.includes('<img'), JSON.stringify(r.text));

  // The chat panel paints colour only, no menus: it unwraps <r> and <m>
  // with the same helper the terminal uses for <r>.
  try {
    const chat = $('<span/>');
    chat.html('<c c="fgbw">Vasya</c> says <r onmouseover="window.PWNED=8">hi</r> <m i="1" c="look $" onmouseover="window.PWNED=9">sword</m>');
    manip.colorParseAndReplace(chat);
    manip.unwrapTags(chat, 'r, m');
    $('#term').empty().append(chat);
    hover(chat[0]);
    check('chat_unwrap', chat[0].querySelectorAll('r, m').length === 0 && handlerCount(chat[0]) === 0 && chat[0].textContent === 'Vasya says hi sword', JSON.stringify(chat[0].textContent));
  } catch (e) {
    check('chat_unwrap', false, e.message);
  }

  check('no script ran', dom.window.PWNED === undefined);
  process.exit(failed ? 1 : 0);
});
