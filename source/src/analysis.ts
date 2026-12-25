// Which phases get compared, and the data checks.
import { phaseRuns, sameLabel, toCsv, type Dataset, type PhaseRun } from './data.ts';
import { effects, mean, median, nap, sd, type Direction, type Effects, type Estimate, type Obs } from './stats.ts';

export type CompareMode = 'baseline' | 'adjacent';

export interface Comparison {
  tier: string;
  series: number;
  from: string;
  to: string;
  A: Obs[];
  B: Obs[];
  result: Effects;
}

const observed = (p: PhaseRun, s: number): Obs[] =>
  p.rows.flatMap((r) => (r.ys[s] === null ? [] : [{ x: r.x, y: r.ys[s] as number }]));

/** "Baseline 1", "Baseline 2" when a label repeats, so rows in a reversal design can be told apart. */
export function phaseNames(runs: PhaseRun[]): string[] {
  return runs.map((p, i) => {
    const same = runs.filter((q) => sameLabel(q.label, p.label));
    return same.length > 1 ? `${p.label} ${runs.slice(0, i + 1).filter((q) => sameLabel(q.label, p.label)).length}` : p.label;
  });
}

export function comparisons(d: Dataset, dirs: Direction[], mode: CompareMode): Comparison[] {
  return d.series.flatMap((_, s) =>
    d.tiers.flatMap((t) => {
      const runs = phaseRuns(t);
      const names = phaseNames(runs);
      return runs.slice(1).flatMap((to, i) => {
        const from = runs[i];
        if (mode === 'baseline' && (!sameLabel(from.label, runs[0].label) || sameLabel(to.label, runs[0].label))) return [];
        const A = observed(from, s);
        const B = observed(to, s);
        if (!A.length || !B.length) return [];
        return [{ tier: t.name, series: s, from: names[i], to: names[i + 1], A, B, result: effects(A, B, dirs[s]) }];
      });
    }),
  );
}

export interface PhaseSummary {
  tier: string;
  series: number;
  phase: string;
  n: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  sd: number | null;
}
export function summaries(d: Dataset): PhaseSummary[] {
  return d.series.flatMap((_, s) =>
    d.tiers.flatMap((t) => {
      const runs = phaseRuns(t);
      const names = phaseNames(runs);
      return runs.flatMap((p, i) => {
        const y = observed(p, s).map((o) => o.y);
        if (!y.length) return [];
        return [{
          tier: t.name, series: s, phase: names[i], n: y.length, mean: mean(y), median: median(y),
          min: Math.min(...y), max: Math.max(...y), sd: y.length > 1 ? sd(y) : null,
        }];
      });
    }),
  );
}

export type CheckState = 'ok' | 'some' | 'no' | 'info';
export interface Check {
  state: CheckState;
  title: string;
  detail: string;
}

