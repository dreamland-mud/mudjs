import $ from 'jquery';
import { send, ws } from './websock.js';
import { echo } from './input.js';
import { t } from './i18n.js';
import { replacePlaceholders } from './placeholders.js';
import { fillInput } from './port/walk.js';

$(document).ready(function () {
  // Control panel buttons.
  $('body').on('click', '.btn-ctrl-panel', function (e) {
    var cmd = $(e.currentTarget).attr('data-action');
    var conf = $(e.currentTarget).attr('data-confirm');

    // Buttons with no data-action (e.g. the autobuff button, which runs its own
    // onClick) must not fall through to sending the literal string "undefined".
    if (cmd === undefined) return;

    // data-confirm carries the whole question, already in the player's language.
    if (conf !== undefined && !window.confirm(conf)) return;

    echo(cmd);
    send(cmd);
  });

  // Send comman to the server when command hyper link is clicked
  // e. g. 'read sign' or 'walk trap'.
  $('body').on('click', '.manip-cmd', function (e) {
    var cmd = $(e.currentTarget);
    // The product link in a blueprint list starts a craft that uses up the
    // ingredients; it sits next to the read-only name link, so ask once.
    if (/^craft \d+$/.test(cmd.attr('data-action') || '') && !window.confirm(t('confirm.craft'))) return;
    echo(cmd.attr('data-echo'));
    send(cmd.attr('data-action'));
  });

  // A fill link puts its command into the command line and sends nothing:
  // the player types the rest (a note, a reason) and presses Enter.
  $('body').on('click', '.manip-fill', function (e) {
    fillInput($(e.currentTarget).attr('data-action') || '');
  });

  // Send command to the server when individual menu item is clicked.
  $('body').on('click', '.manip-item', function (e) {
    var cmd = $(e.currentTarget);
    echo(cmd.attr('data-echo'));
    send(cmd.attr('data-action'));
  });

  // Underline current selection when dropdown is shown.
  $('body').on('show.bs.dropdown', '.dropdown', function (e) {
    $(e.relatedTarget).css('text-decoration', 'underline');
  });

  // Remove underline when dropdown is hidden.
  $('body').on('hide.bs.dropdown', '.dropdown', function (e) {
    $(e.relatedTarget).removeAttr('style');
  });
});

// The nonce-checked links of a group element, in order, or null when the
// group holds anything else: text other than brackets and spaces, another
// tag, a link that did not pass the nonce check, or no link at all. Colour
// spans (colorParseAndReplace) are walked through.
function groupLinks(group) {
  var links = [];
  var ok = true;
  var walk = function (node) {
    node.childNodes.forEach(function (child) {
      if (!ok) return;
      if (child.nodeType === 3) {
        if (!/^[\s[\]]*$/.test(child.nodeValue)) ok = false;
        return;
      }
      if (child.nodeType !== 1 || child.tagName !== 'SPAN') {
        ok = false;
        return;
      }
      if (child.classList.contains('manip-nonce') && child.hasAttribute('data-action')) {
        links.push(child);
        return;
      }
      if (child.attributes.length > 1 || (child.attributes.length === 1 && !child.hasAttribute('class'))) {
        ok = false;
        return;
      }
      for (var i = 0; i < child.classList.length; i++)
        if (!/^[fb]g[a-z0-9-]*$/.test(child.classList[i])) ok = false;
      if (ok) walk(child);
    });
  };
  walk(group);
  return ok && links.length > 0 ? links : null;
}

// Replace colour "<c c='fgbr'/>" tags coming from the server with spans.
function colorParseAndReplace(span) {
  span.find('c').each(function (index) {
    var style = $(this).attr('c');
    $(this).replaceWith(function () {
      var result = $('<span/>').append($(this).contents());
      result.addClass(style);
      return result;
    });
  });
}

