// Turning pasted or uploaded tables into a dataset.

export interface Row {
  x: number;
  ys: (number | null)[];
}
export interface Phase {
  label: string;
  /** First session of the phase. */
  start: number;
}
export interface Tier {
  name: string;
  rows: Row[];
  phases: Phase[];
}
export interface Dataset {
  tiers: Tier[];
  series: string[];
  xLabel: string;
  notes: string[];
}
export type DateMode = 'order' | 'days';

export class DataError extends Error {}

export const LIMITS = { tiers: 12, series: 4, rows: 2000 };

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_]+/g, ' ');
const SESSION = /^(session|sessions|session (number|no\.?|#)|date|day|days|week|weeks|observation|time|trial|probe|x)$/;
const TIER = /^(participant|participants|case|tier|student|client|child|learner|subject|name|setting|behavior|behaviour|id|leg)$/;
const PHASE = /^(phase|condition|phases|conditions)$/;
const MISSING = /^(|-|–|—|\.|na|n\/a|nan|missing|absent)$/i;

/** Split delimited text into cells. Quotes may contain delimiters and line breaks. */
export function splitTable(text: string): { cells: string[][]; delimiter: string } {
  const firstLine = text.replace(/^\uFEFF/, '').trimStart().split(/\r?\n|\r/, 1)[0];
  const count = (d: string) => firstLine.split(d).length;
  const delimiter = ['\t', ';', ','].reduce((a, b) => (count(b) > count(a) ? b : a));
  const cells: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') cell += src[i++];
      else quoted = false;
    } else if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === delimiter || c === '\n') {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') {
        if (row.some((v) => v !== '')) cells.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (quoted) throw new DataError('A quotation mark is opened but never closed. Check the cells that contain quotes.');
  return { cells, delimiter };
}

/** A number, null for a missed session, or undefined if the text is neither. */
export function parseValue(raw: string, decimalComma: boolean): number | null | undefined {
  let s = raw.trim();
  if (MISSING.test(s)) return null;
  s = s.replace(/\s*%$/, '').replace(/^−/, '-');
  if (decimalComma && /^[+-]?\d*,\d+$/.test(s)) s = s.replace(',', '.');
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : undefined;
}

const DAY = 86400000;
function utcDay(y: number, m: number, d: number): number | null {
  if (y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.getTime() / DAY : null;
}

/** Day numbers if every label is a date, otherwise null. */
function parseDates(labels: string[], notes: string[]): number[] | null {
  const iso = labels.map((l) => /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(l));
  if (iso.every(Boolean)) {
    const days = iso.map((m) => utcDay(+m![1], +m![2], +m![3]));
    return days.includes(null) ? null : (days as number[]);
  }
  const parts = labels.map((l) => /^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})$/.exec(l));
  if (!parts.every(Boolean)) return null;
  const monthFirst = parts.map((p) => utcDay(+p![3], +p![1], +p![2]));
  const dayFirst = parts.map((p) => utcDay(+p![3], +p![2], +p![1]));
  if (!monthFirst.includes(null)) {
    if (!dayFirst.includes(null))
      notes.push('Dates such as 3/4 were read as month/day. If yours are day/month, use the form 2026-04-03 instead.');
    return monthFirst as number[];
  }
  return dayFirst.includes(null) ? null : (dayFirst as number[]);
}

/** One number per distinct session label. */
function sessionScale(labels: string[], header: string, mode: DateMode, notes: string[]) {
  const distinct = [...new Set(labels)];
  const numbers = distinct.map((l) => parseValue(l, false));
  if (numbers.every((v) => typeof v === 'number'))
    return { at: new Map(distinct.map((l, i) => [l, numbers[i] as number])), dates: false, label: header };
  const days = parseDates(distinct, notes);
  if (days) {
    const sorted = [...new Set(days)].sort((a, b) => a - b);
    const first = new Date(sorted[0] * DAY).toISOString().slice(0, 10);
    notes.push(
      mode === 'days'
        ? `Dates were turned into calendar days. Day 1 is ${first}.`
        : `Dates were numbered in order as sessions. Session 1 is ${first}.`,
    );
    const at = (d: number) => (mode === 'days' ? d - sorted[0] + 1 : sorted.indexOf(d) + 1);
    return { at: new Map(distinct.map((l, i) => [l, at(days[i])])), dates: true, label: mode === 'days' ? 'Days' : 'Sessions' };
  }
  const odd = distinct.find((_, i) => typeof numbers[i] !== 'number');
  if (numbers.some((v) => typeof v === 'number'))
    throw new DataError(`Session "${odd}" is not a number, but other sessions are. Make them all numbers, or all dates.`);
  notes.push('Session names are not numbers or dates, so sessions were numbered in the order they appear.');
  return { at: new Map(distinct.map((l, i) => [l, i + 1])), dates: false, label: 'Sessions' };
}

