// A small plot behind each comparison: the points, the best baseline value and the projected trend.
import type { Comparison } from './analysis.ts';
import { niceTicks } from './graph.ts';
import { median, theilSen, type Direction } from './stats.ts';

export function drawEvidence(c: Comparison, dir: Direction): string {
  const W = 420;
  const H = 190;
  const [l, r, t, b] = [40, W - 8, 8, H - 24];
  const all = [...c.A, ...c.B];
  const line = c.A.length >= 3 ? theilSen(c.A) : null;
  const ya = c.A.map((o) => o.y);
  const best = dir === 'increase' ? Math.max(...ya) : Math.min(...ya);
  const ys = all.map((o) => o.y);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (hi === lo) hi = lo + 1;
  const pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  const x0 = all[0].x - 0.5;
  const x1 = all[all.length - 1].x + 0.5;
  const px = (x: number) => (l + ((x - x0) / (x1 - x0)) * (r - l)).toFixed(1);
  const py = (y: number) => (b - ((y - lo) / (hi - lo)) * (b - t)).toFixed(1);
  const f = dir === 'increase' ? 1 : -1;
  const xc = px((c.A[c.A.length - 1].x + c.B[0].x) / 2);
  let s = '';
  for (const v of niceTicks(lo, hi, 4)) s += `<path d="M${l} ${py(v)}H${r}" class="grid"/><text x="${l - 5}" y="${Number(py(v)) + 4}" text-anchor="end">${v}</text>`;
  s += `<path d="M${xc} ${t}V${b}" class="change"/>`;
  s += `<path d="M${l} ${py(best)}H${r}" class="best"/>`;
  s += `<path d="M${l} ${py(median(ya))}H${r}" class="median"/>`;
  if (line) {
    // Keep the projection inside the plot.
    const at = (x: number) => line.intercept + line.slope * x;
    let xe = x1;
    for (const lim of line.slope ? [lo, hi] : []) {
      const cut = (lim - line.intercept) / line.slope;
      if (cut > c.A[0].x && cut < xe) xe = cut;
    }
    s += `<path d="M${px(c.A[0].x)} ${py(at(c.A[0].x))}L${px(xe)} ${py(at(xe))}" class="trend"/>`;
  }
  for (const o of c.A) s += `<circle cx="${px(o.x)}" cy="${py(o.y)}" r="4" class="a"/>`;
  for (const o of c.B) s += `<circle cx="${px(o.x)}" cy="${py(o.y)}" r="4" class="${f * (o.y - best) > 0 ? 'b' : 'overlap'}"/>`;
  const overlap = c.B.filter((o) => f * (o.y - best) <= 0).length;
  s += `<text x="${l}" y="${H - 6}">Session ${all[0].x}</text><text x="${r}" y="${H - 6}" text-anchor="end">Session ${all[all.length - 1].x}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.A.length} points in the first phase and ${c.B.length} in the second. ${overlap} of ${c.B.length} do not beat the best baseline point.">${s}</svg>`;
}
