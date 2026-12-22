import React, { useEffect, useMemo, useRef, useState } from 'react';
import { inertAround } from '../../modal';
import $ from 'jquery';
import { t, getLang } from '../../i18n.js';
import { send } from '../../websock.js';
import { LANGS } from '../../accountStrings.js';
import useConfig from './useConfig.js';
import SettingsPage from './SettingsPage.jsx';
import ScriptPage from './ScriptPage.jsx';
import AccountPage from './AccountPage.jsx';
import AutobuffPage from './AutobuffPage.jsx';
import TriggersPage from './TriggersPage.jsx';
import SoundPage from './SoundPage.jsx';
import AccessPage from './AccessPage.jsx';
import MotionPage from './MotionPage.jsx';
import ConnectionPage from './ConnectionPage.jsx';
import SystemActionsPage from './SystemActionsPage.jsx';
import ToolsPage from './ToolsPage.jsx';
import AliasesPage from './AliasesPage.jsx';
import MacrosPage from './MacrosPage.jsx';
import {
  autobuffServer,
  watchAutobuff,
  requestAutobuffList,
  legacyAutobuffLines,
} from '../sysCommands/autobuff.js';
import { saveScript, getScriptSync, watchScriptSync } from '../../settings.js';
import { announceSheet, onOtherSheet } from '../../sheets.js';
import {
  buildTree,
  filterTree,
  findPage,
  firstPage,
  spell,
  SCRIPT_PAGE,
  ACCOUNT_PAGE,
  AUTOBUFF_PAGE,
  TRIGGERS_PAGE,
  SOUND_PAGE,
  ACCESS_PAGE,
  MOTION_PAGE,
  CONNECTION_PAGE,
  SYSACTIONS_PAGE,
  TOOLS_PAGE,
  ALIASES_PAGE,
  MACROS_PAGE,
} from './schema.js';
import '../dsMenu.css';
import './settings.css';
import './settings-parchment.css';

// The settings window: a sheet that slides in from the right edge, with a tree
// of pages on one side, the page itself on the other, and a footer that belongs
// to the page -- the command that was just sent for the game's settings,
// Close/Save for the script.
//
// The sheet is in the document from the start and only ever moves: open and
// closed are one piece of state, from which a class follows, and the transform
// lives in the stylesheet. Written the other way -- a style string built at
// render time -- the browser has nothing to transition from on the first paint
// and the panel appears only on the second click.
//
// Which way the inside is laid out follows the WIDTH OF THE SHEET, not of the
// window: below 560px the tree becomes a drill-down. The sheet is the only
// thing that changes size here, so the window is the wrong thing to ask.
const NARROW = 560;

// The sheet can be dragged wider or narrower by its left edge, and remembers
// how wide the player left it. Never narrower than this, or the settings stop
// fitting at all; never wider than the window, which the stylesheet enforces
// with min(..., 100vw) so a stored width larger than today's window simply does
// not apply -- and still stands when the window grows back.
const MIN_WIDTH = 380;
// Never wider than this either: on a wide monitor a stretched sheet spreads a
// row's toggle and its sliders so far apart the eye loses the row.
const MAX_WIDTH = 760;
const DEFAULT_WIDTH = 620;
const clampWidth = w => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w));
const WIDTH_KEY = 'mudjs.settings.width';

function storedWidth() {
  try {
    const saved = parseInt(localStorage.getItem(WIDTH_KEY), 10);
    return Number.isFinite(saved) ? clampWidth(saved) : DEFAULT_WIDTH;
  } catch (e) {
    return DEFAULT_WIDTH; // storage disabled -- the default is no worse
  }
}

