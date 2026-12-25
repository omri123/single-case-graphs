# Tiers and Phases

Draw single-case design graphs and get effect sizes for them, in your browser. For behavior analysts, special-education researchers and students.

**Open the tool: https://omri123.github.io/single-case-graphs/**

- Paste cells from a spreadsheet or open a CSV file. Missed sessions, reversals and several phases are fine.
- Get a journal-style reversal or multiple-baseline graph: linked phase-change lines, condition labels, tier labels, black and white.
- Get NAP, Tau, baseline-corrected Tau, Tau-U, PND, PEM, IRD and the within-case SMD, with 95% intervals where a published method exists, and a plot behind each comparison.
- Check your phase counts and points per phase against the What Works Clearinghouse Handbook 5.0.
- Export the graph as SVG or as PNG at 300 or 600 dpi, the numbers as CSV, or print a report.

## Privacy
Your data stays in your browser. Nothing is uploaded or stored. The page counts page views only, with one request that contains no user data and sets no cookies. A content security policy blocks every other connection.

## Methods and accuracy
Methods and citations: [source/docs/METHODS.md](source/docs/METHODS.md). Every number is tested against an established R package, exact arithmetic or an independent solution on 244 datasets. Results and known differences: [source/docs/VALIDATION.md](source/docs/VALIDATION.md).

## Limitations
- The intervals assume independent sessions. Real sessions usually are not, so the intervals are too narrow.
- Effect sizes do not show that the intervention caused the change. That depends on the design and on visual analysis.
- The data checks are counts, not a What Works Clearinghouse rating.
- Alternating-treatment and changing-criterion designs, between-case effect sizes and pooling across tiers are not covered.
- The tool has not yet been reviewed by an independent expert in the field.

## Feedback
[Feedback form](https://tally.so/r/zEe4Lg?tool=single-case-graphs) or [GitHub issues](https://github.com/omri123/single-case-graphs/issues). Please do not post client data.

## Build it yourself
The files at the top level are the built site. The source is in `source/`:

```
cd source
npm ci
npm test
npm run build
```

MIT license. Third-party notices are in `THIRD-PARTY.txt`.
