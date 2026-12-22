// node test/ping.mjs -- the arithmetic of src/ping.js.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/ping.js', import.meta.url), 'utf8');
const p = await import('data:text/javascript,' + encodeURIComponent(src));

assert.equal(p.pingStats(), null);
assert.equal(p.pongCame(5), null, 'a pong nobody asked for');
p.pingSent(100);
p.pingSent(200);
assert.equal(p.pongCame(150), 50);
assert.equal(p.pongCame(350), 150, 'answers keep the order of the pings');
assert.deepEqual(p.pingStats(), { last: 150, average: 100, worst: 150, count: 2 });
p.pingSent(0);
assert.equal(p.pongCame(60000), null, 'a slept-through answer is not a sample');
p.pingSent(0);
p.pingsDropped();
assert.equal(p.pongCame(10), null, 'a new socket forgets the old pings');
let calls = 0;
const off = p.onPingChange(() => calls++);
for (let i = 0; i < 30; i++) {
  p.pingSent(0);
  p.pongCame(40);
}
assert.equal(calls, 30);
off();
assert.deepEqual(p.pingStats(), { last: 40, average: 40, worst: 40, count: 20 });
console.log('ping: OK');
