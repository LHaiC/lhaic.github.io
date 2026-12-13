"""Append word and Han bigram support for rejecting out-of-domain predictions."""

import re
import json
import sys
from pathlib import Path

src = Path("tmp/v2") / (sys.argv[1] + ".bin")
data = src.read_bytes()
n = int.from_bytes(data[:4], "little")
meta = json.loads(data[4 : 4 + n])
evidence = {}
for line in Path("_training/topics.tsv").read_text().splitlines():
    label, en, zh, *_ = line.split("|")
    words = set(re.findall(r"[a-z]{4,}", en)) - set(
        "what have your with from about yourself where when would this tell like were model could".split()
    )
    for s in zh.split(";"):
        words.update(s[i : i + 2] for i in range(len(s) - 1))
    evidence[label] = sorted(words)
meta["evidence"] = evidence
header = json.dumps(meta, ensure_ascii=False).encode()
out = Path("openhai/models/reflex-v1.bin")
out.parent.mkdir(exist_ok=True)
out.write_bytes(len(header).to_bytes(4, "little") + header + data[4 + n :])
