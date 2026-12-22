import { t } from '../../i18n.js';
import { listTools } from '../../port/tools';
import { SUPPORT } from './useConfig.js';

// Turning what the server sent into what the dialog draws: a tree of sections
// and pages, and the rows of one page.
//
// The client adds a section of its own for what is not the server's business --
// the player's script -- and, when the server cannot hand out settings at all,
// a single page that says so. Either way the tree has the same shape, so the
// dialog never has a special case for a missing server.

export const SCRIPT_PAGE = 'script';
export const AUTOBUFF_PAGE = 'autobuff';
export const TRIGGERS_PAGE = 'triggers';
export const SOUND_PAGE = 'sound';
export const ACCESS_PAGE = 'access';
export const MOTION_PAGE = 'motion';
export const CONNECTION_PAGE = 'connection';
export const SYSACTIONS_PAGE = 'sysactions';
export const TOOLS_PAGE = 'tools';
export const ALIASES_PAGE = 'aliases';
export const MACROS_PAGE = 'macros';
export const ACCOUNT_PAGE = 'account';
export const MISSING_PAGE = 'server-unavailable';
export const OFFLINE_PAGE = 'server-offline';
export const ASKING_PAGE = 'server-asking';

// The account page is the client's own, like the script: it is not one of the
// server's config options, it draws itself, and its data comes from a dedicated
// rpc (account_chars) rather than the config schema.
function accountSection(lang) {
  return {
    key: 'account',
    label: t('cfg.section.account', lang),
    pages: [
      {
        key: ACCOUNT_PAGE,
        kind: 'account',
        label: t('cfg.page.account', lang),
        options: [],
      },
    ],
  };
}

// Accessibility: the client's own switches for screen reader players, right
// after the account so it is found without knowing it is there.
function accessSection(lang) {
  return {
    key: 'access',
    label: t('cfg.section.access', lang),
    pages: [
      {
        key: ACCESS_PAGE,
        kind: 'access',
        label: t('cfg.page.access', lang),
        search: 'accessibility screen reader nvda talkback voiceover review sounds доступность чтец доступність читач',
        options: [],
      },
      {
        key: MOTION_PAGE,
        kind: 'motion',
        label: t('cfg.page.motion', lang),
        search: 'reduce motion reduced motion animation pulse glow lag slow effects меньше движения уменьшить движение анимация пульсация свечение лаги тормозит эффекты менше руху зменшити рух анімація пульсація світіння лагає гальмує ефекти',
        options: [],
      },
      {
        key: CONNECTION_PAGE,
        kind: 'connection',
        label: t('cfg.page.connection', lang),
        search: 'connection ping latency lag slow delay связь пинг задержка лаг лаги тормозит звʼязок пінг затримка лагає гальмує',
        options: [],
      },
      // The client's own windows and actions, once there are any.
      ...(listTools().length
        ? [
            {
              key: TOOLS_PAGE,
              kind: 'tools',
              label: t('tools.menu', lang),
              search: 'tools menu windows инструменты меню інструменти',
              options: [],
            },
          ]
        : []),
      // System actions: the client's own windows and actions, and their keys.
      {
        key: SYSACTIONS_PAGE,
        kind: 'sysactions',
        label: t('cfg.page.sysactions', lang),
        search: 'system actions keys shortcuts hotkeys tools rebind системные действия клавиши системні дії клавіші',
        options: [],
      },
    ],
  };
}

// The autobuff page joins the script under Extensions only for a character it
// means something to: more than one buff to sort, or lines of their own (on the
// character or still in this browser). Its data comes from the autobuff_prefs
// rpc, so a server without that rpc never shows it.
function scriptSection(lang, autobuff) {
  const autobuffPages = autobuff
    ? [
        {
          key: AUTOBUFF_PAGE,
          kind: 'autobuff',
          label: t('cfg.page.autobuff', lang),
          search: 'autobuff автобафф автобаф buff',
          options: [],
        },
      ]
    : [];

  return {
    key: 'ext',
    label: t('cfg.section.ext', lang),
    pages: [
      ...autobuffPages,
      // Triggers and sound are the client's own, for every character: the
      // trigger lists come from the triggers_* rpc, sound volume is per device.
      {
        key: TRIGGERS_PAGE,
        kind: 'triggers',
        label: t('cfg.page.triggers', lang),
        search: 'triggers trigger action тригери триггеры триггер тригер action',
        options: [],
      },
      // Aliases: the character's are the game's own alias command, the
      // account's the client's (aliases_* rpc).
      {
        key: ALIASES_PAGE,
        kind: 'aliases',
        label: t('cfg.page.aliases', lang),
        search: 'aliases alias синонимы синоним синоніми синонім алиас аліас',
        options: [],
      },
      // Macros: a key combination -> commands, character or account
      // (macros_* rpc), this browser's #hotkey list until the server has one.
      {
        key: MACROS_PAGE,
        kind: 'macros',
        label: t('cfg.page.macros', lang),
        search: 'macros macro hotkey hotkeys keys keyboard макросы макрос горячие клавиши макроси гарячі клавіші',
        options: [],
      },
      {
        key: SOUND_PAGE,
        kind: 'sound',
        label: t('cfg.page.sound', lang),
        search: 'sound volume mute msp звук гучність громкость',
        options: [],
      },
      {
        key: SCRIPT_PAGE,
        kind: 'script',
        label: t('cfg.page.script', lang),
        // No line of explanation under the heading: the editor wants every
        // pixel, and the footer already says when the script takes effect.
        options: [],
      },
    ],
  };
}

