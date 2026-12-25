import { useMemo, useRef, useState } from 'preact/hooks';
import methods from '../docs/METHODS.md?raw';
import multipleBaseline from '../samples/multiple-baseline.csv?raw';
import reversal from '../samples/reversal.csv?raw';
import twoMeasures from '../samples/two-measures.csv?raw';
import { comparisons, dataChecks, resultsCsv, summaries, type CompareMode, type Comparison } from './analysis';
import { FEEDBACK, NAME, REPO, VERSION } from './config';
import { DataError, dataCsv, parseTable, phaseRuns, type Dataset, type DateMode, type Phase, type Tier } from './data';
import { drawEvidence } from './evidence';
import { save, svgToPng } from './export';
import { defaults, drawFigure, type GraphOptions } from './graph';
import { Markdown } from './markdown';
import { mean, type Direction, type Estimate } from './stats';

interface Sample {
  name: string;
  text: string;
  dirs: Direction[];
  options: Partial<GraphOptions>;
}
const SAMPLES: Sample[] = [
  { name: 'Multiple baseline, 3 participants', text: multipleBaseline, dirs: ['increase'], options: { yMax: 100 } },
  { name: 'Reversal (ABAB)', text: reversal, dirs: ['decrease'], options: { panelHeight: 2.6 } },
  { name: 'Two behaviors, 3 settings', text: twoMeasures, dirs: ['increase', 'decrease'], options: { yLabel: 'Responses per session' } },
];

interface Loaded {
  data: (Dataset & { hasDates: boolean }) | null;
  error: string;
}
function load(text: string, mode: DateMode): Loaded {
  try {
    return { data: parseTable(text, mode), error: '' };
  } catch (e) {
    if (e instanceof DataError) return { data: null, error: e.message };
    console.error(e);
    return { data: null, error: 'This table could not be read. Compare it with one of the samples.' };
  }
}
/** Use the value column's name as the axis title, unless it is a generic one. */
const axisName = (d: Dataset) => (d.series.length === 1 && !/^(value|values|y|score|data|outcome)$/i.test(d.series[0]) ? d.series[0] : '');

