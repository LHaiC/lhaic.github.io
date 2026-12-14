# OpenHAI intent routing

## SubwordCosineNet-127 · local release candidate

**Local GO for the complete router. No remote release.** The previous
`reflex-v1.bin` remains unchanged. The shared runtime and Worker now select
`subword-v2.bin` (SHA-256 `283c0bed49937fe0e95eb40c36988ce99307c2f8ddd2a76dcbc977fd394b06bb`).
Only the new binary loads on unmatched prompts. The artifact passes the 180,000-byte limit. It misses the optional 95 KB gzip
target and the 120–160 KB raw target. The fresh one-example-per-class suite
shows poor recall. Do not treat the regression score as open-domain accuracy.

### Pre-change audit

Baseline means the checkout before this task, with the pending agent questions
included. Rebuild that snapshot from cb1f0f2 plus legacy-agent.patch. Live and
local curl calls returned choices[].text and choices[].message.content respectively
for the two endpoint formats, including English, Chinese, fallback and prior-turn
tests. Both reject stream=true with 400. The live endpoint did not yet have
the local subagent reply. The actual contract is non-streaming, 400 prompt
characters, hai-0.1. No POST was used to change remote state.

| Natural v1 collision | Branch matched | Wrong → expected |
|---|---|---|
| Does adding workers speed you up? | `speed you up` | bottleneck → scaling |
| 你的记忆传输速率呢 | `记忆` | memory → bandwidth |

The complete original expressions are in legacy-agent.patch (bottleneck) and
cb1f0f2:openhai/model-questions.js (memory). Worker count plus speed and
memory transfer intent now take precedence. No test question lookup table is used.

| Original 22 misses | Raw correct | Rescues | Wrong accepts | Correct but below probability only | Also failed evidence or UNK |
|---|---:|---:|---:|---:|---:|
| Production 67 | 0 | 0 | 0 | 0 | 0 |
| 127 seed 42 | 7 | 1 | 0 | 5 | 1 |
| 127 seed 2026 | 7 | 1 | 0 | 5 | 1 |
| 127 seed 3407 | 6 | 1 | 0 | 5 | 0 |
| Subword, same original misses | 18 | 12 | 0 | — | — |

In each of the 2026 and 3407 runs, only 5 of the 21 rejected examples
were correct predictions blocked solely by the old 0.8 cutoff. Each GRU has
its own fitted temperature. The rebuilt 127 classifier has 490 vocabulary
entries including PAD and UNK. Training OOV was 0/453,073 characters on
24,000 rows, versus 39/1,202 (3.24%) on the 63 questions. The 67 classifier
had 98/1,202 (8.15%). These rates show coverage loss but do not prove that
OOV alone caused rejection. Older raw counts elsewhere in this document
included a question subsequently covered by a debugging rule.

### Data and calibration

The previous 127 labels included unknown. For this experiment the 126 known
topics plus swarm form 127 positive labels. OOD is a loss term for cosine,
never a prototype. The GRU control uses an explicit background label.
The remaining two story answers come from context. Labels in the historical
sets remain unchanged, including the unknown control in the legacy set.

The 127 bilingual natural-v2 probes were authored before positive synthesis.
There are 5,971 synthetic positives (3,303 EN, 2,382 ZH, 286 mixed), 45–53
per class. The generator rotates six concepts per language, lab situations,
direct questions, persona framings and terse forms. There are additional
authored indirect questions for the 32 agent classes. Frames recur across
classes. These are generated examples, not 5,971 independently collected
utterances. Max within-class atom-set Jaccard was 0.615385. The audit found
zero normalized full-question containment in either direction and 818 shared
character 8-grams (partial domain terms are allowed). No visitor data was used.

Use 5,463 ID + 1,300 OOD training rows. Calibration holds out 508 ID frames,
250 disjoint hard negatives and a separate 500 template negatives. Hard OOD
evaluation is 500 rows, including five fixed traps. Many negatives use shared
task grammar. This is a finite regression gate. Rules were revised after
inspecting misses, so neither the original nor the newly authored set is
a blind measure of the final hybrid. The neural fit does not train on them.

