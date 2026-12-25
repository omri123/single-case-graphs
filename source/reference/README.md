# Reference values

`expected.json` holds expected values for `tests/stats.test.ts`. To regenerate it (R with the SingleCaseES package, then Python 3):

```
Rscript reference/generate.R > reference/expected.json
python3 reference/exact_tau_bc.py
```