/** Counts that chapter VI of the WWC Handbook v5.0 looks at. Not a rating. */
export function dataChecks(d: Dataset, s: number, dir: Direction): Check[] {
  const tiers = d.tiers.map((t) => {
    const runs = phaseRuns(t).filter((p) => observed(p, s).length);
    return { name: t.name || 'The case', runs, names: phaseNames(runs) };
  });
  const staggered = tiers.length > 1 && tiers.some((t) => t.runs.length > 1);
  const out: Check[] = [];

  if (staggered) {
    const phases = tiers.reduce((k, t) => k + t.runs.length, 0);
    out.push({
      state: phases >= 6 ? 'ok' : 'no',
      title: `${phases} phases across ${tiers.length} tiers`,
      detail: 'A multiple baseline needs at least 6.',
    });
    const starts = new Set(tiers.flatMap((t) => (t.runs[1] ? [t.runs[1].start] : [])));
    out.push({
      state: starts.size >= 3 ? 'ok' : 'no',
      title: `The first change comes at ${starts.size} different ${starts.size === 1 ? 'session' : 'sessions'}`,
      detail: 'A multiple baseline needs at least 3, so the effect can be shown at three points in time.',
    });
  } else {
    const runs = tiers.flatMap((t) => t.runs);
    const labels = [...new Set(runs.map((p) => p.label.trim().toLowerCase()))];
    const repeats = labels.map((l) => runs.filter((p) => sameLabel(p.label, l)).length);
    out.push({
      state: labels.length > 1 && repeats.filter((k) => k >= 2).length >= 2 ? 'ok' : 'no',
      title: `${runs.length} ${runs.length === 1 ? 'phase' : 'phases'} in this case`,
      detail: 'A reversal design needs at least 2 phases per condition (for example A-B-A-B). A single A-B change cannot rule out other causes.',
    });
  }

  const short: string[] = [];
  const middling: string[] = [];
  for (const t of tiers)
    t.runs.forEach((p, i) => {
      const y = observed(p, s).map((o) => o.y);
      const flat = y.length >= 3 && y.every((v) => v === y[0]);
      const where = `${tiers.length > 1 ? `${t.name}, ` : ''}${t.names[i]}: ${y.length}`;
      if (y.length < 3) short.push(where);
      else if (y.length < (i === 0 ? 6 : 5) && !flat) middling.push(where);
    });
  out.push(
    short.length
      ? { state: 'no', title: 'Some phases have fewer than 3 points', detail: short.join('; ') + '.' }
      : middling.length
        ? { state: 'some', title: 'Every phase has at least 3 points, but some miss the higher bar', detail: `The higher bar is 6 in the first baseline and 5 in later phases. ${middling.join('; ')}.` }
        : { state: 'ok', title: 'Every phase has enough points for the higher bar', detail: 'That is 6 in the first baseline and 5 in later phases, or at least 3 identical points.' },
  );

  const trending: string[] = [];
  const unknown: string[] = [];
  for (const t of tiers) {
    if (!t.runs[0]) continue;
    const y = observed(t.runs[0], s).map((o) => o.y);
    if (y.length >= 3 && y.every((v) => v === y[0])) continue;
    if (y.length < 4) {
      unknown.push(t.name);
      continue;
    }
    const v = nap(y.slice(0, -3), y.slice(-3), dir).est;
    if (v > 0.85) trending.push(`${t.name}: ${v.toFixed(2)}`);
  }
  out.push(
    trending.length
      ? { state: 'some', title: 'A baseline was already improving', detail: `NAP of the last 3 baseline points against the earlier ones is above 0.85. ${trending.join('; ')}. Look at Tau-BC and the graph before crediting the intervention.` }
      : unknown.length
        ? { state: 'info', title: 'Baseline trend could not be checked everywhere', detail: `It needs at least 4 baseline points. Too few in: ${unknown.join(', ')}.` }
        : { state: 'ok', title: 'No strong improving trend in any first baseline', detail: 'NAP of the last 3 baseline points against the earlier ones is 0.85 or less.' },
  );
  return out;
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? '' : Number(v.toFixed(6)));
const four = (e: Estimate | null) => [num(e?.est), num(e?.se), num(e?.lo), num(e?.hi)];

export function resultsCsv(d: Dataset, dirs: Direction[], rows: Comparison[]): string {
  const cols = (k: string) => [k, `${k}_SE`, `${k}_CI95_low`, `${k}_CI95_high`];
  return toCsv([
    ['tier', 'measure', 'improvement', 'phase_A', 'phase_B', 'n_A', 'n_B', 'mean_A', 'mean_B',
      ...cols('NAP'), ...cols('Tau'), ...cols('Tau_BC'), 'Tau_U', 'PND', 'PEM', 'IRD', ...cols('SMD')],
    ...rows.map((c) => [
      c.tier, d.series[c.series], dirs[c.series], c.from, c.to, c.A.length, c.B.length,
      num(mean(c.A.map((o) => o.y))), num(mean(c.B.map((o) => o.y))),
      ...four(c.result.nap), ...four(c.result.tau), ...four(c.result.tauBC),
      num(c.result.tauU), num(c.result.pnd), num(c.result.pem), num(c.result.ird), ...four(c.result.smd),
    ]),
  ]);
}