The model selects 2,048 unigrams/bigrams by training-only chi-square. It
adds 2,048 signed UTF-8 FNV-1a buckets. Repetitions use log TF by signed ID.
The JS loop folds variance pooling into RMSNorm. Both use a residual 32→64
projection, 3 normalized prototypes per class and max cosine at runtime.
The 163,776 int8 values include biases. The file also holds 32 FP32 gains,
row scales (a 256-value FP16 palette for the embeddings), three float64
thresholds and a gzip dictionary. Native DecompressionStream runs at load
only. No model runtime package or separate inference service is required.

AdamW trains 40 epochs, five with one center, then K-means initialization,
smooth pooling with beta 8–32, and ten hard-max QAT epochs. Seed selection
uses validation macro-F1 minus five times hard-negative FPR at a fixed
0.48 operating point, then searches the dual gate on held-out calibration
data. Raw selection scores were 0.7351 (42), 0.6727 (2026), 0.9021 (3407).
Seed 3407 epoch 32, zero-based, had macro-F1 0.9421 and 2/250 false accepts.
The exported thresholds are 0.325 cosine, 0.250 gap and 0.575 high override.
Calibration accepted 280 correct ID queries. The last two training rounds
used the same 127-way cosine design. The first corpus experiment without
extra agent situations left 14/500 standalone hard accepts. The selected
round had 66/500 before task rejection, a regression worth tracking.

### Measured ablations

Each row includes its router. Raw and gzip sizes include the dictionary.
Latency is the mean of 1,000 warm Node 24 calls to the neural scorer, cycling
through the two natural sets. Network, initial loading and UI time are excluded.

| Pipeline | Raw / gzip bytes | Legacy /133 | Card /56 | Natural v1 /63 | Natural v2 /127 | Template FPR | Hard FPR | Python/JS top-1 | ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Production BiGRU-67 + original rules | 103005 / 83110 | 131 | 56 | 39 | 12 | 0/500 | 265/500 | 1386/1386 | 2.689 |
| BiGRU-127 v1 seed 3407 + fixed rules | 121698 / 97621 | 133 | 56 | 44 | 16 | 0/500 | 0/500 | 1386/1386 | 2.733 |
| BiGRU-127 v2 + fixed rules | 157409 / 112965 | 133 | 56 | 48 | 28 | 0/500 | 0/500 | 1386/1386 | 2.721 |
| SubwordCosineNet-127 + fixed rules | 177285 / 173642 | 133 | 56 | 55 | 46 | 0/500 | 0/500 | 1386/1386 | 0.052 |

The v2 GRU first stopped prematurely and predicted mostly background. The
reported baseline is the longer 45-epoch run, seed 3407, selected at epoch
42 with its confidence gate included in validation. Raw top-1 without either
rules or thresholds is 39/63 and 39/127 for that GRU versus 57/63 and 81/127
for cosine. The cosine model has 7/500 template and 66/500 hard false accepts
when applying the geometric gate alone. The task filter declines 23 and 488
respectively. Most of the OOD gain is therefore attributable to routing.

| Pipeline | v1 rule hits / FP | v1 rescued / remaining | v2 rule hits / FP | v2 rescued / remaining | v2 wrong neural accepts |
|---|---:|---:|---:|---:|---:|
| Production | 39 / 2 | 0/22 | 9 / 5 | 3/113 | 0 |
| v1 GRU | 43 / 0 | 1/20 | 14 / 0 | 2/112 | 0 |
| v2 GRU | 43 / 0 | 5/20 | 14 / 0 | 14/112 | 1 |
| Cosine | 43 / 0 | 12/20 | 14 / 0 | 32/112 | 2 |

One v2 prompt classified as a coding task was declined before neural scoring.
Errors included autonomy → productivity and hold → clock. All four parity
runs used 1,379 benchmark prompts and seven Unicode/repetition edge cases.
The independent Python binary decoder matched all GRU scores exactly. Max
cosine score difference was 8.882e-16, within 1e-5, not bit-identical floats.
See metrics-v2.jsonl for counters. The runner only validates thresholds and
never deploys or changes a production model.

### Reproduce from repository root

Use Python 3.13, Node 24 and the pinned training dependencies. The archive
step needs commit cb1f0f2 in local history. Scratch output is under tmp.