interface Entry {
  tier: string;
  session: string;
  phase: string;
  ys: (number | null)[];
  line: number;
}

export function parseTable(text: string, mode: DateMode = 'order'): Dataset & { hasDates: boolean } {
  if (/^PK\x03\x04/.test(text) || text.startsWith('\u00D0\u00CF'))
    throw new DataError('This looks like an Excel file. Copy the cells in Excel and paste them here, or save the sheet as CSV.');
  if (!text.trim()) throw new DataError('There is no data yet. Paste a table or open a CSV file.');
  const { cells, delimiter } = splitTable(text);
  const notes: string[] = [];
  // Spreadsheets often export empty columns at the right edge.
  const width = Math.max(...cells.map((r) => r.reduce((w, c, i) => (c ? i + 1 : w), 0)));
  const head = Array.from({ length: width }, (_, i) => cells[0][i] ?? '');
  const body = cells.slice(1);
  if (head.filter((h) => h && typeof parseValue(h, false) !== 'number').length < 2)
    throw new DataError('The first row should hold column names, such as: session, phase, value.');
  if (!body.length) throw new DataError('There are column names but no rows of data below them.');
  if (body.length > LIMITS.rows) throw new DataError(`There are ${body.length} rows. The limit is ${LIMITS.rows}.`);
  const unnamed = head.findIndex((h, i) => !h && body.some((r) => r[i]));
  if (unnamed >= 0) throw new DataError(`Column ${unnamed + 1} has data but no name in the first row.`);

  const names = head.map(norm);
  const decimalComma = delimiter !== ',';
  const find = (re: RegExp) => names.findIndex((n) => re.test(n));
  const cSession = find(SESSION);
  if (cSession < 0)
    throw new DataError(`No session column found. Name one column "session" (or "date"). Found: ${head.filter(Boolean).join(', ')}.`);
  const cTier = find(TIER);
  const cPhase = find(PHASE);

  const number = (raw: string, line: number, col: string) => {
    const v = parseValue(raw, decimalComma);
    if (v === undefined) throw new DataError(`Row ${line}, column "${col}": "${raw}" is not a number. Leave the cell empty for a missed session.`);
    return v;
  };

  let series: string[];
  const entries: Entry[] = [];
  const lineOf = (i: number) => i + 2;
  if (cTier >= 0 || cPhase >= 0) {
    // Long layout: every remaining column is a data path.
    const cols = head.map((_, i) => i).filter((i) => head[i] && ![cSession, cTier, cPhase].includes(i));
    if (!cols.length) throw new DataError('No column with values found. Add a column such as "value" with the number for each session.');
    series = cols.map((i) => head[i]);
    let tier = '';
    body.forEach((r, i) => {
      // A participant's name is often written only on their first row.
      if (cTier >= 0) tier = r[cTier] || tier;
      if (cTier >= 0 && !tier) throw new DataError(`Row ${lineOf(i)} has no ${head[cTier]}.`);
      if (!r[cSession]) {
        if (cols.every((c) => MISSING.test(r[c] ?? ''))) return;
        throw new DataError(`Row ${lineOf(i)} has a value but no ${head[cSession]}.`);
      }
      entries.push({
        tier,
        session: r[cSession],
        phase: cPhase >= 0 ? r[cPhase] ?? '' : '',
        ys: cols.map((c) => number(r[c] ?? '', lineOf(i), head[c])),
        line: lineOf(i),
      });
    });
  } else {
    // Wide layout: one column per tier, optionally with a "<name> phase" column each.
    const phaseOf = (i: number) => names.findIndex((n) => n === `${names[i]} phase` || n === `${names[i]} condition`);
    const isPhase = (i: number) => names.some((_, j) => j !== i && phaseOf(j) === i);
    const cols = head.map((_, i) => i).filter((i) => head[i] && i !== cSession && !isPhase(i));
    series = ['Value'];
    for (const c of cols) {
      body.forEach((r, i) => {
        const raw = r[c] ?? '';
        if (!r[cSession]) {
          if (MISSING.test(raw)) return;
          throw new DataError(`Row ${lineOf(i)} has a value but no ${head[cSession]}.`);
        }
        // Cells such as "baseline-12" carry the phase with the value.
        const tagged = phaseOf(c) < 0 ? /^(.*[^\W\d_].*?)\s*-\s*(\d[\d.,]*%?)$/.exec(raw) : null;
        entries.push({
          tier: head[c],
          session: r[cSession],
          phase: tagged ? tagged[1] : phaseOf(c) >= 0 ? r[phaseOf(c)] ?? '' : '',
          ys: [number(tagged ? tagged[2] : raw, lineOf(i), head[c])],
          line: lineOf(i),
        });
      });
    }
    // A tier's column may simply stop early or start late: those are not missed sessions.
  }
  if (series.length > LIMITS.series)
    throw new DataError(`Found ${series.length} columns of values (${series.join(', ')}). The limit is ${LIMITS.series} data paths per panel.`);

  const scale = sessionScale(entries.map((e) => e.session), head[cSession], mode, notes);
  const tierNames = [...new Set(entries.map((e) => e.tier))];
  if (tierNames.length > LIMITS.tiers) throw new DataError(`Found ${tierNames.length} tiers. The limit is ${LIMITS.tiers}.`);

  let noPhases = true;
  let carried = false;
  const tiers = tierNames.map((name): Tier => {
    let own = entries.filter((e) => e.tier === name).map((e) => ({ ...e, x: scale.at.get(e.session)! }));
    own.sort((a, b) => a.x - b.x);
    const has = (e: Entry) => e.ys.some((y) => y !== null);
    const first = own.findIndex(has);
    if (first < 0) throw new DataError(`"${name || 'The table'}" has no values.`);
    own = own.slice(first, own.length - [...own].reverse().findIndex(has));
    for (let i = 1; i < own.length; i++)
      if (own[i].x === own[i - 1].x)
        throw new DataError(`Session ${own[i].session} appears twice${name ? ` for ${name}` : ''} (rows ${own[i - 1].line} and ${own[i].line}).`);
    const phases: Phase[] = [];
    for (const e of own) {
      if (e.phase) noPhases = false;
      const last = phases[phases.length - 1];
      if (!e.phase && last) {
        if (has(e) && last.label !== 'Baseline') carried = true;
        continue;
      }
      if (!last || norm(last.label) !== norm(e.phase)) phases.push({ label: e.phase || 'Baseline', start: e.x });
    }
    return { name, rows: own.map((e) => ({ x: e.x, ys: e.ys })), phases };
  });
  if (carried) notes.push('Some rows have no phase. They were given the phase of the row before them.');
  if (noPhases) notes.push('No phases were found in the table. Add each phase and its first session under "Phases".');
  const x = scale.label;
  return { tiers, series, notes, xLabel: x === x.toLowerCase() ? x[0].toUpperCase() + x.slice(1) : x, hasDates: scale.dates };
}

export interface PhaseRun extends Phase {
  rows: Row[];
}
/** Rows grouped by phase. Phases without any rows are dropped. */
export function phaseRuns(t: Tier): PhaseRun[] {
  const phases = [...t.phases].sort((a, b) => a.start - b.start);
  return phases
    .map((p, i) => ({
      ...p,
      rows: t.rows.filter((r) => (i === 0 || r.x >= p.start) && (i === phases.length - 1 || r.x < phases[i + 1].start)),
    }))
    .filter((p) => p.rows.length);
}

export const sameLabel = (a: string, b: string) => norm(a) === norm(b);

const csvCell = (v: string | number) => {
  const s = String(v);
  // A leading = + @ would run as a formula when a spreadsheet opens the file.
  const safe = typeof v === 'string' && /^[=+@\t]|^-(?!\d)/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

/** The dataset as a long table, which this tool can open again. */
export function dataCsv(d: Dataset): string {
  const rows: (string | number)[][] = [['participant', 'session', 'phase', ...d.series]];
  for (const t of d.tiers)
    for (const p of phaseRuns(t)) for (const r of p.rows) rows.push([t.name || 'Participant', r.x, p.label, ...r.ys.map((y) => y ?? '')]);
  return toCsv(rows);
}
