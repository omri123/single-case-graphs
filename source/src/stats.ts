// Single-case effect sizes. Implemented from the cited papers; see docs/METHODS.md.

export type Direction = 'increase' | 'decrease';
export interface Estimate {
  est: number;
  se: number | null;
  lo: number | null;
  hi: number | null;
}
export interface Obs {
  x: number;
  y: number;
}

const Z = 1.959963984540054; // 97.5th percentile of the normal distribution

export const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export const mean = (v: number[]) => sum(v) / v.length;
export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
export function sd(v: number[]): number {
  const m = mean(v);
  return Math.sqrt(sum(v.map((y) => (y - m) ** 2)) / (v.length - 1));
}

/** Sign of b - a, treating differences that are only floating-point noise as ties. */
function compare(a: number, b: number): number {
  const d = b - a;
  return Math.abs(d) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) ? 0 : Math.sign(d);
}

const flip = (dir: Direction) => (dir === 'increase' ? 1 : -1);

/** Newcombe (2006), method 5: score-type interval for a Mann-Whitney probability. */
export function napInterval(nap: number, m: number, n: number): [number, number] {
  const h = (m + n) / 2 - 1;
  const gap = (t: number) =>
    (nap - t) ** 2 -
    ((Z * Z * t * (1 - t)) / (m * n)) * (1 + (h * (1 - t)) / (2 - t) + (h * t) / (1 + t));
  // gap > 0 outside the interval and < 0 inside it, so bisect between a point of each kind.
  const solve = (outside: number, inside: number) => {
    for (let i = 0; i < 100; i++) {
      const mid = (outside + inside) / 2;
      if (gap(mid) > 0) outside = mid;
      else inside = mid;
    }
    return (outside + inside) / 2;
  };
  const eps = 1e-9; // gap is exactly 0 at t = nap when nap is 0 or 1
  return [
    nap <= 0 ? 0 : solve(0, Math.min(nap, 1 - eps)),
    nap >= 1 ? 1 : solve(1, Math.max(nap, eps)),
  ];
}

/** Non-overlap of all pairs (Parker & Vannest 2009), with Sen's (1967) unbiased variance. */
export function nap(A: number[], B: number[], dir: Direction): Estimate {
  const m = A.length;
  const n = B.length;
  const q = A.map((a) => B.map((b) => (1 + flip(dir) * compare(a, b)) / 2));
  const est = sum(q.map(sum)) / (m * n);
  const [lo, hi] = napInterval(est, m, n);
  if (m < 2 || n < 2) return { est, se: null, lo: null, hi: null };
  // Keep the standard error above zero when there is no overlap at all: only the
  // t(1 - t) term is truncated, as in the reference software.
  const t = Math.min(Math.max(est, 1 / (2 * m * n)), 1 - 1 / (2 * m * n));
  const q1 = sum(q.map((r) => sum(r.map((v) => v - est)) ** 2)) / (m * n * n);
  const q2 = sum(B.map((_, j) => sum(q.map((r) => r[j] - est)) ** 2)) / (m * m * n);
  const q3 = sum(q.map((r) => sum(r.map((v) => (v - est) ** 2)))) / (m * n);
  const variance = (t * (1 - t) + n * q1 + m * q2 - 2 * q3) / ((m - 1) * (n - 1));
  return { est, se: Math.sqrt(Math.max(0, variance)), lo, hi };
}

/** Tau (non-overlap): NAP rescaled to run from -1 to 1. */
export function tau(A: number[], B: number[], dir: Direction): Estimate {
  const r = nap(A, B, dir);
  const scale = (v: number | null) => (v === null ? null : 2 * v - 1);
  return { est: 2 * r.est - 1, se: r.se === null ? null : 2 * r.se, lo: scale(r.lo), hi: scale(r.hi) };
}

