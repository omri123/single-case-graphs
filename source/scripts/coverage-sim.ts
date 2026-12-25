// How often does the 95% NAP interval contain the true value? Results go in docs/VALIDATION.md.
import { napInterval, nap } from '../src/stats.ts';

let state = 20261225;
function uniform(): number {
  // mulberry32
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());

// A shift of d standard deviations between normal phases gives NAP = Phi(d / sqrt 2).
const shifts: [number, number][] = [[0, 0.5], [1, 0.760250], [2, 0.921350]];
const reps = 20000;
console.log('phi  n per phase  true NAP  coverage');
for (const phi of [0, 0.2, 0.4])
  for (const n of [5, 10, 20])
    for (const [d, truth] of shifts) {
      let hit = 0;
      for (let r = 0; r < reps; r++) {
        let e = normal();
        const y = Array.from({ length: 2 * n }, (_, i) => {
          if (i) e = phi * e + Math.sqrt(1 - phi * phi) * normal();
          return e + (i >= n ? d : 0);
        });
        const [lo, hi] = napInterval(nap(y.slice(0, n), y.slice(n), 'increase').est, n, n);
        if (lo <= truth && truth <= hi) hit++;
      }
      console.log(`${phi.toFixed(1)}  ${String(n).padStart(11)}  ${truth.toFixed(3)}     ${((100 * hit) / reps).toFixed(1)}%`);
    }
