import $ from 'jquery';
import loader from '@monaco-editor/loader';
import 'devbridge-autocomplete';
import { rpccmd } from './websock';
import { defineMonokai } from './monaco-monokai.js';
import { t } from './i18n';
import { screenreaderOn } from './review';
import { editorFontSize } from './properties';

// Monaco loads from a CDN. Until it is up (or if it never loads: a blocked
// CDN, an old browser) both stay undefined and the editor runs on the plain
// textarea, so webedit always opens.
let monacoEditor;
let monacoApi;

// The plain textarea replaces Monaco for screen-reader users; the choice is
// remembered per browser. With no choice yet, config screenreader picks plain.
const PLAIN_KEY = 'textedit.plain';
const plainBox = () => $('#textedit-modal .editor-plain');
const isPlain = () => plainBox().is(':visible');

function loadPlainPref() {
  try {
    const saved = localStorage.getItem(PLAIN_KEY);
    if (saved !== null) return saved === '1';
  } catch (e) {
    /* storage unavailable: fall through to the server's choice */
  }
  return screenreaderOn();
}

// The modal is static HTML in index.html: relabel it in the player's language
// on every open, so a config lang switch is picked up too.
function applyLabels() {
  const m = $('#textedit-modal');
  m.attr('aria-label', t('ed.dialog'));
  m.find('.editor-plain').attr('aria-label', t('ed.text'));
  m.find('.plain-button').text(t('ed.plain')).attr('title', t('ed.plain.title'));
  m.find('.cancel-button').text(t('ed.close'));
  m.find('.save-button').text(t('ed.save'));
  m.find('input').attr('placeholder', t('ed.helpsearch'));
}

function setPlain(on) {
  if (!monacoEditor) on = true;
  if (on) {
    if (monacoEditor) plainBox().val(monacoEditor.getValue());
  } else monacoEditor.setValue(plainBox().val());

  $('#textedit-modal .editor').toggle(!on);
  plainBox().toggle(on);
  $('#textedit-modal .plain-button').attr('aria-pressed', on ? 'true' : 'false');
  try {
    localStorage.setItem(PLAIN_KEY, on ? '1' : '0');
  } catch (e) {}

  if (on) plainBox().focus();
  else monacoEditor.focus();
}

const editorValue = () => (isPlain() || !monacoEditor ? plainBox().val() : monacoEditor.getValue());

// Wrap the selection (or the cursor) in markup; with nothing selected the
// cursor lands between the two halves, ready to type.
function wrapSelection(before, after) {
  if (isPlain() || !monacoEditor) {
    const el = plainBox()[0];
    const { selectionStart: s, selectionEnd: e, value } = el;
    el.value = value.slice(0, s) + before + value.slice(s, e) + after + value.slice(e);
    el.selectionStart = s + before.length;
    el.selectionEnd = e + before.length;
    el.focus();
    return;
  }

  const sel = monacoEditor.getSelection();
  const text = monacoEditor.getModel().getValueInRange(sel);
  monacoEditor.executeEdits('dl-wrap', [{ range: sel, text: before + text + after, forceMoveMarkers: true }]);
  if (!text) {
    const pos = monacoEditor.getPosition();
    monacoEditor.setPosition({ lineNumber: pos.lineNumber, column: pos.column - after.length });
  }
  monacoEditor.focus();
}

function initHelpIds() {
  const heditLookup = $('#textedit-modal input');

  $.get(
    'hedit.json',
    function (data) {
      console.log('Retrieved', data.length, 'help ids.');

      const topics = $.map(data, function (dataItem) {
        return {
          value: dataItem.id + ': ' + dataItem.kw.toLowerCase(),
          data: dataItem.id,
        };
      });

      heditLookup.autocomplete({
        lookup: topics,
        lookupLimit: 20,
        autoSelectFirst: true,
        showNoSuggestionNotice: true,
        noSuggestionNotice: 'Справка не найдена',
        // Picking an article inserts a link to it around the selection.
        onSelect: function (suggestion) {
          heditLookup.val('');
          wrapSelection('{hh' + suggestion.data, '{x');
        },
      });
    },
    'json'
  ).fail(function () {
    console.log('Cannot retrieve help ids.');
    $('#textedit-modal input').hide();
  });
}