/** Theil-Sen line: median pairwise slope, then median residual. */
export function theilSen(p: Obs[]): { slope: number; intercept: number } {
  const slopes: number[] = [];
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) slopes.push((p[j].y - p[i].y) / (p[j].x - p[i].x));
  const slope = slopes.length ? median(slopes) : 0;
  return { slope, intercept: median(p.map((o) => o.y - slope * o.x)) };
}

/** Baseline-corrected Tau (Tarlow 2017), always correcting, in non-overlap form. */
export function tauBC(A: Obs[], B: Obs[], dir: Direction): Estimate {
  const { slope } = theilSen(A);
  const x0 = A[0].x;
  const flat = (p: Obs[]) => p.map((o) => o.y - slope * (o.x - x0));
  return tau(flat(A), flat(B), dir);
}

/** Tau-U, "A versus B minus baseline trend" (Parker, Vannest, Davis & Sauber 2011). */
export function tauU(A: number[], B: number[], dir: Direction): number {
  let s = 0;
  A.forEach((a, i) => {
    for (const b of B) s += compare(a, b);
    for (let j = i + 1; j < A.length; j++) s -= compare(a, A[j]);
  });
  return (flip(dir) * s) / (A.length * B.length);
}

/** Share of B points beyond the best A point (Scruggs, Mastropieri & Casto 1987). */
export function pnd(A: number[], B: number[], dir: Direction): number {
  const best = dir === 'increase' ? Math.max(...A) : Math.min(...A);
  return B.filter((b) => flip(dir) * compare(best, b) > 0).length / B.length;
}

/** Share of B points beyond the A median, ties counting half (Ma 2006). */
export function pem(A: number[], B: number[], dir: Direction): number {
  const mid = median(A);
  return mean(B.map((b) => (1 + flip(dir) * compare(mid, b)) / 2));
}

/** Robust improvement rate difference (Parker, Vannest & Davis 2011), through PAND. */
export function ird(A: number[], B: number[], dir: Direction): number {
  const m = A.length;
  const n = B.length;
  const f = flip(dir);
  // Largest set of points in which every kept A point is worse than every kept B point.
  // The best cut sits at one of the data values, on either side of it.
  let kept = 0;
  for (const c of [...A, ...B]) {
    const s = (v: number) => f * compare(c, v);
    const upTo = A.filter((a) => s(a) <= 0).length + B.filter((b) => s(b) > 0).length;
    const below = A.filter((a) => s(a) < 0).length + B.filter((b) => s(b) >= 0).length;
    kept = Math.max(kept, upTo, below);
  }
  return 1 - ((m + n) * (m + n - kept)) / (2 * m * n);
}

/** Within-case standardized mean difference: baseline SD, Hedges-corrected. */
export function smd(A: number[], B: number[], dir: Direction): Estimate | null {
  const m = A.length;
  const n = B.length;
  if (m < 3 || n < 2) return null;
  const sA = sd(A);
  if (sA < 1e-12) return null;
  const c = 1 - 3 / (4 * m - 5);
  const d = (c * flip(dir) * (mean(B) - mean(A))) / sA;
  const se = c * Math.sqrt(1 / m + sd(B) ** 2 / (n * sA * sA) + (d * d) / (2 * (m - 1)));
  return { est: d, se, lo: d - Z * se, hi: d + Z * se };
}

export interface Effects {
  nap: Estimate;
  tau: Estimate;
  tauBC: Estimate | null;
  tauU: number;
  pnd: number;
  pem: number;
  ird: number;
  smd: Estimate | null;
}

export function effects(A: Obs[], B: Obs[], dir: Direction): Effects {
  const a = A.map((o) => o.y);
  const b = B.map((o) => o.y);
  return {
    nap: nap(a, b, dir),
    tau: tau(a, b, dir),
    tauBC: A.length >= 3 ? tauBC(A, B, dir) : null,
    tauU: tauU(a, b, dir),
    pnd: pnd(a, b, dir),
    pem: pem(a, b, dir),
    ird: ird(a, b, dir),
    smd: smd(a, b, dir),
  };
}
