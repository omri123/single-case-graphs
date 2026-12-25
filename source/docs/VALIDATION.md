# Validation

*From M2 on: each method, its reference (paper, dataset or synthetic ground truth, with source and license), the comparison table, and pass or fail against the targets in SPEC section 5. When methods change, add new dated sections and keep the old ones.*

## 2026-12-25: effect sizes (version 0.1)

**References.** `reference/generate.R` ran SingleCaseES 0.7.4 (GPL-3, run only, no code copied) on 244 datasets: the Parker & Vannest (2009) example and one manual example, each in both directions, and 240 random ones (3 to 20 points per phase, with and without trends, a third whole numbers, a third one decimal, a third coarse steps of 5 with many ties). `tests/stats.test.ts` compares every value.

| Quantity | Reference | Largest difference | Target | Result |
|---|---|---|---|---|
| NAP, Tau: estimate and SE | package | 5e-16 | 1e-6 | pass |
| Tau-U, PND, PEM, IRD | package | 5e-15 | 1e-6 | pass |
| SMD: estimate, SE, interval | package | 4e-14 | 1e-6 | pass |
| Tau-BC: estimate and SE | exact arithmetic (below) | 2e-16 | 1e-6 | pass |
| Tau-BC: estimate | package | 16 of 244 differ, by up to 0.0625 | 1e-6 | **missed, explained below** |
| NAP, Tau: interval | published equation, solved with polynomial roots | 5e-13 | 1e-6 | pass |
| NAP: interval, partial overlap | package | 3e-5 | 1e-6 | **missed, explained below** |
| NAP: interval, no overlap at all | package | differs by design | 1e-6 | **missed, explained below** |

### Where we differ from the package, and why
The target was agreement with the package to 1e-6. In three places the package turned out not to be a good enough reference, so a stricter one was added.

1. **Tau-BC ties.** After the baseline trend is subtracted, two values can be equal on paper but differ in the 16th digit. The package then counts a tie as a win or a loss. `reference/exact_tau_bc.py` repeats the calculation in exact fractions: this tool matches it in all 244 cases, the package in 228.
2. **Interval precision.** The package solves the interval equation to about 3e-5. `reference/generate.R` solves the same published equation separately, as a quartic.
3. **Interval when nothing overlaps.** The package returns a zero-width interval, 1 to 1. Newcombe's equation gives a lower limit below 1 (0.64 for 5 points per phase, for example), and this tool reports that. A zero-width interval from a few sessions would claim certainty that does not exist.

One detail follows the package because the published text is ambiguous: when nothing overlaps, the standard error truncates only the NAP(1 - NAP) term.

### How often the 95% NAP interval holds the true value
`npm run coverage-sim`: 20,000 simulated studies per row, normal data, equal phases.

| Lag-1 autocorrelation | Points per phase | True NAP 0.50 | 0.76 | 0.92 |
|---|---|---|---|---|
| 0 | 5 | 94.4% | 95.5% | 95.4% |
| 0 | 10 | 94.7% | 95.6% | 96.2% |
| 0 | 20 | 95.0% | 95.3% | 97.1% |
| 0.2 | 5 | 90.0% | 93.2% | 94.0% |
| 0.2 | 10 | 89.7% | 92.0% | 94.3% |
| 0.2 | 20 | 90.2% | 91.0% | 94.8% |
| 0.4 | 5 | 83.6% | 91.0% | 92.5% |
| 0.4 | 10 | 81.9% | 86.2% | 91.9% |
| 0.4 | 20 | 81.3% | 84.2% | 92.4% |

The target (92% to 98% for independent data, 10 points) is met. With autocorrelation the interval is too narrow, and more sessions do not fix it. The app says so next to the results.

## 2026-12-25: graph geometry (version 1.0)
`tests/graph.test.ts`, all pass: phase-change lines are halfway between sessions within 0.01 pt; linked lines form one unbroken staircase; data paths never cross a phase change or a missed session; every value is drawn inside its panel, at a height proportional to the value, whatever axis limits are typed.

## 2026-12-25: self-review before release
Done by the builder, not by an independent expert.

| Tried | Found | Outcome |
|---|---|---|
| Setting phases by hand | The phase panel closed after the first one was added, hiding the next participant | Fixed, with a test |
| NAP of 0.995 | Shown as "better 100% of the time" | Fixed: "over 99%" |
| Printed report | Did not say which direction counts as improvement; dots lost their fill | Fixed, with a test |
| Long tier name in a graph with many phases | A phase line ran through the name | Fixed: names are drawn on top |
| Values above 10,000 | Hard to read | Fixed: thousands separators |
| Wide table with two measures | Cut off on a laptop | Fixed: text wraps |
| Six phases with long names, 150 sessions, five tiers, negative values, tiers with different phases | Readable | No change |
| 1,990 rows in 10 tiers | Read and drawn in about 0.02 s | No change |
| Excel file, missing headers, text in number cells, duplicate sessions, unclosed quotes | Each gives a specific message | Tested |
| Units | The tool cannot tell percentages from counts | Limitation: check the axis title |
| Dates like 3/4/2026 | Ambiguous | Read as month/day, with a notice |
| Fonts | Times New Roman and Calibri need to be installed on the computer | Limitation: otherwise a similar font is used |
| Accessibility | Automated scan of all three samples finds no violations; keyboard use tested | Not tested with a screen-reader user |
