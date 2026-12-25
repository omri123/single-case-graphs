import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { comparisons, dataChecks, resultsCsv } from '../src/analysis';
import { dataCsv, parseTable, parseValue, phaseRuns } from '../src/data';

const sample = (f: string) => readFileSync(new URL(`../samples/${f}.csv`, import.meta.url), 'utf8');
const shape = (t: string) => parseTable(t).tiers.map((x) => [x.name, ...phaseRuns(x).map((p) => `${p.label}:${p.rows.map((r) => r.ys.join('/')).join(' ')}`)]);

test('long, wide and tagged layouts give the same data', () => {
  const want = [['Ana', 'Baseline:1 2', 'Prompting:8 9'], ['Ben', 'Baseline:3 4 5', 'Prompting:7']];
  expect(shape('participant,session,phase,value\nAna,1,Baseline,1\nAna,2,Baseline,2\nAna,3,Prompting,8\nAna,4,Prompting,9\nBen,1,Baseline,3\nBen,2,Baseline,4\nBen,3,Baseline,5\nBen,4,Prompting,7')).toEqual(want);
  expect(shape('Session\tAna\tAna phase\tBen\tBen phase\n1\t1\tBaseline\t3\tBaseline\n2\t2\tBaseline\t4\tBaseline\n3\t8\tPrompting\t5\tBaseline\n4\t9\tPrompting\t7\tPrompting')).toEqual(want);
  expect(shape('session,Ana,Ben\n1,Baseline-1,Baseline-3\n2,Baseline-2,Baseline-4\n3,Prompting-8,Baseline-5\n4,Prompting-9,Prompting-7')).toEqual(want);
});

test('names written once per block, blank rows and byte-order marks are fine', () => {
  expect(shape('\uFEFFcase;session;phase;value\r\nAna;1;A;1,5\r\n;2;B;2,5\r\n;;;\r\nBen;1;A;3\r\n;2;B;4\r\n')).toEqual([['Ana', 'A:1.5', 'B:2.5'], ['Ben', 'A:3', 'B:4']]);
});

test('missed sessions are kept inside a tier and trimmed at its ends', () => {
  const [t] = parseTable('session,phase,value\n1,A,\n2,A,5\n3,A,NA\n4,B,7\n5,B,-').tiers;
  expect(t.rows).toEqual([{ x: 2, ys: [5] }, { x: 3, ys: [null] }, { x: 4, ys: [7] }]);
});

test('reversal phases stay separate', () => {
  const d = parseTable(sample('reversal'));
  expect(phaseRuns(d.tiers[0]).map((p) => p.label)).toEqual(['Baseline', 'Token economy', 'Baseline', 'Token economy']);
  expect(comparisons(d, ['decrease'], 'baseline').map((c) => `${c.from}>${c.to}`)).toEqual(['Baseline 1>Token economy 1', 'Baseline 2>Token economy 2']);
  expect(comparisons(d, ['decrease'], 'adjacent')).toHaveLength(3);
});

test('values', () => {
  expect(parseValue('45%', false)).toBe(45);
  expect(parseValue('1,234', false)).toBe(1234);
  expect(parseValue('3,5', true)).toBe(3.5);
  expect(parseValue('−2', false)).toBe(-2);
  expect(parseValue(' ', false)).toBeNull();
  expect(parseValue('12 min', false)).toBeUndefined();
});

test('dates', () => {
  const t = 'date,phase,value\n3/2/2026,A,1\n3/4/2026,A,2\n3/16/2026,B,3';
  expect(parseTable(t).tiers[0].rows.map((r) => r.x)).toEqual([1, 2, 3]);
  expect(parseTable(t, 'days').tiers[0].rows.map((r) => r.x)).toEqual([1, 3, 15]);
  expect(parseTable('date,phase,value\n16/3/2026,A,1\n17/3/2026,B,2', 'days').tiers[0].rows.map((r) => r.x)).toEqual([1, 2]);
  expect(parseTable('date,phase,value\n3/2/2026,A,1\n3/4/2026,B,2').notes.join()).toContain('month/day');
});

test.each([
  ['', 'no data'],
  ['PK\x03\x04zzz', 'Excel file'],
  ['1,2,3\n2,3,4', 'column names'],
  ['session,phase,value', 'no rows'],
  ['visit no,phase,value\n1,A,2', 'No session column'],
  ['session,phase,value\n1,A,2\n1,A,3', 'appears twice'],
  ['session,phase,value\n1,A,2\n2,A,lots', 'Row 3, column "value": "lots"'],
  ['session,phase,value\n1,A,2\n,A,3', 'has a value but no session'],
  ['session,phase\n1,A', 'No column with values'],
  ['session,phase,value\n1,A,\n2,B,', 'has no values'],
  ['session,phase,a,b,c,d,e\n1,A,1,1,1,1,1', 'limit is 4'],
  ['session,phase,value\n1,"A,2', 'quotation mark'],
  ['session,phase,value\n1,A,2\ntwo,A,3', 'is not a number'],
  ['session,phase,\n1,A,2', 'no name'],
])('clear error for %j', (text, message) => {
  expect(() => parseTable(text)).toThrow(message);
});

test('exported data opens again unchanged, and cannot run as a formula', () => {
  for (const f of ['multiple-baseline', 'reversal', 'two-measures']) {
    const d = parseTable(sample(f));
    const again = parseTable(dataCsv(d));
    expect(again.tiers.map((t) => [t.rows, phaseRuns(t).map((p) => p.label)])).toEqual(d.tiers.map((t) => [t.rows, phaseRuns(t).map((p) => p.label)]));
  }
  expect(dataCsv(parseTable('participant,session,phase,value\n=1+1,1,A,2'))).toContain("'=1+1");
});

test('results CSV has one row per comparison and full columns', () => {
  const d = parseTable(sample('two-measures'));
  const dirs = ['increase', 'decrease'] as const;
  const lines = resultsCsv(d, [...dirs], comparisons(d, [...dirs], 'baseline')).trim().split('\r\n');
  expect(lines).toHaveLength(7);
  expect(new Set(lines.map((l) => l.split(',').length)).size).toBe(1);
});

test('data checks follow the handbook counts', () => {
  const states = (t: string) => dataChecks(parseTable(t), 0, 'increase').map((c) => c.state);
  const tier = (n: string, a: number[], b: number[]) => [...a.map((y) => [y, 'A']), ...b.map((y) => [y, 'B'])].map(([y, p], i) => `${n},${i + 1},${p},${y}`).join('\n');
  const head = 'case,session,phase,value\n';
  const noisy = (n: number) => Array.from({ length: n }, (_, i) => [3, 5, 4][i % 3]);
  expect(states(head + [tier('x', noisy(6), noisy(5)), tier('y', noisy(8), noisy(5)), tier('z', noisy(10), noisy(5))].join('\n'))).toEqual(['ok', 'ok', 'ok', 'ok']);
  // Same start everywhere; 5 baseline points is one short of 6; a rising baseline.
  expect(states(head + [tier('x', [1, 2, 3, 4, 5], noisy(5)), tier('y', noisy(5), noisy(5))].join('\n'))).toEqual(['no', 'no', 'some', 'some']);
  // Identical points count with only 3 sessions. One A-B change is not a reversal design.
  expect(states(head + tier('x', [0, 0, 0], noisy(5)))).toEqual(['no', 'ok', 'ok']);
  expect(states(head + tier('x', noisy(2), noisy(5)))).toEqual(['no', 'no', 'info']);
});
