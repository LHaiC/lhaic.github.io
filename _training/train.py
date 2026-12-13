from pathlib import Path
import unicodedata
import torch
import random
import sys
import json
import time
from torch import nn
from sklearn.metrics import f1_score
from sklearn.pipeline import make_pipeline
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

root = Path(__file__).resolve().parents[1]
out = root / "tmp/v2"
out.mkdir(parents=True, exist_ok=True)
seed = int(sys.argv[1])
torch.set_num_threads(3)
torch.manual_seed(seed)
rng = random.Random(seed)
labels = []
train = []
val = []
test = []
for i, row in enumerate((root / "_training/topics.tsv").read_text().splitlines()):
    name, en, zh, v, t, z = row.split("|")
    labels.append(name)
    for phrases, prefix, suffix in [
        (
            en,
            "|hi |please |tell me about |explain |hai |can you explain |could you tell me |about |hey |openhai |i wonder |model |quick question |show me |what about |please explain |could you share ",
            "|?| please| today| in brief",
        ),
        (
            zh,
            "|请问|告诉我|你好|想知道|请介绍|能说说|关于|模型|好奇|请问一下|聊聊|我想了解|问一下|能介绍下|hi |openhai |请解释",
            "|？|呢|呀|吗",
        ),
    ]:
        for x in phrases.split(";"):
            for a in prefix.split("|"):
                for b in suffix.split("|"):
                    train.append((a + x + b, i))
    val.extend(
        [
            (a + v, i)
            for a in ["describe ", "briefly ", "now ", "give me ", "question on "]
        ]
    )
    test.extend([(t, i), (z, i)])
# Mix neutral framing with misspellings and distractor words.
augment = random.Random(789)
for i, row in enumerate((root / "_training/topics.tsv").read_text().splitlines()):
    _, en, zh, *_ = row.split("|")
    for j in range(220):
        cn = j % 2
        x = augment.choice((zh if cn else en).split(";"))
        if cn:
            a = augment.choice(
                [
                    "你",
                    "请问你",
                    "你能",
                    "可以说说",
                    "关于你的",
                    "那个",
                    "你的",
                    "能不能告诉我",
                    "如何",
                    "有没有",
                    "我很好奇",
                    "想问",
                    "请解释",
                ]
            )
            b = augment.choice(
                [
                    "啥",
                    "什么",
                    "是什么",
                    "如何",
                    "一下",
                    "呢？",
                    "吗",
                    "在哪里",
                    "吗？",
                    "是啥",
                    "如何呢",
                    "可以吗",
                ]
            )
        else:
            a = augment.choice(
                [
                    "what is your ",
                    "do you ",
                    "is there ",
                    "how can i ",
                    "can you ",
                    "i would like to know ",
                    "what about ",
                    "how does the ",
                    "where is ",
                    "is your ",
                    "how do you ",
                    "why is ",
                    "are you ",
                    "could you please ",
                    "tell me your ",
                    "",
                ]
            )
            b = augment.choice(
                [
                    " today?",
                    " do you use",
                    " for me",
                    " here",
                    " now",
                    " about yourself",
                    " in english",
                    " available",
                    " for this model",
                    " please",
                    " in detail",
                    "?",
                ]
            )
        if len(x) > 5 and augment.random() < 0.45:
            k = augment.randrange(1, len(x) - 1)
            x = x[:k] + x[k + 1 :]
        train.append((a + x + b, i))
held = {x for x, _ in val + test}
train = sorted(set((x, y) for x, y in train if x not in held))
chars = ["", "?UNK"] + sorted(set("".join(x for x, _ in train)))
vocab = {x: i for i, x in enumerate(chars)}


def encode(x):
    return [vocab.get(c, 1) for c in x]


def batches(rows):
    rows = sorted(rows, key=lambda a: len(a[0]))
    result = []
    for j in range(0, len(rows), 128):
        part = rows[j : j + 128]
        X = nn.utils.rnn.pad_sequence(
            [torch.tensor(encode(x)) for x, y in part], batch_first=True
        )
        result.append((X, torch.tensor([y for x, y in part])))
    return result


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.emb = nn.Embedding(len(chars), 32, padding_idx=0)
        self.gru = nn.GRU(32, 64, batch_first=True, bidirectional=True)
        self.head = nn.Sequential(
            nn.Linear(256, 128), nn.ReLU(), nn.Dropout(0.2), nn.Linear(128, len(labels))
        )

    def forward(self, x):
        mask = x.ne(0).unsqueeze(-1)
        emb = self.emb(x)
        if self.training:
            emb = nn.functional.dropout(emb, 0.15)
        if mask.all():
            h = self.gru(emb)[0]
        else:
            packed = nn.utils.rnn.pack_padded_sequence(
                emb, mask.sum(1).flatten(), batch_first=True, enforce_sorted=False
            )
            h = nn.utils.rnn.pad_packed_sequence(self.gru(packed)[0], batch_first=True)[
                0
            ]
        return self.head(
            torch.cat(
                [(h * mask).sum(1) / mask.sum(1), h.masked_fill(~mask, -1e9).amax(1)], 1
            )
        )