// Non-http links an <hl> may carry, each anchored to the one shape the server
// emits: a Telegram chat by numeric user id (the immortal case file under
// whois) and a plain mail address. No query part on mailto, so a link cannot
// prefill a subject or a body, and no % or comma, so it cannot smuggle a
// second recipient or an encoded header. Anything else stays plain text.
var SAFE_HL_APP_LINKS = [
  /^tg:\/\/user\?id=\d{1,20}$/,
  /^mailto:[^\s@<>"'?&%,]+@[^\s@<>"'?&%,]+\.[^\s@<>"'?&%,]+$/,
];

function isSafeAppLink(href) {
  return SAFE_HL_APP_LINKS.some(function (re) {
    return re.test(href);
  });
}

// Command shapes an <hc cmd='...'> attribute is allowed to send blind, because
// the server generates them and a player cannot forge one that matters. Keep
// every entry anchored and as narrow as the thing that emits it.
//
// 🛑 An entry here also inherits a VISUAL trust signal: allowlisted links are
// painted like speedwalks, so whatever you add starts looking like a safe
// navigation command to the player. Only add commands for which that is true.
var SAFE_HC_COMMANDS = [
  /^path \d{1,7}$/, // clickable room names in 'where' output
  // vault: the [n] row link sends 'vault get <n>', the TYPE (n) footer link
  // sends 'vault filter <type>'. Page links send 'vault list <page>',
  // 'vault filter <type> <page>' and 'vault find <keyword> <page>'; a keyword
  // with a space comes quoted, matches nothing here and keeps its label. The
  // immortal owner-override form 'vault *<Owner> ...' is is_immortal-gated on
  // the server, so a forged one a mortal clicks is simply refused. Every shape
  // is self-scoped and bank-gated -- none can move an item to another player,
  // so the phishing risk is nil.
  /^vault (\*[a-z0-9]{1,20} )?(get \d{1,5}|filter [a-z_]{1,20}( \d{1,6})?|list \d{1,6})$/i,
  /^vault (\*[a-z0-9]{1,20} )?find [\p{L}\p{N}._-]{1,30} \d{1,6}$/iu,
  // account: the char-list rows in `account` status send 'account switch <Name>'
  // to enter another character on the same account without a password. Server-
  // scoped -- account_switch refuses any char not on the clicker's own account,
  // so a forged one a player clicks is simply refused. Login names are alpha-only.
  /^account switch [A-Za-z]{1,20}$/,
  // craft blueprint lists (tome pages, search, bare `craft`): the name sends
  // 'craft show <recipe vnum>' (read-only card), the product 'craft <recipe
  // vnum>' (starts the clicker's own craft, refused unless they carry that
  // blueprint, the tools and the ingredients). Self-scoped, nothing leaves them.
  /^craft (show )?\d{1,7}$/,
  // craft list footer: 'craft filter <type>' hides or shows one craft in the
  // clicker's own blueprint lists. A display preference, nothing else moves.
  /^craft filter [a-z]{1,12}$/,
];

function safeExplicitAction(value) {
  if (!value) return null;

  var safe = SAFE_HC_COMMANDS.some(function (re) {
    return re.test(value);
  });

  return safe ? value : null;
}

// Unwrap every tag matching selector: its contents stay, the tag and its
// attributes (an inline handler) go.
function unwrapTags(span, selector) {
  span.find(selector).each(function () {
    $(this).replaceWith($(this).contents());
  });
}

