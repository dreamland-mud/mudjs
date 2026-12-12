import './motion.css';

// Reduce motion: the client's own switch for the pulses, glows and slides, for a
// browser that lags on them or a player who would rather not see them. On, it puts
// html.reduce-motion, which motion.css turns into no animations or transitions with
// the same steady look the prefers-reduced-motion rules give. The system's
// reduce-motion setting turns the class on too, so both paths look the same.
// The switch is kept in this browser (and for the session when storage is
// blocked), and other open tabs follow it. Imported first from index.jsx, so the
// class is on before anything draws.

const KEY = 'mudjs.reduceMotion';

function readSwitch() {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch (e) {
    return false; // storage blocked: off
  }
}

let switchOn = readSwitch();
const mql = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const listeners = new Set();

// The player's own switch.
export function reduceMotionOn() {
  return switchOn;
}

// The system asks for reduced motion.
export function systemReducesMotion() {
  return !!(mql && mql.matches);
}

// Either one: what JS-driven effects (the login dragon, smooth scrolls) check.
export function motionReduced() {
  return switchOn || systemReducesMotion();
}

// cb() whenever the switch or the system setting may have changed (it can fire
// with nothing changed: read motionReduced() and compare); returns the unsubscribe.
export function onMotionChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function apply() {
  document.documentElement.classList.toggle('reduce-motion', motionReduced());
  for (const cb of listeners) {
    try {
      cb();
    } catch (e) {
      /* one bad listener must not stop the rest */
    }
  }
}

export function setReduceMotion(on) {
  switchOn = !!on;
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch (e) {
    /* storage blocked: kept for this session only */
  }
  apply();
}

if (mql) {
  if (mql.addEventListener) mql.addEventListener('change', apply);
  else if (mql.addListener) mql.addListener(apply); // older Safari
}
window.addEventListener('storage', e => {
  if (e.key !== KEY && e.key !== null) return; // null = storage cleared
  switchOn = readSwitch();
  apply();
});

apply();
