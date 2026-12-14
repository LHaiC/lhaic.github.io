#!/usr/bin/env bash
# Evaluate the exact checked-in artifacts. No training, network or deployment.
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
mkdir -p tmp/v1 tmp/v2c
git archive cb1f0f2 openhai | tar -x -C tmp/v1
cp tmp/v1/openhai/*.js tmp/v1/
patch -s -d tmp/v1 -p1 <_training/legacy-agent.patch
cp _training/baselines/gru-v1-3407.bin tmp/v1/3407.bin
cp _training/baselines/gru-v2.bin tmp/v2c/gru.bin
cp openhai/models/subword-v2.bin tmp/v2c/cos.bin
python _training/v2data.py
python _training/reference_v2.py
python _training/gru_reference.py openhai/models/reflex-v1.bin tmp/v1/3407.bin tmp/v2c/gru.bin
node _training/agent-eval.mjs --v2 | tee tmp/v2c/report
python _training/gates.py tmp/v2c/report
