// How fast the game answers: the time from each 'ping' frame to its 'pong',
// over the last KEEP answers. websock.js feeds it, the Connection page of the
// settings shows it, and a short summary goes to the server for 'config'.
//
// There is no "lost packets" figure: the socket runs over TCP, which resends a
// lost packet by itself, so a loss shows up here as a slow answer.

const KEEP = 20;
// A tab that slept through the answer measured its own nap, not the line.
const TOO_LONG = 15000;

let sent = [];
let samples = [];
let listeners = [];

const changed = () => listeners.forEach(fn => fn());

/** A ping has just left. */
export function pingSent(now) {
  sent.push(now);
}

/** An answer came. Pongs keep the order of their pings. The new sample, or null
 *  when the answer belongs to no ping or took longer than a live tab allows. */
export function pongCame(now) {
  if (!sent.length) return null;
  const ms = Math.round(now - sent.shift());
  if (ms < 0 || ms > TOO_LONG) return null;
  samples = samples.concat(ms).slice(-KEEP);
  changed();
  return ms;
}

/** A new socket never answers the pings of the old one. */
export function pingsDropped() {
  sent = [];
}

/** { last, average, worst, count }, or null before the first answer. */
export function pingStats() {
  if (!samples.length) return null;
  const sum = samples.reduce((a, b) => a + b, 0);
  return {
    last: samples[samples.length - 1],
    average: Math.round(sum / samples.length),
    worst: Math.max(...samples),
    count: samples.length,
  };
}

export function onPingChange(fn) {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter(one => one !== fn);
  };
}
