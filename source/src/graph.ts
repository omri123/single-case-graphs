// The figure: a pure function from data and options to SVG. All lengths are points (1/72 inch).
import { phaseRuns, sameLabel, type Dataset, type PhaseRun, type Tier } from './data.ts';
import { mean, median } from './stats.ts';

export interface GraphOptions {
  xLabel: string;
  yLabel: string;
  /** Figure width in inches. */
  width: number;
  /** Height of one panel in inches. */
  panelHeight: number;
  fontSize: number;
  font: string;
  yMin: number | null;
  yMax: number | null;
  sharedY: boolean;
  raiseZero: boolean;
  dashedPhaseLines: boolean;
  breakAtMissed: boolean;
  level: 'none' | 'mean' | 'median';
  trend: boolean;
}

export const defaults: GraphOptions = {
  xLabel: 'Sessions', yLabel: '', width: 6.5, panelHeight: 1.6, fontSize: 9, font: 'Arial',
  yMin: null, yMax: null, sharedY: true, raiseZero: true, dashedPhaseLines: false,
  breakAtMissed: true, level: 'none', trend: false,
};

export interface Pt {
  x: number;
  y: number;
}
export interface Panel {
  tier: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** x of each phase-change line. */
  changes: number[];
  /** One entry per unbroken piece of data path. */
  paths: { series: number; phase: number; points: Pt[] }[];
}
export interface Figure {
  svg: string;
  width: number;
  height: number;
  panels: Panel[];
  /** Phase-change lines, each a chain of points running through one or more panels. */
  phaseLines: Pt[][];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r2 = (v: number) => String(Math.round(v * 100) / 100);

/** Rough text width for Arial-like fonts; errs on the wide side. */
export function textWidth(s: string, size: number): number {
  let w = 0;
  for (const c of s) w += /[iljtfrI.,:;'|! ]/.test(c) ? 0.31 : /[mwMW@%]/.test(c) ? 0.9 : /[A-Z]/.test(c) ? 0.7 : c > '\u2e80' ? 1 : 0.56;
  return w * size;
}

export function niceTicks(lo: number, hi: number, target: number): number[] {
  const raw = (hi - lo) / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.999)!;
  const ticks: number[] = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) ticks.push(Number((k * step).toPrecision(12)));
  return ticks;
}

