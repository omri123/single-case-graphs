import { expect, test } from 'vitest';
import cases from '../reference/expected.json';
import { effects, napInterval, tauBC, type Direction } from '../src/stats';

const obs = (v: number[], from: number) => v.map((y, i) => ({ x: from + i, y }));
const TOL = 1e-6;

test('there are enough reference cases', () => expect(cases.length).toBeGreaterThanOrEqual(200));

const worst: Record<string, number> = {};
function check(key: string, name: string, got: number | null | undefined, want: number | null, tol = TOL) {
  if (want === null) return;
  const diff = Math.abs((got ?? NaN) - want);
  worst[key] = Math.max(worst[key] ?? 0, diff);
  if (!(diff <= tol)) throw new Error(`${name}: ${key} is ${got}, reference ${want}`);
}

test.each(['nap', 'tau', 'tauBC', 'smd'] as const)('%s estimate and standard error match the reference', (k) => {
  for (const c of cases) {
    const e = effects(obs(c.A, 1), obs(c.B, c.A.length + 1), c.dir as Direction)[k];
    if (k === 'smd' && e === null) continue; // no baseline variability: not defined
    // Tau-BC is judged against exact arithmetic: the package loses some ties to rounding.
    const want = k === 'tauBC' ? c.tauBCexact : c[k];
    check(`${k}.est`, c.name, e?.est, want[0]);
    check(`${k}.se`, c.name, e?.se, want[1]);
    if (k === 'smd') {
      check('smd.lo', c.name, e?.lo, c.smd[2]);
      check('smd.hi', c.name, e?.hi, c.smd[3]);
    }
  }
});

test.each(['tauU', 'pnd', 'pem', 'ird'] as const)('%s matches the reference', (k) => {
  for (const c of cases)
    check(k, c.name, effects(obs(c.A, 1), obs(c.B, c.A.length + 1), c.dir as Direction)[k], c[k]);
});

test('NAP and Tau intervals match an independent solution of the published equation', () => {
  for (const c of cases) {
    const e = effects(obs(c.A, 1), obs(c.B, c.A.length + 1), c.dir as Direction);
    check('nap.lo', c.name, e.nap.lo, c.napCI[0]);
    check('nap.hi', c.name, e.nap.hi, c.napCI[1]);
    check('tau.lo', c.name, e.tau.lo, 2 * c.napCI[0]! - 1);
    check('tau.hi', c.name, e.tau.hi, 2 * c.napCI[1]! - 1);
    // The package's own solver is loose, and degenerate at full non-overlap.
    if (e.nap.est > 0 && e.nap.est < 1) {
      check('nap.lo vs package', c.name, e.nap.lo, c.nap[2], 1e-4);
      check('nap.hi vs package', c.name, e.nap.hi, c.nap[3], 1e-4);
    }
  }
});

test('complete non-overlap still gives an interval with width', () => {
  const [lo, hi] = napInterval(1, 5, 5);
  expect(hi).toBe(1);
  expect(lo).toBeGreaterThan(0.5);
  expect(lo).toBeLessThan(0.9);
});

test('Tau-BC removes a baseline trend that simply continues, even with missed sessions', () => {
  const line = (x: number) => ({ x, y: 0.1 * x + 3 });
  expect(tauBC([1, 2, 5, 6].map(line), [9, 10, 14].map(line), 'increase').est).toBe(0);
});

test('undefined results are null, not NaN', () => {
  const e = effects(obs([0, 0, 0], 1), obs([5], 4), 'increase');
  expect(e.smd).toBeNull();
  expect(e.nap).toEqual({ est: 1, se: null, lo: null, hi: null });
  expect(effects(obs([1], 1), obs([2, 3], 2), 'increase').tauBC).toBeNull();
});

test('worst differences (for docs/VALIDATION.md)', () => console.log(JSON.stringify(worst, null, 1)));