export default function SettingsDialog() {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState(getLang());
  const [pageKey, setPageKey] = useState(null);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState({});
  const [inPage, setInPage] = useState(false);
  const [scriptSeen, setScriptSeen] = useState(false);
  // Where the script is kept: the account, this browser only, or a failed copy.
  const [scriptSync, setScriptSync] = useState(getScriptSync);
  useEffect(() => watchScriptSync(setScriptSync), []);
  const [narrow, setNarrow] = useState(false);
  const [width, setWidth] = useState(storedWidth);
  // Dragging the edge belongs to a mouse and a window that has room to spare;
  // on a phone the sheet is the whole screen and there is nothing to drag.
  const [resizable, setResizable] = useState(() => window.innerWidth > NARROW);
  // How far the finger has pushed the sheet to the right, while it is pushing.
  const [pushed, setPushed] = useState(0);
  const pushedBy = useRef(0);

  const sheet = useRef(null);
  const cfgSegRef = useRef(null);       // language segmented-control track
  const cfgSegIndRef = useRef(null);    // its sliding gold-gem indicator
  const { schema, values, support, set, pending, refused, heard } = useConfig(open, lang);

  // The character's autobuff list, asked for afresh every time the window
  // opens: a level or a practice since last time changes what is on it.
  const [autobuff, setAutobuff] = useState(() => autobuffServer());
  useEffect(() => watchAutobuff(setAutobuff), []);
  useEffect(() => {
    if (open) requestAutobuffList();
  }, [open]);
  const autobuffShown =
    !!autobuff &&
    ((autobuff.spells || []).length > 1 ||
      (autobuff.custom || []).length > 0 ||
      legacyAutobuffLines().length > 0);

  // The gear over the terminal is the only way in; everything else here closes.
  useEffect(() => {
    // settings:open with a page key opens on that page (the Tools page for
    // Alt+Shift+T and #tools).
    const onOpen = (e, key) => {
      setOpen(true);
      if (typeof key === 'string' && key) {
        setPageKey(key);
        setInPage(true);
      }
    };
    const onClose = () => setOpen(false);
    const onPrompt = (e, b) => {
      if (b && b.lang) setLang(b.lang);
    };

    $(document).on('settings:open', onOpen);
    $(document).on('settings:close', onClose);
    $('#rpc-events').on('rpc-prompt', onPrompt);

    return () => {
      $(document).off('settings:open', onOpen);
      $(document).off('settings:close', onClose);
      $('#rpc-events').off('rpc-prompt', onPrompt);
    };
  }, []);

  useEffect(() => {
    const onResize = () => setResizable(window.innerWidth > NARROW);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // The sheet measures itself: its width is what the layout below depends on.
  useEffect(() => {
    const node = sheet.current;
    if (!node || typeof ResizeObserver !== 'function') return undefined;

    const watch = new ResizeObserver(entries => {
      for (const entry of entries) setNarrow(entry.contentRect.width < NARROW);
    });

    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  // While the sheet is over the game: the page behind does not scroll, and what
  // is typed here is not dragged into the game's command line (cmdinput.jsx
  // stands aside for body.settings-open). Escape closes, as everywhere else.
  // One sheet at a time: this one opening sends the others away, and it steps
  // aside when another opens.
  useEffect(() => onOtherSheet('settings', () => setOpen(false)), []);

  useEffect(() => {
    if (open) announceSheet('settings');
  }, [open]);

  useEffect(() => {
    document.body.classList.toggle('settings-open', open);
    if (!open) return undefined;

    const onKey = e => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // Focus goes into the sheet while it is open and comes back to the game's
  // command line when it closes -- the player was typing there a moment ago.
  // What had the focus when Settings opened (the command line, the output
  // review, a link): it gets the focus back on close, as with the help sheet.
  const returnTo = useRef(null);
  useEffect(() => {
    if (open) {
      const was = document.activeElement;
      returnTo.current = was && was !== document.body ? was : null;
      // Onto the title, not the sheet: VoiceOver on an iPhone takes a focused
      // container for one single element and never goes inside it.
      const node = sheet.current;
      const title = node && node.querySelector('.cfg-head-title');
      if (title) title.focus({ preventScroll: true });
      else if (node) node.focus({ preventScroll: true });
      // A modal window: the page behind is out of reach while it is open, so
      // swiping past the end does not wander into the game.
      return node ? inertAround(node) : undefined;
    }

    const back = returnTo.current;
    returnTo.current = null;
    if (back && document.contains(back) && !back.closest('[inert]')) return back.focus({ preventScroll: true });
    const input = document.getElementById('inputBox');
    if (input) input.focus({ preventScroll: true });
  }, [open]);

  // Slide the language segmented-control indicator under the active language. Positioned
  // from layout on language change, on open, when the sheet flips narrow/wide (the row
  // remounts), after fonts settle, and on resize -- the same technique as the DS control.
  useEffect(() => {
    const place = () => {
      const seg = cfgSegRef.current, ind = cfgSegIndRef.current;
      if (!seg || !ind) return;
      const act = seg.querySelector('[aria-selected="true"]');
      if (!act) return;
      ind.style.transform = 'translateX(' + act.offsetLeft + 'px)';
      ind.style.width = act.offsetWidth + 'px';
    };
    place();
    let cancelled = false;
    const fonts = document.fonts;
    if (fonts && fonts.ready) fonts.ready.then(() => { if (!cancelled) place(); });
    if (fonts && fonts.addEventListener) fonts.addEventListener('loadingdone', place);
    window.addEventListener('resize', place);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', place);
      if (fonts && fonts.removeEventListener) fonts.removeEventListener('loadingdone', place);
    };
  }, [lang, open, narrow]);

  // Swiping the sheet away, left to right, on a narrow screen -- where the cross
  // in the corner is a long reach for a thumb. The sheet follows the finger, so
  // it is plain what the gesture is doing, and snaps back if it was not enough.
  //
  // The listeners are attached by hand rather than through React: only a
  // gesture that starts on empty space counts, and deciding that needs the
  // element the touch actually landed on.
  useEffect(() => {
    const node = sheet.current;
    if (!node || !narrow || !open) return undefined;

    const CONTROLS =
      'input, button, select, textarea, a, [role="separator"], .cfg-script-editor, .monaco-editor';
    let from = null;
    let along = null;

    const start = e => {
      if (e.touches.length !== 1) return;
      if (e.target.closest && e.target.closest(CONTROLS)) return;

      from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      along = null;
    };

    const move = e => {
      if (!from) return;

      const dx = e.touches[0].clientX - from.x;
      const dy = e.touches[0].clientY - from.y;

      // Which way this gesture goes is decided once, by whichever axis moved
      // first: a swipe that started as a scroll stays a scroll.
      if (along === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        along = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }

      if (along === 'x') {
        // Ours, not the browser's: a swipe to the right near the left edge is
        // otherwise taken as 'go back' and the game page is left behind.
        if (e.cancelable) e.preventDefault();

        pushedBy.current = Math.max(0, dx);
        setPushed(pushedBy.current);
      }
    };

    const end = () => {
      if (along === 'x') {
        const enough = Math.min(90, node.getBoundingClientRect().width * 0.25);
        if (pushedBy.current >= enough) setOpen(false);

        pushedBy.current = 0;
        setPushed(0);
      }

      from = null;
      along = null;
    };

    node.addEventListener('touchstart', start, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', end);

    return () => {
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', end);
      pushedBy.current = 0;
      setPushed(0);
    };
  }, [narrow, open]);

  // Widening by the left edge. The width is kept in a custom property rather
  // than in a style of its own, so the stylesheet can still cap it at the width
  // of the window.
  const startDrag = event => {
    event.preventDefault();
    document.body.classList.add('cfg-resizing');

    const move = e => {
      const from = e.touches ? e.touches[0].clientX : e.clientX;
      setWidth(clampWidth(Math.round(window.innerWidth - from)));
    };

    const stop = () => {
      document.body.classList.remove('cfg-resizing');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', stop);

      setWidth(was => {
        try {
          localStorage.setItem(WIDTH_KEY, String(was));
        } catch (e) {
          /* storage disabled: the width lives for this session only */
        }
        return was;
      });
    };

    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
    window.addEventListener('touchmove', move);
    window.addEventListener('touchend', stop);
  };

  // The same by keyboard, for whoever reaches the handle by Tab.
  const nudge = event => {
    const step = event.shiftKey ? 64 : 16;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setWidth(was => {
        const next = clampWidth(
          was + (event.key === 'ArrowLeft' ? step : -step)
        );
        try {
          localStorage.setItem(WIDTH_KEY, String(next));
        } catch (e) {
          /* storage disabled */
        }
        return next;
      });
    }
  };

  // Tab walks the sheet and stays in it.
  const onKeyDown = e => {
    if (e.key !== 'Tab') return;

    const node = sheet.current;
    if (!node) return;

    const stops = [...node.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
    )].filter(one => one.offsetParent !== null);

    if (!stops.length) return;

    const first = stops[0];
    const last = stops[stops.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const needle = query.trim().toLowerCase();
  const tree = useMemo(
    () => buildTree(schema, support, lang, autobuffShown),
    [schema, support, lang, autobuffShown]
  );
  const shown = useMemo(() => filterTree(tree, needle), [tree, needle]);

  // The page in hand: the one chosen, as long as the search still has it.
  // Where the window lands when nothing is chosen. The account now stands first
  // in the tree, but landing on it would hide the settings behind a click: this
  // is the settings window, and it opens on settings. The client's own sections
  // -- the account and the script -- are stepped over for that one purpose.
  const landing = firstPage(shown.filter(one => one.key !== 'account' && one.key !== 'ext'))
    || firstPage(shown);

  const page = findPage(shown, pageKey) || (needle ? landing : findPage(tree, pageKey));
  const current = page || (narrow ? null : landing);
  const isScript = !!current && current.key === SCRIPT_PAGE;
  const syncText = {
    saving: t('cfg.script.saving', lang),
    saved: t('cfg.script.saved', lang),
    restored: t('cfg.script.restored', lang),
    pending: t('cfg.script.pending', lang),
    local: t('cfg.script.local', lang),
    error:
      scriptSync.reason === 'too_big'
        ? t('cfg.script.too_big', lang)
        : t('cfg.script.error', lang),
  }[scriptSync.state];
  const isAccount = !!current && current.key === ACCOUNT_PAGE;
  const isAutobuff = !!current && current.key === AUTOBUFF_PAGE;
  const isTriggers = !!current && current.key === TRIGGERS_PAGE;
  const isSound = !!current && current.key === SOUND_PAGE;
  const isAccess = !!current && current.key === ACCESS_PAGE;
  const isMotion = !!current && current.key === MOTION_PAGE;
  const isConnection = !!current && current.key === CONNECTION_PAGE;
  const isSysActions = !!current && current.key === SYSACTIONS_PAGE;
  const isTools = !!current && current.key === TOOLS_PAGE;
  const isAliases = !!current && current.key === ALIASES_PAGE;
  const isMacros = !!current && current.key === MACROS_PAGE;
  // The Download log used to sit in a footer strip of its own. It belongs to the
  // terminal page now (server key 'terminal' -- "Display and terminal"), where
  // the output buffer it saves is set. The id stays 'logs-button' so main.js's
  // delegated click handler still finds it after the footer is gone.
  const downloadTail = (!!current && current.key === 'terminal') ? (
    <div className="cfg-page-tail">
      <button
        type="button"
        id="logs-button"
        className="cfg-log-download"
        aria-label={t('cfg.log.download', lang)}
      >
        <i className="fa fa-download" aria-hidden="true" />
        <span>{t('cfg.log.download', lang)}</span>
      </button>
    </div>
  ) : null;
  // Searching does not walk into a page of its own accord: on a narrow sheet
  // the box lives in the list, and jumping to a page at the first letter typed
  // takes it off the screen with the text still in it.
  const onPage = !narrow || inPage;

  // The script page can also become the page in hand without being clicked --
  // through the search, or as the only thing left in the tree -- and its editor
  // has to exist by then.
  useEffect(() => {
    if (isScript) setScriptSeen(true);
  }, [isScript]);

  const choose = key => {
    setPageKey(key);
    setInPage(true);
  };

  const change = (option, value, spelled) =>
    set(option.key, value, spell(schema, option, spelled));

  const search = (
    <div className="cfg-search-wrap">
      <input
        type="text"
        className="cfg-search"
        aria-label={t('cfg.search', lang)}
        value={query}
        placeholder={t('cfg.search', lang)}
        onChange={e => setQuery(e.target.value)}
      />
      {query ? (
        <button
          type="button"
          className="cfg-search-clear"
          aria-label={t('cfg.clear', lang)}
          onClick={() => setQuery('')}
        >
          ✕
        </button>
      ) : null}
    </div>
  );

  // Language switch: the game's, not just the chrome's. Flip the server-side
  // display language, then re-look so the room comes back in it at once; the next
  // prompt carries the new b.lang and re-skins the UI (and this row's active flag).
  const pickLang = code => {
    if (code === lang) return;
    send('config lang ' + code);
    setTimeout(() => send('look'), 120);
  };

  const langRow = (
    <div className="cfg-langs">
      <div className="cfg-seg" role="tablist" aria-label={t('cfg.lang', lang)} ref={cfgSegRef}>
        <span className="cfg-seg__ind" aria-hidden="true" ref={cfgSegIndRef} />
        {LANGS.map(l => (
          <button
            key={l.code}
            type="button"
            role="tab"
            aria-selected={lang === l.code}
            className="cfg-seg__btn"
            onClick={() => pickLang(l.code)}
          >
            {l.code.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );

  // The account section is not an accordion branch like the rest: it is lifted
  // out here and pinned as a single flat tab at the head of the tree, directly
  // under the search box. It is about who is playing rather than about how the
  // game behaves, and it is the one page a player comes here for without having
  // to look for it -- so it stands where the eye lands, above the settings.
  const accountSection = shown.find(one => one.key === ACCOUNT_PAGE);
  const accountLeaf = accountSection ? accountSection.pages[0] : null;

  const accountTab = accountLeaf ? (
    <div className="cfg-tree-head ds-menu">
      <button
        type="button"
        className={
          current && accountLeaf.key === current.key
            ? 'ds-menu__item cfg-tab is-on'
            : 'ds-menu__item cfg-tab'
        }
        aria-current={current && accountLeaf.key === current.key ? 'page' : undefined}
        onClick={() => choose(accountLeaf.key)}
      >
        <i className="fa fa-user-circle-o cfg-tab-ico" aria-hidden="true" />
        <span className="ds-menu__name">{accountLeaf.label}</span>
      </button>
    </div>
  ) : null;

  const treeNodes = shown.filter(section => section.key !== ACCOUNT_PAGE).map(section => {
    const isOpen = collapsed[section.key] !== true;
    return (
      <div className="ds-menu__group" key={section.key}>
        <button
          type="button"
          className="ds-menu__cat"
          aria-expanded={isOpen}
          onClick={() =>
            setCollapsed(was => ({ ...was, [section.key]: isOpen }))
          }
        >
          {section.label}
          {/* Drawn in CSS and turned by aria-expanded. */}
          <span className="ds-menu__caret" aria-hidden="true" />
        </button>

        {isOpen
          ? section.pages.map(one => (
              <button
                type="button"
                key={one.key}
                className={
                  current && one.key === current.key
                    ? 'ds-menu__item is-on'
                    : 'ds-menu__item'
                }
                aria-current={current && one.key === current.key ? 'page' : undefined}
                onClick={() => choose(one.key)}
              >
                <span className="ds-menu__name">{one.label}</span>
              </button>
            ))
          : null}
      </div>
    );
  });

  // The script page keeps its place whatever else happens -- it is hidden, never
  // taken out -- because taking it out takes the editor with it.
  const body = (
    <>
      {shown.length ? (
        <SettingsPage
          page={isScript || isAccount || isAutobuff || isTriggers || isSound || isAccess || isMotion || isConnection || isSysActions || isTools || isAliases || isMacros ? null : current}
          values={values}
          lang={lang}
          query={needle}
          onChange={change}
          pending={pending}
          refused={refused}
          heard={heard}
          tail={downloadTail}
        />
      ) : (
        <div className="cfg-page">
          <div className="cfg-note">{t('cfg.nothing', lang)}</div>
        </div>
      )}

      {isAccount ? (
        <SettingsPage page={findPage(tree, ACCOUNT_PAGE)} values={values} lang={lang}>
          <AccountPage lang={lang} visible={isAccount && open} />
        </SettingsPage>
      ) : null}

      {isAutobuff ? (
        <SettingsPage page={findPage(tree, AUTOBUFF_PAGE)} values={values} lang={lang}>
          <AutobuffPage lang={lang} data={autobuff} />
        </SettingsPage>
      ) : null}

      {isTriggers ? (
        <SettingsPage page={findPage(tree, TRIGGERS_PAGE)} values={values} lang={lang}>
          <TriggersPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isAliases ? (
        <SettingsPage page={findPage(tree, ALIASES_PAGE)} values={values} lang={lang}>
          <AliasesPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isMacros ? (
        <SettingsPage page={findPage(tree, MACROS_PAGE)} values={values} lang={lang}>
          <MacrosPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isSound ? (
        <SettingsPage page={findPage(tree, SOUND_PAGE)} values={values} lang={lang}>
          <SoundPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isTools ? (
        <SettingsPage page={findPage(tree, TOOLS_PAGE)} values={values} lang={lang}>
          <ToolsPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isSysActions ? (
        <SettingsPage page={findPage(tree, SYSACTIONS_PAGE)} values={values} lang={lang}>
          <SystemActionsPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isAccess ? (
        <SettingsPage page={findPage(tree, ACCESS_PAGE)} values={values} lang={lang}>
          <AccessPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isMotion ? (
        <SettingsPage page={findPage(tree, MOTION_PAGE)} values={values} lang={lang}>
          <MotionPage lang={lang} />
        </SettingsPage>
      ) : null}

      {isConnection ? (
        <SettingsPage page={findPage(tree, CONNECTION_PAGE)} values={values} lang={lang}>
          <ConnectionPage lang={lang} visible={open} />
        </SettingsPage>
      ) : null}

      {scriptSeen ? (
        <div hidden={!isScript || !shown.length} className="cfg-pane-script">
          <SettingsPage page={findPage(tree, SCRIPT_PAGE)} values={values} lang={lang}>
            <ScriptPage visible={isScript && open} />
            {/* The script's Close/Save were in the shared footer that is gone
                now; they live at the foot of the editor's own page instead. */}
            <div className="cfg-script-actions">
              <span className="cfg-foot-note">
                {t('cfg.save.note', lang)}
                {syncText ? (
                  <span
                    className={
                      'cfg-script-sync' + (scriptSync.state === 'error' ? ' cfg-script-sync-error' : '')
                    }
                    role="status"
                    aria-live="polite"
                  >
                    {syncText}
                  </span>
                ) : null}
              </span>
              <div className="cfg-foot-buttons">
                <button
                  type="button"
                  className="cfg-button"
                  onClick={() => setOpen(false)}
                >
                  {t('cfg.close', lang)}
                </button>
                <button
                  type="button"
                  className="cfg-button cfg-button-main"
                  onClick={saveScript}
                >
                  {t('cfg.save', lang)}
                </button>
              </div>
            </div>
          </SettingsPage>
        </div>
      ) : null}
    </>
  );

  return (
    <>
      <div
        className={open ? 'cfg-scrim cfg-scrim-open' : 'cfg-scrim'}
        onClick={() => setOpen(false)}
      />

      <aside
        ref={sheet}
        className={
          'cfg-sheet' + (open ? ' cfg-sheet-open' : '') + (narrow ? ' cfg-narrow' : '')
        }
        role="dialog"
        aria-modal="true"
        aria-label={t('cfg.title', lang)}
        aria-hidden={!open}
        tabIndex={narrow ? undefined : -1}
        onKeyDown={onKeyDown}
        style={
          pushed
            ? {
                '--cfg-sheet-width': width + 'px',
                // Only while a finger is on it: the sheet keeps up with the
                // gesture instead of animating behind it.
                transform: 'translateX(' + pushed + 'px)',
                transition: 'none',
              }
            : { '--cfg-sheet-width': width + 'px' }
        }
      >
        {resizable ? (
          <div
            className="cfg-grip"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('cfg.resize', lang)}
            title={t('cfg.resize', lang)}
            tabIndex={0}
            onMouseDown={startDrag}
            onTouchStart={startDrag}
            onKeyDown={nudge}
          />
        ) : null}

        <div className="cfg-dialog">
          <div className="cfg-head">
            {narrow && onPage ? (
              <button
                type="button"
                className="cfg-back"
                aria-label={t('cfg.back', lang)}
                onClick={() => {
                  setInPage(false);
                  setPageKey(null);
                }}
              >
                ‹
              </button>
            ) : null}

            <div className="cfg-head-text">
              <div className="cfg-head-title" role="heading" aria-level={1} tabIndex={-1}>
                {narrow && onPage && current ? current.label : t('cfg.title', lang)}
              </div>
            </div>

            <button
              type="button"
              className="cfg-close"
              aria-label={t('cfg.close', lang)}
              onClick={() => setOpen(false)}
            >
              ✕
            </button>
          </div>

          {narrow ? (
            <div className="cfg-body cfg-body-mobile">
              {/* Both halves stay in the document and take turns being hidden.
                  The page half carries the editor, and an editor that is taken
                  out and put back does not come back with the script in it. */}
              <div hidden={!onPage} className="cfg-mobile-page">
                {body}
              </div>

              <div hidden={onPage} className="cfg-mobile-list">
                <div className="cfg-list">
                  {search}
                  {shown.map(section => (
                    <div className="cfg-list-branch" key={section.key}>
                      <div className="ds-menu__cat cfg-list-head">
                        {section.label}
                      </div>
                      <div className="cfg-list-card">
                        {section.pages.map(one => {
                          // Names, not keys: a key is always the English one, and a
                          // Ukrainian list of English words reads as a page nobody
                          // translated. A page with no options (the client's own
                          // Account and Script pages) gets no meta line at all --
                          // its title already says what it is. (Was a literal
                          // "javascript" fallback that leaked onto those pages.)
                          const meta = one.options
                            .slice(0, 3)
                            .map(o => o.label)
                            .join(' · ');
                          return (
                            <button
                              type="button"
                              key={one.key}
                              className="cfg-list-item"
                              onClick={() => choose(one.key)}
                            >
                              <span className="cfg-list-item-text">
                                <span className="cfg-list-item-title">{one.label}</span>
                                {meta ? (
                                  <span className="cfg-list-item-meta">{meta}</span>
                                ) : null}
                              </span>
                              <span className="cfg-list-item-arrow">›</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {/* Language pinned at the foot of the drill-down list. */}
                  <div className="cfg-list-foot">{langRow}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="cfg-body">
              <div className="cfg-tree">
                <div className="cfg-search-box">{search}</div>
                {accountTab}
                <div className="cfg-tree-list ds-menu">{treeNodes}</div>
                {/* Language pinned at the foot of the menu, below the sections. */}
                <div className="cfg-tree-foot">{langRow}</div>
              </div>
              <div className="cfg-pane">{body}</div>
            </div>
          )}

        </div>
      </aside>
    </>
  );
}