net = Net()
opt = torch.optim.AdamW(net.parameters(), lr=0.003, weight_decay=0.0001)
train = random.Random(101).sample(train, 24000)
test = [(unicodedata.normalize("NFKC", x).lower(), y) for x, y in test]
tr = batches(train)
va = batches(val)
te = batches(test)


@torch.no_grad()
def score(data):
    net.eval()
    pred = torch.cat([net(x) for x, _ in data])
    y = torch.cat([y for _, y in data])
    return f1_score(y, pred.argmax(1), average="macro"), pred, y


start = time.time()

print(len(train), len(val), len(test), len(chars), flush=True)
best = -1
for epoch in range(0 if "--eval" in sys.argv else 50):
    rng.shuffle(tr)
    net.train()
    for x, y in tr:
        opt.zero_grad()
        loss = nn.functional.cross_entropy(net(x), y, label_smoothing=0.03)
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1)
        opt.step()
    f, _, _ = score(va)
    print(epoch, round(f, 4), round(time.time() - start, 1), flush=True)
    if f > best:
        best = f
        last = epoch
        torch.save(net.state_dict(), out / f"{seed}.pt")
    elif epoch - last >= 6:
        break
net.load_state_dict(torch.load(out / f"{seed}.pt", weights_only=True))
fp = score(te)[0]
fp_extra = []
for row in (root / "_training/holdout.txt").read_text().splitlines():
    name, en, zh = row.split("|")
    fp_extra.extend((x, labels.index(name)) for x in [en, zh])
seen = {unicodedata.normalize("NFKC", x).lower() for x, _ in train + val + test}
extra = [
    (x, y) for x, y in fp_extra if unicodedata.normalize("NFKC", x).lower() not in seen
]
print("Holdout FP32", score(batches(extra))[0])
blob = bytearray()
meta = []
with torch.no_grad():
    for name, w in net.named_parameters():
        s = float(w.abs().max()) / 127
        q = (w / s).round().to(torch.int8)
        blob.extend(q.numpy().tobytes())
        meta.append([name, list(w.shape), s])
        w.copy_(q.float() * s)
f, logits, y = score(te)
_, vs, vy = score(va)
temps = [0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 1.0, 1.2]
temperature = min(temps, key=lambda t: nn.functional.cross_entropy(vs / t, vy).item())
print("validation temperature", temperature)
overlap = [x for x, y in fp_extra if (x, y) not in extra]
(out / "overlap.json").write_text(json.dumps(overlap, ensure_ascii=False))
print("Holdout literal overlaps:", overlap)

fe, le, _ = score(batches(extra))
print("Holdout INT8", fe)
(out / f"{seed}-extra.json").write_text(
    json.dumps(
        [
            [x, labels[i], labels[j]]
            for (x, i), j in zip(sorted(extra, key=lambda a: len(a[0])), le.argmax(1))
        ],
        ensure_ascii=False,
    )
)

header = json.dumps(
    dict(chars=chars, labels=labels, meta=meta, temperature=temperature),
    ensure_ascii=False,
).encode()
(out / f"{seed}.bin").write_bytes(len(header).to_bytes(4, "little") + header + blob)
(out / f"{seed}.json").write_text(
    json.dumps(
        [
            [x, labels[i], labels[j]]
            for (x, i), j in zip(
                sorted(test, key=lambda a: len(a[0])), logits.argmax(1)
            )
        ],
        ensure_ascii=False,
    )
)
print("RESULT", seed, score(va)[0], fp, f, len(blob), time.time() - start, flush=True)
if seed == 42 and "--fast" not in sys.argv:
    clf = make_pipeline(
        TfidfVectorizer(analyzer="char", ngram_range=(2, 4)),
        LogisticRegression(max_iter=150),
    )
    clf.fit(*zip(*train))
    print(
        "TF-IDF holdout",
        f1_score(
            [y for _, y in extra], clf.predict([x for x, _ in extra]), average="macro"
        ),
    )
    print(
        "baseline",
        f1_score(
            [y for _, y in test], clf.predict([x for x, _ in test]), average="macro"
        ),
    )
