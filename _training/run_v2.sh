#!/usr/bin/env bash
# Run from the repository root. Artifacts stay in tmp until manually reviewed.
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
mkdir -p tmp/v1/{_training,openhai} tmp/v2c
git archive cb1f0f2 openhai | tar -x -C tmp/v1
cp tmp/v1/openhai/*.js tmp/v1/
patch -s -d tmp/v1 -p1 <_training/legacy-agent.patch
cp _training/{train.py,pack.py,holdout.txt} tmp/v1/_training/
cat _training/{topics,card-candidate,agent-candidate}.tsv >tmp/v1/_training/topics.tsv
for seed in 42 2026 3407; do
  (cd tmp/v1 && python _training/train.py "$seed" --fast && python _training/pack.py "$seed" && cp openhai/models/reflex-v1.bin "$seed.bin")
done
node _training/audit-v1.mjs tmp/v1/{42,2026,3407}.bin
python _training/v2data.py
python _training/gru_v2.py
for seed in 42 2026 3407; do python _training/cosine.py "$seed"; done
python _training/export_v2.py
python _training/gru_reference.py openhai/models/reflex-v1.bin tmp/v1/3407.bin tmp/v2c/gru.bin
node _training/agent-eval.mjs --v2 | tee tmp/v2c/report
python _training/gates.py tmp/v2c/report
