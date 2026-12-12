import React, { useState } from 'react';
import { t, addStrings } from '../../i18n.js';
import { reduceMotionOn, setReduceMotion } from '../../motion.js';
import SwitchButton from './SwitchButton.jsx';

// Motion: the client's own reduce-motion switch (motion.js), for a browser that
// lags on the combat glow and the pulsing gems, or a player who would rather not
// see them. Kept in this browser.

addStrings({
  en: {
    'cfg.page.motion': 'Motion',
    'mot.intro': 'Pulsing glows, gems and sliding panels. Kept in this browser.',
    'mot.reduce': 'Reduce motion: no pulsing or sliding, steady glows instead',
    'mot.reduce.hint': 'Turn it on if the client lags or the pulsing bothers you. It is also on when your system asks to reduce motion.',
  },
  ru: {
    'cfg.page.motion': 'Анимация',
    'mot.intro': 'Пульсирующее свечение, камни и выезжающие панели. Хранится в этом браузере.',
    'mot.reduce': 'Меньше движения: без пульсации и выезда, свечение ровное',
    'mot.reduce.hint': 'Включите, если клиент тормозит или пульсация мешает. Также включено, когда система просит уменьшить движение.',
  },
  ua: {
    'cfg.page.motion': 'Анімація',
    'mot.intro': 'Пульсуюче світіння, камені та панелі, що виїжджають. Зберігається в цьому браузері.',
    'mot.reduce': 'Менше руху: без пульсації та виїзду, світіння рівне',
    'mot.reduce.hint': 'Увімкніть, якщо клієнт гальмує або пульсація заважає. Також увімкнено, коли система просить зменшити рух.',
  },
});

export default function MotionPage({ lang }) {
  const [on, setOn] = useState(reduceMotionOn());
  return (
    <div className="ab trig">
      <div className="cfg-row-desc ab-intro">{t('mot.intro', lang)}</div>
      <div className="ab-item trig-mute">
        <span className="ab-name" id="mot-reduce-l" role="heading" aria-level={3}>
          {t('mot.reduce', lang)}
          <span className="cfg-row-desc"> {t('mot.reduce.hint', lang)}</span>
        </span>
        <SwitchButton
          on={on}
          labelledBy="mot-reduce-l"
          onToggle={() => {
            setReduceMotion(!on);
            setOn(!on);
          }}
        />
      </div>
    </div>
  );
}