/** The stand-in for the game's own settings: nobody is in the world yet, the
 *  question is still on its way, or this server cannot answer it at all. Same
 *  shape as a real section, so the dialog never learns about the difference. */
function standInSection(support, lang) {
  const page =
    support === SUPPORT.MISSING
      ? { key: MISSING_PAGE, label: 'cfg.missing.page', text: 'cfg.missing.text' }
      : support === SUPPORT.UNKNOWN
        ? { key: ASKING_PAGE, label: 'cfg.asking.page', text: 'cfg.asking' }
        : { key: OFFLINE_PAGE, label: 'cfg.offline.page', text: 'cfg.offline.text' };

  return {
    key: 'server',
    label: t('cfg.missing.title', lang),
    pages: [
      {
        key: page.key,
        kind: 'missing',
        label: t(page.label, lang),
        subtitle: t(page.text, lang),
        options: [],
      },
    ],
  };
}

/** The whole tree: what the server offers, then what the client adds. */
export function buildTree(schema, support, lang, autobuff) {
  const sections = (schema && schema.sections ? schema.sections : []).map(
    section => ({
      key: section.key,
      label: section.label,
      pages: (section.pages || []).map(page => ({
        key: page.key,
        label: page.label,
        search: page.search,
        subtitle: page.subtitle,
        options: page.options || [],
      })),
    })
  );

  // An answer with nothing in it is an answer: the server has no settings to
  // show, which is not the same as not being in the game yet.
  if (!sections.length) {
    const state = support === SUPPORT.READY ? SUPPORT.MISSING : support;
    sections.push(standInSection(state, lang));
  }

  // The account comes first, above the game's own settings: it is about who is
  // playing rather than about how the game behaves, and it is the page a player
  // opens this window for without having to look for it. The script stays last,
  // where a tool belongs.
  sections.unshift(accountSection(lang), accessSection(lang));
  sections.push(scriptSection(lang, autobuff));
  return sections;
}

/** Does this option answer the search? Its names in all three languages (the
 *  server sends them together for exactly this) and its one-line hint in the
 *  language on screen -- a player who knows the setting as 'кратко' finds it
 *  with an English interface, and the other way round. */
export function matches(option, query) {
  if (!query) return true;

  const parts = [option.search || option.key, option.label, option.hint];

  return parts.some(one => String(one || '').toLowerCase().indexOf(query) > -1);
}

/** Does the page's own name answer the search? Its name in any language, again
 *  regardless of which one the dialog is speaking. */
function named(page, query) {
  const words = page.search || page.label || '';
  return String(words).toLowerCase().indexOf(query) > -1;
}

/** The tree with everything that does not answer the search taken out. */
export function filterTree(sections, query) {
  if (!query) return sections;

  return sections
    .map(section => ({
      ...section,
      pages: section.pages
        // A page whose own name answers the search keeps everything on it: the
        // player asked for the page, not for a setting inside it. That is also
        // how a page with no settings of its own -- the script, the stand-in
        // for a server that has none -- is found at all.
        .map(page =>
          named(page, query)
            ? page
            : { ...page, options: page.options.filter(o => matches(o, query)) }
        )
        .filter(page => page.options.length || named(page, query)),
    }))
    .filter(section => section.pages.length);
}

export function findPage(sections, key) {
  for (const section of sections) {
    for (const page of section.pages) {
      if (page.key === key) return page;
    }
  }
  return null;
}

export function firstPage(sections) {
  for (const section of sections) {
    if (section.pages.length) return section.pages[0];
  }
  return null;
}

/** The command that would have made the same change at the keyboard. */
export function spell(schema, option, valueLabel) {
  const command = (schema && schema.command) || 'config';
  return command + ' ' + option.label + ' ' + valueLabel;
}
