import './motion.css';

// Reduce motion: the client's own switch for the pulses, glows and slides, for a
// browser that lags on them or a player who would rather not see them. On, it puts
// html.reduce-motion, which motion.css treats like the system's
// prefers-reduced-motion: no animations or transitions, the same steady look the
// reduced-motion rules give. The system setting still works without it.
// Kept in this browser. Imported first from index.jsx, so the class is on before
// anything draws.

const KEY = 'mudjs.reduceMotion';

export function reduceMotionOn() {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch (e) {
    return false; // storage blocked: off
  }
}

// The switch or the system: what JS-driven effects (the login dragon) check.
export function motionReduced() {
  if (reduceMotionOn()) return true;
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {
    return false;
  }
}

function apply() {
  document.documentElement.classList.toggle('reduce-motion', reduceMotionOn());
}

export function setReduceMotion(on) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch (e) {
    /* storage blocked: nothing to remember it in */
  }
  apply();
}

apply();
