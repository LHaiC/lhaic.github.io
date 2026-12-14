import torch
import sys
import torch.nn.functional as F
import numpy as np
from torch import nn
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.feature_selection import chi2
from sklearn.metrics import f1_score
from pathlib import Path
from featurizer import features, atoms, exact
from v2data import data

out = Path("tmp/v2c")
out.mkdir(parents=True, exist_ok=True)


def vocab_for(rows):
    cv = CountVectorizer(analyzer=lambda s: exact(atoms(s)), binary=True)
    x = cv.fit_transform(t for t, y in rows)
    values = chi2(x, [y for t, y in rows])[0]
    names = cv.get_feature_names_out()
    ids = np.argsort(-values, kind="stable")[:2048]
    return {k: i for i, k in enumerate(sorted(names[ids]))}


def batch(rows, vocab):
    feats = [features(t, vocab) for t, y in rows]
    idx = nn.utils.rnn.pad_sequence(
        [torch.tensor([i for i, w in f]) for f in feats], batch_first=True
    )
    weights = nn.utils.rnn.pad_sequence(
        [torch.tensor([w for i, w in f]) for f in feats], batch_first=True
    )
    return idx, weights, torch.tensor([y for t, y in rows])


def quant(x):
    axes = -1 if x.ndim > 1 else 0
    s = (x.detach().abs().amax(axes, keepdim=True) / 127).clamp(min=1e-7).half().float()
    return (x.detach() / s).round().clamp(-127, 127).to(torch.int8), s


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.emb = nn.Parameter(torch.randn(4096, 32) * 0.02)
        self.gamma = nn.Parameter(torch.ones(32))
        self.a = nn.Linear(32, 64)
        self.b = nn.Linear(64, 64)
        self.skip = nn.Linear(32, 64, bias=False)
        self.P = nn.Parameter(F.normalize(torch.randn(127, 3, 64), dim=-1))
        self.qat = False

    def q(self, x):
        if not self.qat:
            return x
        q, s = quant(x)
        return x + (q * s - x).detach()

    def encode(self, idx, weights):
        n = weights.ne(0).sum(1, keepdim=True)
        w = F.dropout(weights, 0.15, self.training)
        u = F.embedding_bag(
            idx, self.q(self.emb), mode="sum", per_sample_weights=w
        ) / torch.sqrt(n + 1e-8)
        u = u * torch.rsqrt(u.square().mean(1, keepdim=True) + 1e-6) * self.gamma
        h = F.relu(F.linear(u, self.q(self.a.weight), self.q(self.a.bias)))
        z = F.linear(h, self.q(self.b.weight), self.q(self.b.bias)) + F.linear(
            u, self.q(self.skip.weight)
        )
        return z / (z.norm(dim=-1, keepdim=True) + 1e-8)

    def forward(self, i, w, epoch):
        p = F.normalize(self.q(F.normalize(self.P, dim=-1)), dim=-1)
        z = self.encode(i, w)
        sims = (z @ p.flatten(0, 1).T).reshape(-1, 127, 3)
        beta = 8 + 24 * min(1, max(0, (epoch - 5) / 24))
        scores = (
            sims[:, :, 0]
            if epoch < 5
            else sims.amax(-1)
            if self.qat or not self.training
            else torch.logsumexp(sims * beta, -1) / beta
        )
        return scores, F.relu(p @ p.transpose(1, 2) - 0.92).triu(
            diagonal=1
        ).square().sum() / 127


def train(seed):
    torch.set_num_threads(2)
    torch.manual_seed(seed)
    rows, cal, _ = data()
    v = vocab_for(rows)
    train = batch(rows, v)
    val = batch(cal, v)
    model = Net()
    opt = torch.optim.AdamW(model.parameters(), lr=0.004)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 40, eta_min=0.00025)
    best = -10
    for epoch in range(40):
        if epoch == 5:
            model.eval()
            with torch.no_grad():
                z = model.encode(*train[:2]).numpy()
                for c in range(127):
                    centers = (
                        KMeans(n_clusters=3, n_init=3, random_state=seed)
                        .fit(z[train[2].numpy() == c])
                        .cluster_centers_
                    )
                    model.P[c].copy_(F.normalize(torch.from_numpy(centers), dim=1))
                opt.state.pop(model.P, None)
        model.train()
        model.qat = epoch >= 30
        for ix in torch.randperm(len(rows)).split(128):
            i, w, y = [t[ix] for t in train]
            scores, div = model(i, w, epoch)
            known = y >= 0
            loss = F.cross_entropy(
                18 * (scores[known] - 0.15 * F.one_hot(y[known], 127)), y[known]
            )
            neg = scores[~known] - 0.32
            if len(neg):
                loss += (
                    4
                    * (
                        F.relu(neg.amax(1)).square()
                        + 0.1 / 18 * torch.logsumexp(18 * neg, 1)
                    ).mean()
                )
            opt.zero_grad()
            (loss + 0.1 * div).backward()
            opt.step()
        scheduler.step()
        model.eval()
        with torch.no_grad():
            s, _ = model(*val[:2], epoch)
            score, pred = s.max(1)
            true = val[2]
            idmask = true >= 0
            f = f1_score(true[idmask], pred[idmask], average="macro")
            fpr = float((score[~idmask] >= 0.48).float().mean())
            print(epoch, round(f, 4), round(fpr, 4), flush=True)
            if model.qat and f - 5 * fpr > best:
                best = f - 5 * fpr
                torch.save(
                    dict(
                        net=model.state_dict(),
                        vocab={str(k): i for k, i in v.items()},
                        epoch=epoch,
                        score=best,
                    ),
                    out / f"{seed}.pt",
                )


if __name__ == "__main__":
    train(int(sys.argv[1]))
