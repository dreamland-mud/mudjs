import React, { useEffect, useState } from 'react';
import { t, addStrings } from '../../i18n.js';
import { sendPing } from '../../websock.js';
import { pingStats, onPingChange } from '../../ping.js';

// Connection: how fast the game answers this browser (ping.js). While the page
// is open it asks every ASK_MS, otherwise the keepalive's own pings feed it.
// Not a live region: numbers that change every two seconds would talk over the
// game for a screen reader. They are read when the player walks to them.

const ASK_MS = 2000;

addStrings({
  en: {
    'cfg.page.connection': 'Connection',
    'con.intro': 'How long the game takes to answer this browser, over the last 20 checks. While this page is open it checks every two seconds.',
    'con.last': 'Last answer',
    'con.average': 'Average',
    'con.worst': 'Slowest',
    'con.ms': 'ms',
    'con.none': 'No answer yet.',
  },
  ru: {
    'cfg.page.connection': 'Связь',
    'con.intro': 'Сколько времени игра отвечает этому браузеру, по последним 20 проверкам. Пока страница открыта, проверка идет каждые две секунды.',
    'con.last': 'Последний ответ',
    'con.average': 'В среднем',
    'con.worst': 'Самый медленный',
    'con.ms': 'мс',
    'con.none': 'Ответа пока нет.',
  },
  ua: {
    'cfg.page.connection': 'Звʼязок',
    'con.intro': 'Скільки часу гра відповідає цьому браузеру, за останніми 20 перевірками. Поки сторінка відкрита, перевірка йде кожні дві секунди.',
    'con.last': 'Остання відповідь',
    'con.average': 'У середньому',
    'con.worst': 'Найповільніша',
    'con.ms': 'мс',
    'con.none': 'Відповіді ще немає.',
  },
});

export default function ConnectionPage({ lang, visible }) {
  const [, bump] = useState(0);
  useEffect(() => onPingChange(() => bump(n => n + 1)), []);
  useEffect(() => {
    if (!visible) return undefined;
    sendPing();
    const timer = setInterval(sendPing, ASK_MS);
    return () => clearInterval(timer);
  }, [visible]);

  const s = pingStats();
  return (
    <div className="ab trig">
      <div className="cfg-row-desc ab-intro">{t('con.intro', lang)}</div>
      {s ? (
        ['last', 'average', 'worst'].map(key => (
          <div className="ab-item trig-mute" key={key}>
            <span className="ab-name">{t('con.' + key, lang)}</span>
            <span>
              {s[key]} {t('con.ms', lang)}
            </span>
          </div>
        ))
      ) : (
        <div className="ab-item">{t('con.none', lang)}</div>
      )}
    </div>
  );
}
