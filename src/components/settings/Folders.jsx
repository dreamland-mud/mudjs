import React, { useState } from 'react';
import { t } from '../../i18n.js';
import { groupByFolder, MAX_FOLDER } from '../../folders.js';
import SwitchButton from './SwitchButton.jsx';

// Folders on the Triggers and Aliases pages: the list drawn folder by folder,
// and the form field that puts an entry into one.

const STORE = 'settingsFoldersClosed';

function readClosed() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

/** The entries of one list, loose ones first. A folder opens and closes on its
 *  heading; which ones are closed is remembered in this browser. When onToggle
 *  is given, every folder also has a switch for all of it. */
export function FolderList({ id, items, folderOf, label, lang, renderItem, isOn, onToggle }) {
  const [closed, setClosed] = useState(readClosed);

  const flip = key => {
    const now = readClosed();
    const next = now.includes(key) ? now.filter(x => x !== key) : now.concat([key]);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch (e) {
      /* private mode: it still opens and closes until the page reloads */
    }
    setClosed(next);
  };

  return groupByFolder(items, folderOf).map(({ name, items: inside }, i) => {
    if (!inside.length) return null;
    if (!name)
      return (
        <ol key="" className="ab-list" role="list" aria-label={label}>
          {inside.map(renderItem)}
        </ol>
      );
    const key = id + '/' + name;
    const open = !closed.includes(key);
    const listId = 'folder-' + id + '-' + i;
    const on = !isOn || isOn(name);
    return (
      <div key={name} className={on ? 'fold' : 'fold fold-off'}>
        <div className="fold-head">
          <button
            type="button"
            className="fold-name"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => flip(key)}
          >
            <span className="fold-mark" aria-hidden="true">
              {open ? '▾' : '▸'}
            </span>
            <span className="fold-title">{name}</span>
            <span className="cfg-note">
              {inside.length}
              {on ? '' : ', ' + t('fd.off', lang)}
            </span>
          </button>
          {onToggle ? (
            <SwitchButton on={on} label={t('fd.switch', lang) + ': ' + name} onToggle={() => onToggle(name, !on)} />
          ) : null}
        </div>
        {open ? (
          <ol id={listId} className="ab-list" role="list" aria-label={label + ', ' + name}>
            {inside.map(renderItem)}
          </ol>
        ) : null}
      </div>
    );
  });
}

export function FolderField({ id, value, names, lang, onChange }) {
  return (
    <label className="ab-field" htmlFor={id}>
      <span className="cfg-note">{t('fd.field', lang)}</span>
      <input
        id={id}
        type="text"
        list={id + '-list'}
        value={value}
        maxLength={MAX_FOLDER}
        spellCheck={false}
        autoComplete="off"
        placeholder={t('fd.ph', lang)}
        onChange={e => onChange(e.target.value)}
      />
      <datalist id={id + '-list'}>
        {names.map(n => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </label>
  );
}
