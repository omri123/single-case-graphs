import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parseTable, type Dataset } from '../src/data';
import { defaults, drawFigure, niceTicks, type Figure } from '../src/graph';
import { withDpi } from '../src/export';

const load = (f: string) => parseTable(readFileSync(new URL(`../samples/${f}.csv`, import.meta.url), 'utf8'));
const points = (f: Figure, tier: number) => f.panels[tier].paths.flatMap((p) => p.points);

/** Horizontal position of a session, recovered from the drawn points themselves. */
function xOf(d: Dataset, f: Figure) {
  const rows = d.tiers[0].rows.filter((r) => r.ys[0] !== null);
  const pts = points(f, 0).filter((_, i) => i < rows.length * d.series.length);
  const [a, b] = [rows[0], rows[rows.length - 1]];
  const xa = Math.min(...pts.map((p) => p.x));
  const xb = Math.max(...pts.map((p) => p.x));
  return (x: number) => xa + ((x - a.x) / (b.x - a.x)) * (xb - xa);
}

test.each(['multiple-baseline', 'reversal', 'two-measures'])('%s: phase lines are halfway between sessions', (name) => {
  const d = load(name);
  const f = drawFigure(d, defaults);
  const x = xOf(d, f);
  d.tiers.forEach((t, i) => {
    expect(f.panels[i].changes).toHaveLength(t.phases.length - 1);
    t.phases.slice(1).forEach((p, k) => {
      const before = Math.max(...t.rows.filter((r) => r.x < p.start).map((r) => r.x));
      expect(f.panels[i].changes[k]).toBeCloseTo(x((before + p.start) / 2), 2);
    });
  });
});

test('linked phase lines form one unbroken staircase through every tier', () => {
  const f = drawFigure(load('multiple-baseline'), defaults);
  expect(f.phaseLines).toHaveLength(1);
  const [chain] = f.phaseLines;
  // Each step is purely horizontal or purely vertical, so the pieces meet exactly.
  chain.slice(1).forEach((p, i) => expect(Math.min(Math.abs(p.x - chain[i].x), Math.abs(p.y - chain[i].y))).toBeLessThan(0.01));
  f.panels.forEach((p) => expect(chain.some((q) => q.x === p.changes[0] && q.y === p.bottom)).toBe(true));
  expect(chain[0].y).toBe(f.panels[0].top);
});

test('a tier without the change ends the line; other changes still link', () => {
  const d = parseTable('case,session,phase,value\nx,1,A,1\nx,2,B,2\nx,3,A,1\nx,4,B,2\ny,1,A,1\ny,2,A,1\ny,3,B,2\ny,4,B,2');
  const f = drawFigure(d, defaults);
  expect(f.phaseLines.map((l) => l.length)).toEqual([5, 2, 2]);
});

test('data paths never cross a phase change or a missed session', () => {
  const d = load('multiple-baseline');
  const f = drawFigure(d, defaults);
  f.panels.forEach((p) => p.paths.forEach((path) => p.changes.forEach((c) => expect(path.points.every((q) => q.x < c) || path.points.every((q) => q.x > c)).toBe(true))));
  expect(f.panels.map((p) => p.paths.length)).toEqual([2, 3, 2]); // Ben missed a session
  expect(drawFigure(d, { ...defaults, breakAtMissed: false }).panels.map((p) => p.paths.length)).toEqual([2, 2, 2]);
});

test('every value is drawn, inside its panel, at the right height', () => {
  for (const name of ['multiple-baseline', 'reversal', 'two-measures']) {
    const d = load(name);
    for (const yMax of [null, 1, 500]) {
      const f = drawFigure(d, { ...defaults, yMax });
      d.tiers.forEach((t, i) => {
        const vals = t.rows.flatMap((r) => r.ys.filter((y) => y !== null));
        const pts = points(f, i);
        expect(pts).toHaveLength(vals.length);
        for (const p of pts) {
          expect(p.y).toBeGreaterThanOrEqual(f.panels[i].top);
          expect(p.y).toBeLessThanOrEqual(f.panels[i].bottom);
        }
        // Heights are a straight-line function of the values.
        const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
        const ys = pts.map((p) => p.y).sort((a, b) => b - a);
        [...vals].sort((a, b) => a - b).forEach((v, k) => expect(ys[k]).toBeCloseTo(ys[0] + ((v - lo) / (hi - lo)) * (ys[ys.length - 1] - ys[0]), 6));
      });
    }
  }
});

test('odd data still draws finite numbers', () => {
  for (const t of [
    'session,phase,value\n1,A,5',
    'session,phase,value\n1,A,0\n2,B,0',
    'session,phase,value\n1,A,-5\n2,A,-7\n3,B,-1',
    'session,phase,value\n1000,A,0.0001\n1001,B,0.0003',
    'session,phase,value\n1,A,1e6\n2,B,3e6',
  ]) {
    const { svg } = drawFigure(parseTable(t), { ...defaults, level: 'mean', trend: true });
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  }
});

test('labels are escaped', () => {
  const { svg } = drawFigure(parseTable('case,session,phase,value\n<b>x</b>,1,"A & ""B""",1\n<b>x</b>,2,<script>,2'), defaults);
  expect(svg).not.toContain('<b>');
  expect(svg).not.toContain('<script>');
});

test('ticks', () => {
  expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
  expect(niceTicks(0, 0.3, 3)).toEqual([0, 0.1, 0.2, 0.3]);
  expect(niceTicks(-5, 5, 2)).toEqual([-5, 0, 5]);
});

test('PNG resolution is stored right after the header, with a valid checksum', () => {
  const png = new Uint8Array(60).fill(7);
  const out = withDpi(png, 300);
  expect(out.length).toBe(81);
  // Known bytes of a pHYs chunk for 11811 pixels per metre (300 dpi).
  expect(Buffer.from(out.subarray(33, 54)).toString('hex')).toBe('000000097048597300002e2300002e230178a53f76');
});