```sh
bash _training/review_v2.sh    # replay binaries, independent references and gates
bash _training/run_v2.sh       # rebuild all seeds and repeat the report
# After either command, rerun the comparison without retraining
node _training/agent-eval.mjs --v2
```

The two baseline binaries under baselines are excluded from Jekyll.
The corpus sources are angles.psv and indirect.psv. Running build_v2.py
regenerates both TSVs. Keep eval-natural-v2.tsv separate. Never pack a
baseline into the live model directory. In separate terminals run Jekyll
and the Worker as documented in _worker/README.md. Install requests and
Playwright with Chromium, or set CHROMIUM to the browser executable.

```sh
python _training/test_v2.py http://127.0.0.1:18787/v1 http://localhost:4000
node _worker/test.mjs http://127.0.0.1:18787/mcp
```

The isolated candidate and final checkout passed a Docker Jekyll build,
both POST contracts, streaming rejection, the five hard traps, EN/ZH
three-turn continuations and explicit topic changes, and Chromium at 1280
and 390 px. Ultra remains an email draft. The local Worker also passed all
six MCP checks. For release, publish the versioned static asset with the
site and confirm its hash before switching the bundled Worker to the same
revision. Retain the v1 file for cached clients. No remote deploy was run.

## Historical v1 training and evaluation

Run from the root with Python 3.13, the dependencies in requirements.txt and Node 24.
The original BiGRU used seed 42. A training run writes artifacts under tmp/v2.
To try another seed, pass the same integer to all three commands. Packing replaces
the production asset, so compare results before publishing.

```sh
OPENBLAS_NUM_THREADS=1 python _training/train.py 42
python _training/pack.py 42
node _training/evaluate.mjs 42
```

The pipe-separated columns in topics.tsv are label, English seeds, Chinese seeds,
validation phrase, English probe and Chinese probe. Semicolons separate training
phrases. The generator expands prefixes, suffixes and spelling variants. It samples
24,000 unique labeled pairs, with 335 validation examples (five English frames per
class). Set --eval after the seed to export a saved checkpoint again. The additional
holdout is filtered against prior splits. No visitor messages were used.

The 374-symbol embedding has dimension 32. The bidirectional GRU uses 64 units per
direction, mean/max pooling and a 128-unit head over 67 labels including unknown.
The binary contains a little-endian uint32 header length, JSON tensor directory,
vocabulary, labels, calibration and lexical evidence, then 91,139 signed bytes.
Each tensor is dequantized once to float32. JavaScript uses double accumulators.
The browser fetches the binary on the first unresolved question. Wrangler bundles
it directly. Publish Pages and verify both answers.json and the binary before
deploying the Worker. Only the site needs rebuilding for answer text edits.

Explicit rules run first. The classifier supplements unmatched prompts. It must
predict a known label with a matching training word or Han bigram, fewer than 45%
unknown characters and probability at least 0.8. The validation temperature grid
selected 1.0. Context lookup scans prior lines using rules only. Answer selection
is seeded separately. Pairs in _data/openhai-answers.yml alternate English and
Chinese. The first pair is canonical. Unknown prompts use three choices per language.

## Evaluation

First pass without extra framing or embedding dropout gave validation macro-F1
0.574, 0.620 and 0.510. With augmentation, seeds 42, 2026 and 3407 reached
0.663, 0.564 and 0.569. The selected CPU run took 154 seconds. Exact English
capitalization in test preprocessing initially caused a parity failure. Normalizing
input case fixed it. Python and JS INT8 top labels agree on 267/267 cases.

The first 134 prompts were used for diagnosis. The next 134 had one literal
overlap removed, leaving 67 English and 66 Chinese prompts. These are small,
author-written probes with shared vocabulary. They do not measure unrestricted
conversation quality. The final routing rules have also been regression-tested
on these questions, so a future release should collect new blind probes.

| Method | Macro-F1 on 133 | Correct |
| --- | ---: | ---: |
| Historical rules at 86c7964, fewer intents | 0.587 | 80 |
| Expanded rules | 0.967 | 128 |
| Character TF-IDF + logistic regression | 0.889 | — |
| FP32 neural classifier | 0.764 | — |
| INT8 neural classifier | 0.768 | 103 |
| Hybrid | 0.985 | 131 |

