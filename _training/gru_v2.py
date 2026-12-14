import torch
import random
import json
from torch import nn
from v2data import labels, data
from featurizer import normalize
from build_v2 import read
from pathlib import Path
from sklearn.metrics import f1_score

torch.set_num_threads(3)
seed = 3407
torch.manual_seed(seed)
rng = random.Random(seed)
out = Path("tmp/v2c")
train, val, _ = data()
labels = labels + ["unknown"]


def convert(rows):
    return [(normalize(x), i if i >= 0 else 127) for x, i in rows]


train, val = convert(train), convert(val)
chars = ["", "?UNK"] + sorted(set("".join(x for x, _ in train)))
vocab = {c: i for i, c in enumerate(chars)}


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

tr, va = batches(train), batches(val)
best = -float("inf")
for epoch in range(45):
    rng.shuffle(tr)
    net.train()
    for x, y in tr:
        opt.zero_grad()
        loss = nn.functional.cross_entropy(net(x), y, label_smoothing=0.03)
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1)
        opt.step()
    net.eval()
    with torch.no_grad():
        prob = torch.cat([net(x) for x, _ in va]).softmax(1)
        conf, pred = prob.max(1)
        true = torch.cat([y for _, y in va])
        f = f1_score(true[true != 127], pred[true != 127], average="macro") - 5 * float(
            ((pred != 127) & (conf >= 0.8))[true == 127].float().mean()
        )
    print(epoch, f, flush=True)
    if f > best:
        best = f
        last = epoch
        torch.save(net.state_dict(), out / "gru.pt")
    elif epoch >= 30 and epoch - last >= 10:
        break
net.load_state_dict(torch.load(out / "gru.pt", weights_only=True))
meta = []
blob = bytearray()
for name, w in net.named_parameters():
    scale = float(w.detach().abs().max()) / 127
    blob.extend((w / scale).round().to(torch.int8).numpy().tobytes())
    meta.append([name, list(w.shape), scale])
evidence = {}
for line in read("angles.psv"):
    k, en, zh, *_ = line.split("|")
    evidence[k] = sorted(
        set(w for w in en.lower().replace(";", " ").split() if len(w) >= 4)
        | {s[i : i + 2] for s in zh.split(";") for i in range(len(s) - 1)}
    )
evidence["unknown"] = []
h = json.dumps(
    dict(chars=chars, labels=labels, meta=meta, evidence=evidence, temperature=1),
    ensure_ascii=False,
).encode()
(out / "gru.bin").write_bytes(len(h).to_bytes(4, "little") + h + blob)
