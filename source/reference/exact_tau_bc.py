"""Baseline-corrected Tau in exact rational arithmetic, as a referee for ties.

Removing the baseline trend can leave values that are exactly equal on paper but differ in the
16th digit in floating point, which turns a tie into a win or a loss.

    python3 reference/exact_tau_bc.py     adds "tauBCexact": [estimate, SE] to expected.json
"""
import json
import math
import pathlib
from fractions import Fraction as F
from statistics import median

path = pathlib.Path(__file__).with_name("expected.json")
cases = json.loads(path.read_text(), parse_float=F, parse_int=F)


def tau_bc(A, B, sign):
    m, n = len(A), len(B)
    slope = median([(A[j] - A[i]) / (j - i) for i in range(m) for j in range(i + 1, m)])
    y = [v - slope * i for i, v in enumerate(A + B)]
    a, b = y[:m], y[m:]
    q = [[F(1 + sign * ((v > u) - (v < u)), 2) for v in b] for u in a]
    est = sum(map(sum, q)) / (m * n)
    t = min(max(est, F(1, 2 * m * n)), 1 - F(1, 2 * m * n))
    q1 = sum(sum(v - est for v in r) ** 2 for r in q) / (m * n * n)
    q2 = sum(sum(r[j] - est for r in q) ** 2 for j in range(n)) / (m * m * n)
    q3 = sum((v - est) ** 2 for r in q for v in r) / (m * n)
    var = (t * (1 - t) + n * q1 + m * q2 - 2 * q3) / ((m - 1) * (n - 1))
    return float(2 * est - 1), 2 * math.sqrt(var)


differ = 0
rows = json.loads(path.read_text())
for case, row in zip(cases, rows):
    row["tauBCexact"] = tau_bc(case["A"], case["B"], 1 if case["dir"] == "increase" else -1)
    if abs(row["tauBCexact"][0] - row["tauBC"][0]) > 1e-9:
        differ += 1
        print(row["name"], "exact", row["tauBCexact"][0], "package", row["tauBC"][0])
path.write_text("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n")
print(f"{differ} of {len(rows)} package values differ from exact arithmetic")