const f2 = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2).replace('-', '\u2212');
const short = (v: number) => String(Number(v.toFixed(1))).replace('-', '\u2212');
/** Never rounds up to 100% or down to 0%: those mean "every pair" and "none". */
const pct = (v: number) => (v < 1 && v > 0.99 ? 'over 99%' : v > 0 && v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`);

function Est({ e }: { e: Estimate | null }) {
  if (!e) return <span title="Not defined for these data. See Methods.">n/a</span>;
  return (
    <>
      <b>{f2(e.est)}</b> {e.lo !== null && e.hi !== null && <span class="ci">[{f2(e.lo)}, {f2(e.hi)}]</span>}
    </>
  );
}

export function App() {
  const [text, setText] = useState(SAMPLES[0].text);
  const [mode, setMode] = useState<DateMode>('order');
  const [loaded, setLoaded] = useState<Loaded>(() => load(SAMPLES[0].text, 'order'));
  const [sample, setSample] = useState<Sample | null>(SAMPLES[0]);
  const [dirs, setDirs] = useState<Direction[]>(SAMPLES[0].dirs);
  const [opts, setOpts] = useState<GraphOptions>(() => optionsFor(loaded.data, SAMPLES[0].options));
  const [compare, setCompare] = useState<CompareMode>('baseline');
  const [dpi, setDpi] = useState(300);
  const [message, setMessage] = useState('');
  const file = useRef<HTMLInputElement>(null);

  function optionsFor(d: Dataset | null, extra: Partial<GraphOptions> = {}): GraphOptions {
    return { ...defaults, ...(d ? { xLabel: d.xLabel, yLabel: axisName(d) } : {}), ...extra };
  }
  /** Read a new table. Settings typed for the previous one are kept only while its text is being edited. */
  function read(next: string, from: Sample | null, fresh: boolean, m = mode) {
    const result = load(next, m);
    const before = loaded.data;
    setText(next);
    setLoaded(result);
    setSample(from);
    setMessage('');
    if (!result.data) return;
    const d = result.data;
    if (fresh || !before || before.series.join('\n') !== d.series.join('\n')) {
      setDirs(from ? from.dirs : d.series.map((s, i) => (d.series[i] === before?.series[i] && dirs[i]) || guess(s)));
      setOpts(from ? optionsFor(d, from.options) : { ...opts, xLabel: d.xLabel, yLabel: axisName(d), yMin: null, yMax: null });
    } else if (d.xLabel !== before.xLabel) setOpts({ ...opts, xLabel: d.xLabel });
  }
  const guess = (series: string): Direction =>
    /aggress|problem|tantrum|disrupt|self.?injur|\bsib\b|elope|error|stereotyp|off.?task/i.test(series) ? 'decrease' : 'increase';

  async function open(f: File | undefined) {
    if (!f) return;
    if (f.size > 2e6) {
      setMessage('That file is over 2 MB, which is larger than any single-case data sheet this tool can draw.');
      return;
    }
    read(await f.text(), null, true);
  }
  const editTiers = (tiers: Tier[]) => setLoaded({ data: { ...loaded.data!, tiers }, error: '' });
  const set = <K extends keyof GraphOptions>(k: K, v: GraphOptions[K]) => setOpts({ ...opts, [k]: v });

  const data = loaded.data;
  const figure = useMemo(() => data && drawFigure(data, opts), [data, opts]);
  const rows = useMemo(() => (data ? comparisons(data, dirs, compare) : []), [data, dirs, compare]);

  async function savePng() {
    try {
      save('graph.png', await svgToPng(figure!.svg, figure!.width, figure!.height, dpi), 'image/png');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The image could not be made. Try the SVG download.');
    }
  }

  return (
    <>
      <header>
        <h1>{NAME}</h1>
        <p>
          Paste session data. Get a publication-ready reversal or multiple-baseline graph, and the effect sizes for it. Your data
          stays in this browser.
        </p>
      </header>
      <main>
        <section class="input" aria-labelledby="h-data">
          <h2 id="h-data">Your data</h2>
          <div class="bar">
            <button type="button" class="main" onClick={() => file.current!.click()}>Open a CSV file</button>
            <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden aria-label="CSV file"
              onChange={(e) => { void open(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
            <span class="or">or try a sample:</span>
            {SAMPLES.map((s) => (
              <button type="button" aria-pressed={sample === s} onClick={() => read(s.text, s, true)}>{s.name}</button>
            ))}
          </div>
          <label for="table">Paste cells from a spreadsheet, with column names in the first row</label>
          <textarea id="table" rows={9} spellcheck={false} value={text} aria-invalid={!!loaded.error} aria-describedby="data-status"
            onInput={(e) => read(e.currentTarget.value, null, false)}
            onPaste={(e) => {
              // Pasting a whole table replaces what is there, so it can't be mixed with the sample.
              const t = e.clipboardData?.getData('text/plain') ?? '';
              if (!/[\t,;].*\n/.test(t.trim() + '\n') || !t.trim().includes('\n')) return;
              e.preventDefault();
              read(t, null, true);
            }} />
          <div id="data-status" aria-live="polite">
            {loaded.error && <p class="error">{loaded.error}</p>}
            {message && <p class="error">{message}</p>}
            {sample && <p class="note">This is an invented sample. Pasting your own table replaces it.</p>}
            {data?.notes.map((n) => <p class="note">{n}</p>)}
          </div>
          {data?.hasDates && (
            <label class="inline">
              Dates on the horizontal axis
              <select value={mode} onChange={(e) => { const m = e.currentTarget.value as DateMode; setMode(m); read(text, sample, false, m); }}>
                <option value="order">Number the sessions 1, 2, 3…</option>
                <option value="days">Space them by calendar day</option>
              </select>
            </label>
          )}
          <Formats />
        </section>

        {data && figure && (
          <>
            <section class="figure" aria-labelledby="h-graph">
              <h2 id="h-graph">Graph</h2>
              <div class="split">
                <div class="paper" data-testid="figure" dangerouslySetInnerHTML={{ __html: figure.svg }} />
                <Settings data={data} opts={opts} set={set} />
              </div>
              <div class="bar">
                <button type="button" class="main" onClick={() => void savePng()}>Download PNG</button>
                <label class="inline">
                  <span class="sr">PNG resolution</span>
                  <select value={dpi} onChange={(e) => setDpi(Number(e.currentTarget.value))}>
                    <option value={300}>300 dpi</option>
                    <option value={600}>600 dpi</option>
                  </select>
                </label>
                <button type="button" onClick={() => save('graph.svg', figure.svg, 'image/svg+xml')}>Download SVG</button>
                <button type="button" onClick={() => save('data.csv', dataCsv(data), 'text/csv')}>Download data (CSV)</button>
                <button type="button" onClick={() => window.print()}>Print a report</button>
              </div>
              <Phases key={text} tiers={data.tiers} edit={editTiers} />
            </section>
            <Results data={data} rows={rows} dirs={dirs} setDirs={setDirs} compare={compare} setCompare={setCompare} />
            <Checks data={data} dirs={dirs} />
          </>
        )}

        <section class="methods" aria-labelledby="h-methods">
          <h2 id="h-methods">Methods and limitations</h2>
          <details>
            <summary>How everything is calculated, with references</summary>
            <Markdown text={methods} />
          </details>
        </section>
      </main>
      <footer>
        <p>
          <b>Privacy.</b> Your data never leaves the browser: it is not uploaded or stored, so save your work before closing the tab. We count page
          views only, with one request that contains no data of yours and sets no cookies.
        </p>
        <p>
          <a href={FEEDBACK} target="_blank" rel="noopener noreferrer">Give feedback</a> ·{' '}
          <a href={`${REPO}/issues`} target="_blank" rel="noopener noreferrer">Report a problem</a> ·{' '}
          <a href={REPO} target="_blank" rel="noopener noreferrer">Source code (MIT)</a> · Version {VERSION}
        </p>
      </footer>
    </>
  );
}

function Formats() {
  return (
    <details>
      <summary>Which layouts work?</summary>
      <div class="layouts">
        <div>
          <p><b>One row per session per participant.</b> Extra value columns become extra data paths.</p>
          <pre>{'participant,session,phase,value\nAna,1,Baseline,12\nAna,2,Baseline,\nAna,3,Prompting,55'}</pre>
        </div>
        <div>
          <p><b>One column per participant.</b> Add phase columns, or set the phases under the graph.</p>
          <pre>{'session,Ana,Ana phase,Ben,Ben phase\n1,12,Baseline,20,Baseline\n2,15,Baseline,25,Baseline\n3,55,Prompting,20,Baseline'}</pre>
        </div>
      </div>
      <p>
        Leave a cell empty for a missed session. Sessions can be numbers or dates. The participant column can also be called case, student,
        setting or behavior, and phase can be called condition.
      </p>
    </details>
  );
}

function NumberField(p: { label: string; value: number | null; min?: number; max?: number; step?: number; placeholder?: string; onValue: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const ok = (s: string) => s.trim() !== '' && Number.isFinite(Number(s)) && Number(s) >= (p.min ?? -Infinity) && Number(s) <= (p.max ?? Infinity);
  const invalid = draft !== null && draft !== '' && !ok(draft);
  return (
    <label>
      {p.label}
      <input type="number" value={draft ?? p.value ?? ''} min={p.min} max={p.max} step={p.step ?? 'any'} placeholder={p.placeholder} aria-invalid={invalid}
        onInput={(e) => {
          const s = e.currentTarget.value;
          setDraft(s);
          if (ok(s)) p.onValue(Number(s));
          else if (s === '' && p.placeholder) p.onValue(null);
        }}
        onBlur={() => setDraft(null)} />
    </label>
  );
}

function Settings({ data, opts, set }: { data: Dataset; opts: GraphOptions; set: <K extends keyof GraphOptions>(k: K, v: GraphOptions[K]) => void }) {
  const check = (k: 'sharedY' | 'raiseZero' | 'dashedPhaseLines' | 'breakAtMissed' | 'trend', label: string) => (
    <label class="check"><input type="checkbox" checked={opts[k]} onChange={(e) => set(k, e.currentTarget.checked)} />{label}</label>
  );
  return (
    <fieldset class="settings">
      <legend>Graph settings</legend>
      <label>Vertical axis title<input type="text" value={opts.yLabel} onInput={(e) => set('yLabel', e.currentTarget.value)} /></label>
      <label>Horizontal axis title<input type="text" value={opts.xLabel} onInput={(e) => set('xLabel', e.currentTarget.value)} /></label>
      <div class="pair">
        <NumberField label="Vertical minimum" value={opts.yMin} placeholder="auto" onValue={(v) => set('yMin', v)} />
        <NumberField label="Vertical maximum" value={opts.yMax} placeholder="auto" onValue={(v) => set('yMax', v)} />
        <NumberField label="Width (inches)" value={opts.width} min={3} max={12} step={0.5} onValue={(v) => set('width', v!)} />
        <NumberField label="Panel height (inches)" value={opts.panelHeight} min={0.8} max={6} step={0.1} onValue={(v) => set('panelHeight', v!)} />
        <NumberField label="Text size (points)" value={opts.fontSize} min={6} max={16} step={1} onValue={(v) => set('fontSize', v!)} />
        <label>
          Font
          <select value={opts.font} onChange={(e) => set('font', e.currentTarget.value)}>
            <option>Arial</option><option>Times New Roman</option><option>Calibri</option>
          </select>
        </label>
      </div>
      <label>
        Level line in each phase
        <select value={opts.level} onChange={(e) => set('level', e.currentTarget.value as GraphOptions['level'])}>
          <option value="none">None</option><option value="mean">Mean</option><option value="median">Median</option>
        </select>
      </label>
      {check('trend', 'Trend line in each phase')}
      {check('dashedPhaseLines', 'Dashed phase-change lines')}
      {check('breakAtMissed', 'Break the data path at missed sessions')}
      {check('raiseZero', 'Raise zero above the axis')}
      {data.tiers.length > 1 && check('sharedY', 'Same vertical scale in every panel')}
    </fieldset>
  );
}

function Phases({ tiers, edit }: { tiers: Tier[]; edit: (t: Tier[]) => void }) {
  // Decided once per table: it must not close while phases are being added.
  const [startOpen] = useState(tiers.every((t) => t.phases.length < 2));
  const update = (i: number, phases: Phase[]) => edit(tiers.map((t, k) => (k === i ? { ...t, phases } : t)));
  const add = (i: number) => {
    const t = tiers[i];
    const last = t.phases[t.phases.length - 1];
    const later = t.rows.filter((r) => r.x > last.start);
    const start = later[Math.floor(later.length / 2)]?.x ?? last.start;
    const label = tiers.find((o) => o.phases.length > t.phases.length)?.phases[t.phases.length].label ?? (t.phases.length % 2 ? 'Intervention' : t.phases[0].label);
    update(i, [...t.phases, { label, start }]);
  };
  return (
    <details class="phases" open={startOpen}>
      <summary>Phases: names and first sessions</summary>
      <div class="tiers">
        {tiers.map((t, i) => {
          const live = phaseRuns(t).length;
          const who = t.name || 'the graph';
          return (
            <fieldset>
              <legend>{t.name || 'Phases'}</legend>
              {t.phases.map((p, k) => (
                <div class="phase">
                  <input type="text" aria-label={`Name of phase ${k + 1} for ${who}`} value={p.label}
                    onInput={(e) => update(i, t.phases.map((q, j) => (j === k ? { ...q, label: e.currentTarget.value } : q)))} />
                  {k > 0 && (
                    <>
                      <NumberField label="from session" value={p.start} onValue={(v) => update(i, t.phases.map((q, j) => (j === k ? { ...q, start: v! } : q)))} />
                      <button type="button" aria-label={`Remove phase ${k + 1} for ${who}`} onClick={() => update(i, t.phases.filter((_, j) => j !== k))}>Remove</button>
                    </>
                  )}
                </div>
              ))}
              {live < t.phases.length && <p class="error">A phase has no sessions in it, so it is not drawn. Check the first sessions.</p>}
              <button type="button" onClick={() => add(i)} disabled={t.rows.length <= t.phases.length}>Add a phase</button>
            </fieldset>
          );
        })}
      </div>
    </details>
  );
}

function Results(p: {
  data: Dataset; rows: Comparison[]; dirs: Direction[]; setDirs: (d: Direction[]) => void; compare: CompareMode; setCompare: (m: CompareMode) => void;
}) {
  const { data, rows, dirs } = p;
  const many = data.series.length > 1;
  const tiered = data.tiers.some((t) => t.name);
  const head = (c: Comparison) => (
    <>
      {tiered && <th scope="row">{c.tier}</th>}
      {many && <td class="words">{data.series[c.series]}</td>}
      <td class="words">{c.from} → {c.to}</td>
    </>
  );
  const heads = <>{tiered && <th>Tier</th>}{many && <th>Measure</th>}<th>Comparison</th></>;
  return (
    <section aria-labelledby="h-results">
      <h2 id="h-results">Effect sizes</h2>
      <div class="bar">
        {data.series.map((s, i) => (
          <label class="inline">
            {many || axisName(data) ? `${s}: improvement means` : 'Improvement means'}
            <select value={dirs[i]} onChange={(e) => p.setDirs(dirs.map((d, k) => (k === i ? (e.currentTarget.value as Direction) : d)))}>
              <option value="increase">going up</option><option value="decrease">going down</option>
            </select>
          </label>
        ))}
        <label class="inline">
          Compare
          <select value={p.compare} onChange={(e) => p.setCompare(e.currentTarget.value as CompareMode)}>
            <option value="baseline">each baseline with the next phase</option><option value="adjacent">every phase with the next one</option>
          </select>
        </label>
      </div>
      {!rows.length ? (
        <p class="note">There is nothing to compare yet. Effect sizes need a baseline phase followed by another phase, each with data. Add phases under the graph.</p>
      ) : (
        <>
          <p class="print-only">Improvement means: {data.series.map((s, i) => `${s} going ${dirs[i] === 'increase' ? 'up' : 'down'}`).join('; ')}.</p>
          <div class="scroll" tabIndex={0} role="region" aria-label="Effect size table">
            <table data-testid="results">
              <thead><tr>{heads}<th>Points</th><th>Mean</th><th>NAP</th><th>Tau</th><th>Tau-BC</th><th>SMD</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr>
                    {head(c)}
                    <td>{c.A.length} → {c.B.length}</td>
                    <td>{short(mean(c.A.map((o) => o.y)))} → {short(mean(c.B.map((o) => o.y)))}</td>
                    <td><Est e={c.result.nap} /></td><td><Est e={c.result.tau} /></td><td><Est e={c.result.tauBC} /></td><td><Est e={c.result.smd} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="note">
            Brackets are 95% intervals. They assume that sessions are independent. Sessions close in time usually are not, so read them as
            too narrow. Tau-BC removes the baseline trend first.
          </p>
          <div class="bar"><button type="button" onClick={() => save('effect-sizes.csv', resultsCsv(data, dirs, rows), 'text/csv')}>Download effect sizes (CSV)</button></div>
          <details>
            <summary>More indices: Tau-U, PND, PEM, IRD</summary>
            <div class="scroll" tabIndex={0} role="region" aria-label="More indices">
              <table>
                <thead><tr>{heads}<th>Tau-U</th><th>PND</th><th>PEM</th><th>IRD</th></tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr>{head(c)}<td>{f2(c.result.tauU)}</td><td>{pct(c.result.pnd)}</td><td>{pct(c.result.pem)}</td><td>{f2(c.result.ird)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details>
            <summary>Level and variability in each phase</summary>
            <div class="scroll" tabIndex={0} role="region" aria-label="Phase summaries">
              <table>
                <thead><tr>{tiered && <th>Tier</th>}{many && <th>Measure</th>}<th>Phase</th><th>Points</th><th>Mean</th><th>Median</th><th>Range</th><th>SD</th></tr></thead>
                <tbody>
                  {summaries(data).map((r) => (
                    <tr>
                      {tiered && <th scope="row">{r.tier}</th>}{many && <td>{data.series[r.series]}</td>}
                      <td>{r.phase}</td><td>{r.n}</td><td>{f2(r.mean)}</td><td>{f2(r.median)}</td><td>{short(r.min)} to {short(r.max)}</td><td>{r.sd === null ? 'n/a' : f2(r.sd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <h3>What each number rests on</h3>
          <p class="key">
            <span><i class="dot a" /> first phase</span><span><i class="dot b" /> beats every first-phase point</span><span><i class="dot overlap" /> does not</span>
            <span><i class="rule best" /> best first-phase point (PND)</span><span><i class="rule median" /> first-phase median (PEM)</span><span><i class="rule trend" /> first-phase trend, continued (Tau-BC)</span>
          </p>
          <div class="evidence">
            {rows.map((c) => (
              <figure>
                <figcaption>
                  <b>{[c.tier, many && data.series[c.series], `${c.from} → ${c.to}`].filter(Boolean).join(', ')}.</b>{' '}
                  Comparing every {c.to} session with every {c.from} session, the {c.to} session was better {pct(c.result.nap.est)} of the time (ties count half).
                </figcaption>
                <div dangerouslySetInnerHTML={{ __html: drawEvidence(c, dirs[c.series]) }} />
              </figure>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const STATE = { ok: 'Met', some: 'Look closer', no: 'Not met', info: 'Not checked' };
function Checks({ data, dirs }: { data: Dataset; dirs: Direction[] }) {
  return (
    <section aria-labelledby="h-checks">
      <h2 id="h-checks">Data checks</h2>
      <p>
        These compare your data with the numbers in the What Works Clearinghouse Handbook 5.0. This is not a rating: a review also looks at
        design, measurement and fidelity, and at the graph itself.
      </p>
      {data.series.map((s, i) => (
        <>
          {data.series.length > 1 && <h3>{s}</h3>}
          <ul class="checks">
            {dataChecks(data, i, dirs[i]).map((c) => (
              <li class={c.state}><span class="state">{STATE[c.state]}</span><div><b>{c.title}</b><br />{c.detail}</div></li>
            ))}
          </ul>
        </>
      ))}
    </section>
  );
}