$(document).ready(function () {
  // Ctrl+K: make the selection a clickable command, {y{hc...{x.
  const commandLink = () => wrapSelection('{y{hc', '{x');

  loader.init().then(monaco => {
    monacoApi = monaco;
    defineMonokai(monaco);

    const editorElement = $('#textedit-modal .editor')[0];

    monacoEditor = monaco.editor.create(editorElement, {
      value: '',
      language: 'plaintext',
      theme: 'monokai',
      // In-game help/description text is laid out for an 80-column terminal,
      // so wrap exactly at column 80 and draw a guide there to match.
      wordWrap: 'bounded',
      wordWrapColumn: 80,
      wrappingIndent: 'same',
      rulers: [80],
      lineNumbers: 'off',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontSize: 16,
      // Monospace (same font as the in-game terminal -- Fira Code) so the
      // column-80 ruler and wrap line up with real character columns and mirror
      // what players see. Monaco writes this as an inline style on its own nodes,
      // so the value here (not the theme CSS) is what actually renders; Monaco
      // also defaults fontLigatures off, so column alignment stays exact. The
      // text is mostly Cyrillic, so also turn off Unicode highlight.
      fontFamily: "'Fira Code', monospace",
      unicodeHighlight: {
        ambiguousCharacters: false,
        invisibleCharacters: false,
        nonBasicASCII: false,
      },
      padding: { top: 20, bottom: 20 },
      automaticLayout: true,
    });

    monacoEditor.addAction({
      id: 'dl-command-link',
      label: 'Clickable command {y{hc...{x',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK],
      run: commandLink,
    });
  }).catch(err => console.log('Monaco did not load, the editor stays plain text.', err));

  // Monaco-independent wiring: registered at once, so webedit opens on the
  // plain textarea even when Monaco is still loading or failed to load.
  plainBox().on('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      commandLink();
    }
  });

  $('#textedit-modal .plain-button').on('click', function (e) {
    e.preventDefault();
    setPlain(!isPlain());
  });

  $('#rpc-events').on('rpc-editor_open', function (e, text, arg) {
    applyLabels();
    const fontSize = editorFontSize();
    plainBox().css('font-size', fontSize + 'px');
    // fedit and bedit props open with 'json': highlight and validate it, and
    // drop the 80-column terminal layout that only suits in-game text.
    const json = arg === 'json';
    if (monacoEditor) {
      monacoEditor.updateOptions({ fontSize });
      monacoApi.editor.setModelLanguage(monacoEditor.getModel(), json ? 'json' : 'plaintext');
      monacoEditor.updateOptions({
        lineNumbers: json ? 'on' : 'off',
        wordWrap: json ? 'off' : 'bounded',
        rulers: json ? [] : [80],
      });
      monacoEditor.setValue(text || '');
    }
    plainBox().val(text || '');
    const plain = loadPlainPref() || !monacoEditor;
    $('#textedit-modal .plain-button').toggle(!!monacoEditor);
    $('#textedit-modal .editor').toggle(!plain);
    plainBox().toggle(plain);
    $('#textedit-modal .plain-button').attr('aria-pressed', plain ? 'true' : 'false');
    $('#textedit-modal').modal('show');
    if (plain) $('#textedit-modal').one('shown.bs.modal', () => plainBox().focus());

    if (arg === 'help') {
      $('#textedit-modal input').show();
      initHelpIds();
    } else {
      $('#textedit-modal input').hide();
    }

    $('#textedit-modal .save-button')
      .off()
      .click(function (e) {
        e.preventDefault();
        rpccmd('editor_save', editorValue());
      });

    $('#textedit-modal .cancel-button')
      .off()
      .click(function (e) {
        e.preventDefault();
        $('#textedit-modal').modal('hide');
      });
  });
});
