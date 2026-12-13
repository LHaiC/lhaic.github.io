# OpenHAI intent routing

Run from the root with Python 3.13, the dependencies in requirements.txt and Node 24.
The shipped model uses seed 42. A training run writes artifacts under tmp/v2.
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
