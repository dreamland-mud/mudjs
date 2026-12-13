import React, { useEffect, useState } from 'react';
import { t, addStrings } from '../../i18n.js';
import { reduceMotionOn, systemReducesMotion, setReduceMotion, onMotionChange } from '../../motion.js';
import SwitchButton from './SwitchButton.jsx';

// Motion: the client's own reduce-motion switch (motion.js), for a browser that
// lags on the combat glow and the pulsing gems, or a player who would rather not
// see them. On, the screen glow becomes a thin rim and the gems lose their filter. When the system already asks to reduce motion, the switch shows on
// and is locked (aria-disabled, still reachable with Tab so a screen reader
// hears why): the system setting is what turns it off.

addStrings({
  en: {
    'cfg.page.motion': 'Motion',
    'mot.intro': 'Pulsing glows, gems and sliding panels. The switch is kept in this browser.',
    'mot.reduce': 'Reduce motion: nothing pulses, panels do not slide, the screen glow becomes a thin coloured frame',
    'mot.reduce.hint': 'Turn it on if the client lags or the pulsing bothers you.',
    'mot.reduce.sys': 'Your system asks to reduce motion, so it is on here too.',
  },
  ru: {
    'cfg.page.motion': 'Анимация',
    'mot.intro': 'Пульсирующее свечение, камни и выезжающие панели. Переключатель хранится в этом браузере.',
    'mot.reduce': 'Меньше движения: ничего не пульсирует, панели не выезжают, вместо свечения экрана тонкая цветная рамка',
    'mot.reduce.hint': 'Включите, если клиент тормозит или пульсация мешает.',
    'mot.reduce.sys': 'Ваша система просит уменьшить движение, поэтому здесь оно тоже уменьшено.',
  },
  ua: {
    'cfg.page.motion': 'Анімація',
    'mot.intro': 'Світіння, що пульсує, камені та висувні панелі. Перемикач зберігається в цьому браузері.',
    'mot.reduce': 'Менше руху: нічого не пульсує, панелі не виїжджають, замість світіння екрана тонка кольорова рамка',
    'mot.reduce.hint': 'Увімкніть, якщо клієнт гальмує або пульсація заважає.',
    'mot.reduce.sys': 'Ваша система просить зменшити рух, тому тут його теж зменшено.',
  },
});

export default function MotionPage({ lang }) {
  // Redraw on any change: the switch here, another tab, or the system setting.
  const [, bump] = useState(0);
  useEffect(() => onMotionChange(() => bump(n => n + 1)), []);
  const sys = systemReducesMotion();
  const on = sys || reduceMotionOn();
  return (
    <div className="ab trig">
      <div className="cfg-row-desc ab-intro">{t('mot.intro', lang)}</div>
      <div className="ab-item trig-mute">
        <span className="ab-name" id="mot-reduce-l" role="heading" aria-level={3}>
          {t('mot.reduce', lang)}
          <span className="cfg-row-desc"> {t(sys ? 'mot.reduce.sys' : 'mot.reduce.hint', lang)}</span>
        </span>
        <SwitchButton
          on={on}
          labelledBy="mot-reduce-l"
          aria-disabled={sys || undefined}
          onToggle={() => {
            if (!sys) setReduceMotion(!reduceMotionOn());
          }}
        />
      </div>
    </div>
  );
}