The hybrid gain over expanded rules was three Chinese questions. English was tied
at 65/67. Both misses were rejected (model identity and synaptic links). On the
134 diagnostic probes the hybrid scored 131/134. The classifier alone was weaker
than TF-IDF. The rules remain important.

The original rejection check failed on 38/500. After limiting generic matches and
adding lexical evidence, false accepts were 2/500 and 0/500 on a second set.
Each uses 50 topics with ten frames. Framing stress tests passed 1035/1064.
Contrasting a skipped topic with a requested topic improved from 528/1024 to
1008/1024 after explicit exclusion parsing. These templated cases are correlated.
The evaluation script prints hybrid, expanded rule and standalone INT8 metrics
in that order. On the local desktop Chromium run, warm classification of a short
English prompt took approximately 4.1 ms median and 4.8 ms p95 over 100 calls.
A narrow viewport uses the same desktop CPU.

## System card experiment

The shipped 67-class network remains unchanged. To reproduce the 95-class
candidate, use a scratch copy of this directory under tmp, append card-candidate.tsv
to that copy's topics.tsv, and run train.py for seeds 42, 2026 and 3407. Pack
each in its own scratch root with an openhai/models directory. From the repository
root run `node _training/card-eval.mjs` with the three packed paths as arguments.

The 28 new labels are absent from the shipped network. On 56 bilingual probes
before the final passive-voice adjustment, new rules alone resolved 55, leaving
only "How is context compressed?" for the classifier. Counts below separate raw
argmax from routed results. The 133 old probes exclude the same duplicated
utterance as the earlier evaluation. All four hybrids rejected 500/500 existing
unrelated probes. All candidates matched Python top labels on 190 export checks.

| Weights | New raw /56 | New hybrid /56 | Old raw /133 | Old hybrid /133 |
| --- | ---: | ---: | ---: | ---: |
| Shipped | 0 | 55 | 103 | 131 |
| 42 | 41 | 55 | 104 | 131 |
| 2026 | 44 | 55 | 103 | 131 |
| 3407 | 43 | 56 | 95 | 131 |

Validation selected 42. The single additional answer from seed 3407 was not
a repeatable gain. The production grammar now accepts the missed passive form.
These prompts are regression examples and contain substantial keyword overlap.
They cannot establish performance on unconstrained phrasing.

## Agent and research humor experiment

Keep the deployed 67-class weights. The 127-class comparison used a scratch
copy of train.py, pack.py and holdout.txt in tmp/hidden/_training. Concatenate
topics.tsv, card-candidate.tsv and agent-candidate.tsv in that order into its
topics.tsv. From tmp/hidden, create openhai/models and run each seed (42, 2026,
3407) with Python `_training/train.py SEED --fast` followed by
`python _training/pack.py SEED`. Save each binary separately. From the repository
root run `node _training/agent-eval.mjs` followed by the packed paths.
Columns are count, rules correct, raw argmax correct, hybrid correct, rule misses,
correct rescues and incorrect rescues. A wrong rule bypasses the classifier.

The candidates train on 24,000 generated rows each. Their validation macro-F1
scores were 0.390, 0.432 and 0.443. All matched PyTorch INT8 on 254/254 export
checks. Core prompts and the 128 development paraphrases are regression checks,
not estimates of generalization. The original 64-question challenge scored 39
with rules and 40, 41, 41 with the hybrids before grammar adjustments. The
reviewer 2 prompt overlapped training after normalization and is excluded below.
The challenge has since been inspected and should not be reused as blind data.

| Weights | Raw new /63 | Hybrid new /63 | Rescued /22 | Hybrid old /133 |
| --- | ---: | ---: | ---: | ---: |
| Shipped | 0 | 39 | 0 | 131 |
| 42 | 34 | 40 | 1 | 130 |
| 2026 | 36 | 40 | 1 | 130 |
| 3407 | 31 | 40 | 1 | 132 |

All hybrids rejected 500/500 existing unrelated cases. The new rules supplied
39 correct answers and two wrong topics. The gain from retraining was one
additional answer. The next useful data would be diverse, independently authored
questions missing the trigger words. The three swarm story turns were added
separately and tested as dialogue, outside the classifier comparison.