function manipParseAndReplace(span) {
  // Inside a {Iw section the server leaves '<' unescaped when it opens an <m
  // or <r tag (mudtags.cpp need_escape). Nothing on the server emits <r>, and
  // nothing here renders it, so any <r> is player text that slipped past a
  // filter: unwrap it before its attributes (an inline handler) reach the page.
  unwrapTags(span, 'r');

  /* Bracket placeholders -- [map=file.are] zone map buttons, [read=...] extra
   * descriptions, [look=...] exits, nonce-checked [cmd=...] links -- in one
   * pass. Player text can carry any of them; placeholders.js says how that is
   * kept harmless. The map button used to point at the old per-zone static
   * page and was gated on a stale bundled areas.json; every zone is on the map
   * page now, so there is nothing to gate on. The (parentheses) around ED
   * keywords stay telnet-only: the server keeps them in the {IW non-web branch
   * of decorateExtraDescr. */
  var html = replacePlaceholders(span.html(), { nonce: ws?.nonce, t: t });

  span.html(html);

  // Replace "<hc>command</hc>" tags surrounding commands to send as is.
  // With a cmd attribute -- "<hc cmd='path 3001'>Market Square</hc>" -- the
  // label and the command it sends are allowed to differ.
  //
  // That split is only safe behind an allowlist. The server refuses {h tags in
  // titles (title.cpp, checked on the text other players are shown) and strips
  // them from channels, notes, descriptions and other free text
  // (mudtags_strip_web). Both filters have had holes, and any path they miss
  // would reach other players intact, so an arbitrary cmd attribute would be a
  // phishing tool: an innocent-looking room name hiding
  // "give all.coins Vasya", sent from the reader's own character on one click,
  // with the echo revealing it only afterwards. A rejected cmd falls back to the
  // label, which is the pre-existing behaviour and merely answers "Huh?".
  //
  // Adding a use of the cmd attribute on the server means adding its shape here.
  span.find('hc').each(function (index) {
    var cmd = $(this).contents();
    var explicitAction = safeExplicitAction($(this).attr('cmd'));

    $(this).replaceWith(function () {
      var action = explicitAction || cmd.text();
      var result = $('<span/>')
        .addClass('manip-cmd')
        .attr('data-action', action)
        .attr('data-echo', action)
        .append(cmd);
      // Allowlisted links get the speedwalk styling -- yellow with a lighter
      // hover, the same look 'path' gives its answers. Reusing the class rather
      // than cloning its colours keeps the two in step if either is restyled.
      // The rule this leans on lives with SAFE_HC_COMMANDS, not here.
      if (explicitAction) result.addClass('manip-speedwalk');
      // Blueprint lists colour names by item tier: keep the server's colours
      // inside the link instead of painting every span speedwalk gold.
      if (explicitAction && /^craft /.test(explicitAction)) result.addClass('manip-keepcolor');
      return result;
    });
  });

  // Replace "<hl>hyper link</hl>" tags surrounding hyper links.
  // Basic sanitization of the links: http(s), or a SAFE_HL_APP_LINKS shape.
  span.find('hl').each(function (index) {
    var content = $(this).contents();
    var href = content.text();
    var app = isSafeAppLink(href);
    if (!app && !href.startsWith('http')) return;

    $(this).replaceWith(function () {
      // App links open in a new tab too: a same-tab tg:// or mailto: click
      // fires the beforeunload "Leave site?" prompt (main.js), and a web mail
      // handler would replace the game tab.
      var result = $('<a target=_blank rel=noopener />')
        .addClass('manip-link')
        .attr('href', href)
        .append(content);
      return result;
    });
  });

  // Replace "<hh>article name</hh>" or "<hh id='333'>" tags surrounding help articles.
  span.find('hh').each(function (index) {
    var article = $(this).contents().text();
    var id = $(this).attr('id') || article;

    // Split the string into <initial spaces><label ending with non-space><ending spaces>
    var matches = article.match(/^( *)([\0-\uFFFF]*[^ ])( *)$/m);
    if (!matches || matches.length < 4) {
      // Do nothing for invalid help links.
      return;
    }

    var spaceBegin = matches[1].length;
    var spaceEnd = matches[3].length;
    var label = matches[2];

    $(this).replaceWith(function () {
      // Recreate initial and ending spaces as nbsp, so that the underlining link only surrounds the label.
      var result =
        '&nbsp;'.repeat(spaceBegin) +
        $('<span/>')
          .addClass('manip-cmd')
          .addClass('manip-link')
          .attr('data-action', 'help ' + id)
          .attr('data-echo', t('echo.help') + ' ' + id)
          .text(label)
          .get(0).outerHTML +
        '&nbsp;'.repeat(spaceEnd);
      return result;
    });
  });

  // Replace "<hg>skill group</hg>" tags surrounding group names.
  span.find('hg').each(function (index) {
    var article = $(this).contents();

    $(this).replaceWith(function () {
      var result = $('<span/>')
        .addClass('manip-cmd')
        .attr('data-action', 'glist ' + article.text())
        .attr('data-echo', t('echo.glist') + ' ' + article.text())
        .append(article);
      return result;
    });
  });

  // Replace "<hs>speedwalk</hs>" tags with 'run speedwalk' command.
  span.find('hs').each(function (index) {
    var article = $(this).contents();

    $(this).replaceWith(function () {
      var result = $('<span/>')
        .addClass('manip-cmd')
        .addClass('manip-speedwalk')
        .attr('data-action', 'run ' + article.text())
        .attr('data-echo', t('echo.run') + ' ' + article.text())
        .append(article);
      return result;
    });
  });

  // Replace item manipulation "<m i='234234' c='take $,put $ 12348'/>" tags surrounding every item.
  span.find('m').each(function (index) {
    // Populate menu node for each item based on the 'c' and 'l' attributes containing command lists.
    // Mark menu nodes so that they can be removed and not mess up the triggers.
    var id = $(this).attr('i');
    var menu = $('<span class="dropdown-menu no-triggers" />');

    // A group, "<m g='mark'>[cmd=...] [cmd=...]</m>": the toggle reads g, and
    // the menu holds the links inside. Player text can open an <m> tag too
    // (any path the server misses), so a group must hold nothing but links
    // that passed the nonce check here (manip-nonce, set by placeholders.js),
    // brackets, spaces and colour spans. Anything else, or no link at all,
    // and the tag is dropped with its content left as it came.
    if (this.hasAttribute('g')) {
      var links = groupLinks(this);
      if (links === null) {
        $(this).replaceWith($(this).contents());
        return;
      }
      links.forEach(function (link) {
        menu.append(
          $('<a/>')
            .addClass('dropdown-item')
            .addClass(link.classList.contains('manip-fill') ? 'manip-fill' : 'manip-cmd')
            .attr('href', '#')
            .attr('data-action', link.getAttribute('data-action'))
            .attr('data-echo', link.getAttribute('data-echo'))
            .append($(link).contents())
        );
      });
      var groupToggle = $('<span class="dropdown-toggle" data-toggle="dropdown"/>').text($(this).attr('g'));
      $(this).replaceWith($('<span class="dropdown-norelative"/>').append(groupToggle).append(menu));
      return;
    }

    function addToMenu(cmd) {
      if (cmd.trim().length === 0) return;
      var action = cmd.replace(/\$/, id);
      // Menu entry visible to the user will only contain a meaningful word, without IDs or $ placeholders.
      // The commands carry names players choose (a pocket in 'look in $:name'),
      // and the browser has already decoded the attribute's entities: the label
      // goes in as text, never parsed.
      var label = cmd.replace(/( *\$ *| *[0-9]{5,}|\.'.*')/g, '');
      menu.append(
        $('<a/>')
          .addClass('dropdown-item')
          .addClass('manip-item')
          .attr('data-action', action)
          .attr('href', '#')
          .text(label)
      );
    }

    // Main commands above the divider.
    if (this.hasAttribute('c'))
      $(this)
        .attr('c')
        .split(',')
        .map(function (cmd) {
          addToMenu(cmd);
          return cmd;
        });

    // Commands only available in this room, below the divider.
    if (this.hasAttribute('l')) {
      var divider = $('<div/>').addClass('dropdown-divider');
      menu.append(divider);
      $(this)
        .attr('l')
        .split(',')
        .map(function (cmd) {
          addToMenu(cmd);
          return cmd;
        });
    }

    // Create drop-down toggle from item description text.
    var toggle = $(
      '<span class="dropdown-toggle" data-toggle="dropdown"/>'
    ).append($(this).contents());

    // Replace '<m>' pseudo-tag with Popper dropdown markup.
    $(this).replaceWith(function () {
      var result = $('<span class="dropdown-norelative"/>')
        .append(toggle)
        .append(menu);
      return result;
    });
  });
}

export default {
  manipParseAndReplace,
  colorParseAndReplace,
  unwrapTags,
};
