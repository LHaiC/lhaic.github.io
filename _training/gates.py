"""Validate saved measurements. Never writes or promotes a model."""

import json
import sys
from pathlib import Path

report = [json.loads(line) for line in Path(sys.argv[1]).read_text().splitlines()]
assert [r["name"] for r in report] == ["prod", "old", "gru", "cos"]
for r in report:
    assert r["agree"] == r["total"] == 1386 and r["delta"] < 1e-5
r = report[-1]
assert r["size"] <= 180000 and r["ms"] < 0.15
for key, size in dict(
    legacy=133, card=56, natural=63, fresh=127, template=500, hard=500
).items():
    assert r[key]["n"] == size and r[key]["fp"] == 0, (key, r[key])
assert (
    r["natural"]["correct"] >= 54
    and r["legacy"]["correct"] >= 131
    and r["card"]["correct"] == 56
)
assert r["template"]["correct"] == 500 and r["hard"]["correct"] >= 495
print(
    "Metric gates passed. Jekyll and integration checks must also pass before promotion."
)