function wrap(label: string, width: number, size: number): string[] {
  const lines: string[] = [];
  for (const word of label.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && textWidth(`${last} ${word}`, size) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

interface Label {
  lines: string[];
  x: number;
  row: number;
}
/** Condition labels centred over their phases, moved up a row when neighbours would touch. */
function placeLabels(runs: PhaseRun[], edges: number[], size: number, min: number, max: number) {
  const ends: number[] = [];
  const labels = runs.map((p, i): Label => {
    const lines = wrap(p.label, Math.max(edges[i + 1] - edges[i] - 4, 0), size);
    const half = Math.max(0, ...lines.map((l) => textWidth(l, size))) / 2;
    const x = Math.max(min + half, Math.min(max - half, (edges[i] + edges[i + 1]) / 2));
    let row = ends.findIndex((e) => e + 4 <= x - half);
    if (row < 0) row = ends.length;
    ends[row] = x + half;
    return { lines, x, row };
  });
  const depth = ends.map((_, k) => Math.max(...labels.filter((l) => l.row === k).map((l) => l.lines.length)));
  return { labels, depth, lineCount: depth.reduce((a, b) => a + b, 0) };
}

function marker(series: number, { x, y }: Pt, s: number): string {
  const ink = 'stroke="#000" stroke-width="0.9"';
  const cx = r2(x);
  const cy = r2(y);
  if (series === 0) return `<circle cx="${cx}" cy="${cy}" r="${r2(s)}" fill="#000" ${ink}/>`;
  if (series === 1) return `<circle cx="${cx}" cy="${cy}" r="${r2(s)}" fill="#fff" ${ink}/>`;
  if (series === 2) return `<path d="M${cx} ${r2(y - s * 1.3)}l${r2(s * 1.2)} ${r2(s * 2.1)}h${r2(-s * 2.4)}z" fill="#000" ${ink}/>`;
  return `<rect x="${r2(x - s)}" y="${r2(y - s)}" width="${r2(2 * s)}" height="${r2(2 * s)}" fill="#fff" ${ink}/>`;
}

const values = (t: Tier) => t.rows.flatMap((r) => r.ys.filter((y): y is number => y !== null));

export function drawFigure(d: Dataset, o: GraphOptions): Figure {
  const fs = o.fontSize;
  const line = fs * 1.2;
  const W = o.width * 72;
  const H = o.panelHeight * 72;
  const runs = d.tiers.map(phaseRuns);
  const out: string[] = [];
  const text = (s: string, x: number, y: number, extra = '') => out.push(`<text x="${r2(x)}" y="${r2(y)}" ${extra}>${esc(s)}</text>`);
  const stroke = (pts: Pt[], extra: string) =>
    out.push(`<polyline points="${pts.map((p) => `${r2(p.x)},${r2(p.y)}`).join(' ')}" fill="none" stroke="#000" ${extra}/>`);

  // Vertical scales. Typed limits never hide data: they widen to include it.
  const range = (tiers: Tier[]) => {
    const v = tiers.flatMap(values);
    let lo = Math.min(o.yMin ?? Math.min(0, ...v), ...v);
    let hi = Math.max(o.yMax ?? -Infinity, ...v);
    if (hi <= lo) hi = lo + 1;
    const ticks = niceTicks(lo, hi, Math.max(2, Math.min(5, H / (fs * 2.2))));
    const step = ticks.length > 1 ? ticks[1] - ticks[0] : hi - lo;
    if (o.yMax === null || o.yMax < hi) hi = Math.ceil(hi / step - 1e-9) * step;
    if (o.yMin === null || o.yMin > lo) lo = Math.floor(lo / step + 1e-9) * step;
    return { lo, hi, ticks: niceTicks(lo, hi, (hi - lo) / step), zero: v.includes(0) && lo === 0 };
  };
  const all = range(d.tiers);
  const scales = d.tiers.map((t) => (o.sharedY ? all : range([t])));
  const tickText = (v: number) => (Math.abs(v) >= 10000 && Math.abs(v) < 1e15 ? v.toLocaleString('en-US') : String(v)).replace('-', '\u2212');

  const tickLen = 3.5;
  const tickWidth = Math.max(...scales.flatMap((s) => s.ticks.map((v) => textWidth(tickText(v), fs))));
  const left = (o.yLabel ? line + 6 : 4) + tickWidth + tickLen + 3;
  const right = W - 6;

  // Horizontal scale, shared by every panel.
  const xs = d.tiers.flatMap((t) => t.rows.map((r) => r.x));
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const pad = Math.max((x1 - x0) * 0.02, 0.6);
  const from = x0 > 0 && x0 - pad < 1 ? 0 : x0 - pad;
  const px = (x: number) => left + ((x - from) / (x1 + pad - from)) * (right - left);
  const room = (right - left) / (textWidth(tickText(Math.round(x1)), fs) + 7);
  const xTicks = niceTicks(from, x1, Math.min(room, 25)).filter((v) => Number.isInteger(v) && v >= Math.min(x0, 1) && v >= from);
  const gapBetween = Math.min(...d.tiers.flatMap((t) => t.rows.slice(1).map((r, i) => r.x - t.rows[i].x)), x1 - x0 || 1);
  const size = Math.max(1.3, Math.min(2.6, (px(gapBetween) - px(0)) * 0.32));

  const changes = runs.map((rs) =>
    rs.slice(1).map((p, i) => px((rs[i].rows[rs[i].rows.length - 1].x + p.rows[0].x) / 2)),
  );
  const headers = runs.map((rs, i) => placeLabels(rs, [left, ...changes[i], right], fs, left, W - 2));
  const sameAsTop = (i: number) => i > 0 && runs[i].length === runs[0].length && runs[i].every((p, k) => sameLabel(p.label, runs[0][k].label));

  // Panels, top to bottom.
  const inset = Math.min(8, H * 0.08);
  const panels: Panel[] = [];
  const tierLabels: (() => void)[] = []; // drawn last, so no line runs through them
  let y = 4;
  d.tiers.forEach((t, i) => {
    const labelled = !sameAsTop(i);
    const joint = i ? y + 5 : y;
    y = i ? joint + 5 : y;
    if (labelled) {
      const h = headers[i];
      for (const l of h.labels) {
        // Row 0 sits closest to the panel.
        const below = h.depth.slice(0, l.row).reduce((a, b) => a + b, 0);
        const base = y + (h.lineCount - below - l.lines.length) * line + fs;
        l.lines.forEach((s, k) => text(s, l.x, base + k * line, 'text-anchor="middle"'));
      }
      y += h.lineCount * line + 3;
    }
    const top = y;
    const bottom = top + H;
    const s = scales[i];
    const floor = bottom - (o.raiseZero && s.zero ? inset : 0);
    const py = (v: number) => floor - ((v - s.lo) / (s.hi - s.lo)) * (floor - top - size - 1);

    // Axes with outward ticks.
    stroke([{ x: left, y: top }, { x: left, y: bottom }, { x: right, y: bottom }], 'stroke-width="1"');
    for (const v of s.ticks) {
      stroke([{ x: left - tickLen, y: py(v) }, { x: left, y: py(v) }], 'stroke-width="1"');
      text(tickText(v), left - tickLen - 3, py(v) + fs * 0.35, 'text-anchor="end"');
    }
    const last = i === d.tiers.length - 1;
    for (const v of xTicks) {
      stroke([{ x: px(v), y: bottom }, { x: px(v), y: bottom + tickLen }], 'stroke-width="1"');
      if (last) text(tickText(v), px(v), bottom + tickLen + fs + 1, 'text-anchor="middle"');
    }

    const paths: Panel['paths'] = [];
    runs[i].forEach((p, k) => {
      d.series.forEach((_, sIdx) => {
        const seen = p.rows.filter((r) => r.ys[sIdx] !== null);
        const vals = seen.map((r) => r.ys[sIdx] as number);
        if (vals.length && o.level !== 'none') {
          const v = py(o.level === 'mean' ? mean(vals) : median(vals));
          stroke([{ x: px(seen[0].x), y: v }, { x: px(seen[seen.length - 1].x), y: v }], 'stroke-width="0.9" stroke-dasharray="1.5 2" data-role="level"');
        }
        if (o.trend && vals.length >= 3) {
          const mx = mean(seen.map((r) => r.x));
          const my = mean(vals);
          const slope = seen.reduce((a, r, j) => a + (r.x - mx) * (vals[j] - my), 0) / seen.reduce((a, r) => a + (r.x - mx) ** 2, 0);
          // Cut the line where it would leave the panel.
          const at = (x: number) => ({ x: px(x), y: py(Math.max(s.lo, Math.min(s.hi, my + slope * (x - mx)))) });
          let a = seen[0].x;
          let b = seen[seen.length - 1].x;
          for (const lim of slope ? [s.lo, s.hi] : []) {
            const cut = mx + (lim - my) / slope;
            if (cut > a && cut < mx) a = cut;
            if (cut < b && cut > mx) b = cut;
          }
          stroke([at(a), at(b)], 'stroke-width="0.9" stroke-dasharray="5 2.5" data-role="trend"');
        }
        let piece: Pt[] = [];
        const flush = () => {
          if (piece.length) paths.push({ series: sIdx, phase: k, points: piece });
          piece = [];
        };
        for (const r of p.rows) {
          const v = r.ys[sIdx];
          if (v !== null) piece.push({ x: px(r.x), y: py(v) });
          else if (o.breakAtMissed) flush();
        }
        flush();
      });
    });
    for (const p of paths) if (p.points.length > 1) stroke(p.points, `stroke-width="1" stroke-linejoin="round" data-role="path"${p.series === 2 ? ' stroke-dasharray="4 2"' : ''}`);
    for (const p of paths) for (const q of p.points) out.push(marker(p.series, q, size));

    const panel: Panel = { tier: t.name, left, right, top, bottom, changes: changes[i], paths };
    panels.push(panel);
    if (t.name) {
      const w = textWidth(t.name, fs) + 8;
      const h = fs + 6;
      const spot = freeCorner(panel, w, h, floor);
      tierLabels.push(() => {
        out.push(`<rect x="${r2(spot.x)}" y="${r2(spot.y)}" width="${r2(w)}" height="${r2(h)}" fill="#fff" stroke="#000" stroke-width="0.75"/>`);
        text(t.name, spot.x + w / 2, spot.y + h / 2 + fs * 0.35, 'text-anchor="middle" data-role="tier"');
      });
    }
    y = bottom + tickLen;
  });

  // Phase-change lines. The k-th change of one tier is linked to the k-th change of the next.
  const phaseLines: Pt[][] = [];
  const open = new Map<number, Pt[]>();
  panels.forEach((p, i) => {
    p.changes.forEach((x, k) => {
      const chain = open.get(k);
      if (chain) {
        const turn = panels[i - 1].bottom + tickLen + 5;
        chain.push({ x: chain[chain.length - 1].x, y: turn }, { x, y: turn }, { x, y: p.bottom });
      } else {
        const fresh = [{ x, y: p.top }, { x, y: p.bottom }];
        open.set(k, fresh);
        phaseLines.push(fresh);
      }
    });
    for (const k of [...open.keys()]) if (k >= p.changes.length) open.delete(k);
  });
  for (const pts of phaseLines) stroke(pts, `stroke-width="1" data-role="phase-line"${o.dashedPhaseLines ? ' stroke-dasharray="4 2.5"' : ''}`);
  for (const draw of tierLabels) draw();

  // Axis titles and, with several data paths, a legend.
  y += fs + 4;
  if (o.xLabel) {
    y += line;
    text(o.xLabel, (left + right) / 2, y, 'text-anchor="middle"');
  }
  if (o.yLabel) {
    const mid = (panels[0].top + panels[panels.length - 1].bottom) / 2;
    text(o.yLabel, fs + 1, mid, `text-anchor="middle" transform="rotate(-90 ${r2(fs + 1)} ${r2(mid)})"`);
  }
  if (d.series.length > 1) {
    y += line + 5;
    const widths = d.series.map((s) => 26 + textWidth(s, fs) + 12);
    const rows: number[][] = [[]];
    d.series.forEach((_, i) => {
      const row = rows[rows.length - 1];
      if (row.length && row.reduce((a, j) => a + widths[j], widths[i]) > W - left) rows.push([i]);
      else row.push(i);
    });
    rows.forEach((row, k) => {
      if (k) y += line + 2;
      let x = (left + right) / 2 - row.reduce((a, i) => a + widths[i], 0) / 2;
      for (const i of row) {
        const my = y - fs * 0.35;
        stroke([{ x, y: my }, { x: x + 20, y: my }], `stroke-width="1"${i === 2 ? ' stroke-dasharray="4 2"' : ''}`);
        out.push(marker(i, { x: x + 10, y: my }, Math.max(size, 2)));
        text(d.series[i], x + 25, y);
        x += widths[i];
      }
    });
  }
  const height = y + 6;
  const names = d.tiers.map((t) => t.name).filter(Boolean).join(', ');
  const desc = `Line graph with ${d.tiers.length} ${d.tiers.length === 1 ? 'panel' : 'panels'}${names ? ` (${names})` : ''}. Phases: ${runs[0].map((p) => p.label).join(', ')}.`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(W / 72)}in" height="${r2(height / 72)}in" viewBox="0 0 ${r2(W)} ${r2(height)}" ` +
    `role="img" aria-label="${esc(desc)}" font-family="${esc(o.font)}, Helvetica, sans-serif" font-size="${r2(fs)}" fill="#000">` +
    `<rect width="100%" height="100%" fill="#fff"/>${out.join('')}</svg>`;
  return { svg, width: W, height, panels, phaseLines };
}

/** The corner of the panel where a tier label covers the least data. */
function freeCorner(p: Panel, w: number, h: number, floor: number): Pt {
  const low = Math.min(floor, p.bottom - 2) - h - 3;
  const mid = (p.top + p.bottom - h) / 2;
  const spots: Pt[] = [];
  for (const y of [low, p.top + 2, mid]) for (const x of [p.right - w - 2, p.left + 5]) spots.push({ x, y });
  const dots: Pt[] = [];
  for (const { points } of p.paths)
    points.forEach((q, i) => {
      const n = points[i + 1] ?? q;
      for (let k = 0; k < 8; k++) dots.push({ x: q.x + ((n.x - q.x) * k) / 8, y: q.y + ((n.y - q.y) * k) / 8 });
    });
  const cost = (s: Pt) =>
    dots.filter((q) => q.x > s.x - 4 && q.x < s.x + w + 4 && q.y > s.y - 4 && q.y < s.y + h + 4).length +
    p.changes.filter((x) => x > s.x - 2 && x < s.x + w + 2).length * 20;
  return spots.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}
