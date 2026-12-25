# Methods

Every comparison sets one phase (A, usually baseline) against the phase that follows it (B). By default these are each baseline phase and the phase after it. You choose, for each data path, whether improvement means an increase or a decrease. Positive values always mean change in the improving direction. Missed sessions are left out.

## Effect sizes

### NAP: non-overlap of all pairs
Compare every A point with every B point. NAP is the share of pairs in which the B point is better, with ties counting half. 0.5 means no difference and 1 means no overlap. (Parker & Vannest, 2009.)

The standard error uses the unbiased variance of Sen (1967). The 95% interval is Newcombe's (2006) method 5.

### Tau
NAP rescaled to run from -1 to 1, with 0 meaning no difference: Tau = 2 × NAP - 1. (Parker, Vannest, Davis & Sauber, 2011.)

### Tau-BC: baseline-corrected Tau
If the baseline was already improving, Tau gives the intervention credit for that. Tau-BC estimates the baseline trend with a Theil-Sen line (the median of all pairwise slopes), subtracts it from every session, and then computes Tau. (Tarlow, 2017.)

Three choices to know when comparing with other calculators:
- the correction is always applied, without first testing whether the trend is significant;
- the plain non-overlap form is used, not Kendall's tau-b, so the scale matches Tau;
- actual session numbers are used, so a missed session still counts as time passing.

The interval ignores the uncertainty in the baseline trend, so it is too narrow, most of all with short baselines. The correction also assumes the baseline trend would have continued unchanged, which is often unrealistic. It needs at least 3 baseline points.

### Tau-U
The A versus B comparison minus the trend within A, divided by the number of A-B pairs. Several different indices are called "Tau-U"; this is the "A versus B, minus baseline trend" version. It can go beyond -1 and 1, and has no established interval. (Parker, Vannest, Davis & Sauber, 2011.)

### PND: percentage of non-overlapping data
The share of B points better than the single best A point. One unusual baseline point can make it 0, and it tends to fall as baselines get longer. (Scruggs, Mastropieri & Casto, 1987.)

### PEM: percentage exceeding the median
The share of B points better than the A median, with ties counting half. (Ma, 2006.)

### IRD: robust improvement rate difference
Find the fewest points that must be removed to eliminate all overlap, balance them across the two phases, and take the difference in improvement rates. (Parker, Vannest & Brown, 2009; Parker, Vannest & Davis, 2011.)

### SMD: within-case standardized mean difference
The change in mean divided by the baseline standard deviation, with a small-sample correction. It is not comparable with a group-study effect size such as Cohen's d. It is not reported when the baseline does not vary or has fewer than 3 points. (Busk & Serlin, 1992; Hedges, 1981; Pustejovsky, 2019.)

## Data checks
The checks compare counts in your data with the numbers in chapter VI of the What Works Clearinghouse Handbook, version 5.0 (2022):
- **Phases:** a reversal design needs at least two phases per condition. A multiple baseline needs at least six phases, and at least three different intervention start times.
- **Points per phase:** 6 in the first baseline and 5 in the others for the highest rating; 3 for the rating "with reservations". A phase with at least 3 identical points also counts for the highest rating.
- **Baseline trend:** NAP of the last three points of the first baseline against its earlier points, in the improving direction. A value of 0.85 or less counts as minimal trend.

This is not a rating. A real review also covers the design, reliability of measurement, fidelity and more, and needs trained reviewers.

## The graph
- Phase-change lines sit halfway between the last session of one phase and the first session of the next. In stacked graphs, matching lines are linked.
- Data paths stop at phase changes. By default they also stop at missed sessions that are listed in your data.
- When a value is 0, the zero line can sit slightly above the horizontal axis, so the points stay visible.
- Trend lines are ordinary least-squares lines within each phase. They are for looking at, and are separate from the Theil-Sen line used by Tau-BC.

## Limitations
- **Sessions are not independent.** The intervals assume that they are. Neighbouring sessions usually resemble each other, and then the intervals are too narrow. In our simulations with moderate autocorrelation (0.4) and 10 points per phase, "95%" intervals held the true value 82% to 92% of the time.
- **Non-overlap has a ceiling.** Once phases do not overlap, NAP and Tau cannot show that one effect is larger than another.
- **Effect sizes do not show that the intervention caused the change.** That depends on the design and on visual analysis of the graph.
- The tool does not pool effects across tiers, and does not handle alternating-treatment or changing-criterion analyses.

## References
- Busk, P. L., & Serlin, R. C. (1992). Meta-analysis for single-case research. In T. R. Kratochwill & J. R. Levin (Eds.), Single-case research design and analysis. Erlbaum.
- Hedges, L. V. (1981). Distribution theory for Glass's estimator of effect size and related estimators. Journal of Educational Statistics, 6(2), 107-128.
- Ma, H.-H. (2006). An alternative method for quantitative synthesis of single-subject researches: Percentage of data points exceeding the median. Behavior Modification, 30(5), 598-617.
- Newcombe, R. G. (2006). Confidence intervals for an effect size measure based on the Mann-Whitney statistic. Part 2. Statistics in Medicine, 25(4), 559-573.
- Parker, R. I., & Vannest, K. J. (2009). An improved effect size for single-case research: Nonoverlap of all pairs. Behavior Therapy, 40(4), 357-367.
- Parker, R. I., Vannest, K. J., & Brown, L. (2009). The improvement rate difference for single-case research. Exceptional Children, 75(2), 135-150.
- Parker, R. I., Vannest, K. J., & Davis, J. L. (2011). Effect size in single-case research: A review of nine nonoverlap techniques. Behavior Modification, 35(4), 303-322.
- Parker, R. I., Vannest, K. J., Davis, J. L., & Sauber, S. B. (2011). Combining nonoverlap and trend for single-case research: Tau-U. Behavior Therapy, 42(2), 284-299.
- Pustejovsky, J. E. (2019). Procedural sensitivities of effect sizes for single-case designs with directly observed behavioral outcome measures. Psychological Methods, 24(2), 217-235.
- Scruggs, T. E., Mastropieri, M. A., & Casto, G. (1987). The quantitative synthesis of single-subject research. Remedial and Special Education, 8(2), 24-33.
- Sen, P. K. (1967). A note on asymptotically distribution-free confidence bounds for P(X<Y), based on two independent samples. Sankhya A, 29(1), 95-102.
- Tarlow, K. R. (2017). An improved rank correlation effect size statistic for single-case designs: Baseline corrected Tau. Behavior Modification, 41(4), 427-467.
- What Works Clearinghouse. (2022). What Works Clearinghouse procedures and standards handbook, version 5.0. US Department of Education, Institute of Education Sciences.
