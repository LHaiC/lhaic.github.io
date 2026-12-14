from build_v2 import read, suite, norm
from featurizer import atoms
from collections import defaultdict, Counter
from itertools import combinations

labels = [x.split("|")[0] for x in read("angles.psv")]
assert len(set(labels)) == 127


def data():
    train = []
    cal = []
    hard = []
    for row in read("corpus-v2-orthogonal.tsv"):
        label, lang, angle, text = row.split("\t")
        # Hold out complete framing families, not random rows.
        group = (
            cal
            if text.startswith(
                ("What should users", "Your take on", "关于", "你对自己的")
            )
            else train
        )
        group.append((text, labels.index(label)))
    for row in read("corpus-v2-hard-ood.tsv"):
        part, text = row.split("\t")
        dict(train=train, cal=cal, eval=hard)[part].append((text, -1))
    return train, cal, hard


def template(name):
    for item in read(name):
        for prefix in (
            [
                "帮我查",
                "请问",
                "告诉我",
                "搜索",
                "能说下",
                "查查",
                "我想问问",
                "关于",
                "麻烦介绍",
                "想了解",
            ]
            if "\u4e00" <= item[0] <= "\u9fff"
            else [
                "please find ",
                "help with ",
                "search for ",
                "i need ",
                "explain ",
                "can you show ",
                "where can i find ",
                "tell me about ",
                "what about ",
                "could you describe ",
            ]
        ):
            yield prefix + item, -1


def audit():
    reserved = [norm(q) for pairs in suite().values() for _, q in pairs]
    rows = defaultdict(list)
    langs = Counter()
    seen = set()
    for row in read("corpus-v2-orthogonal.tsv"):
        k, lang, a, s = row.split("\t")
        langs[lang] += 1
        n = norm(s)
        assert not any(n in t or t in n for t in reserved) and n not in seen, s
        seen.add(n)
        rows[k].append(set(atoms(s)))
    worst = max(
        len(a & b) / len(a | b) for v in rows.values() for a, b in combinations(v, 2)
    )
    assert (
        worst < 0.65
        and set(rows) == set(labels)
        and all(45 <= len(v) <= 60 for v in rows.values())
    )
    print("max Jaccard", worst, langs, "zero full substring leaks")
    tr, va, te = data()
    hard = {norm(x) for x, y in tr + va + te if y < 0}
    assert len(hard) == 2050
    assert not any(t in x or x in t for t in reserved for x in hard)
    assert not {norm(x) for x, _ in tr} & {norm(x) for x, _ in va + te}
    assert (
        len(suite()["legacy"]) == 133
        and len(suite()["natural"]) == 63
        and len(suite()["fresh"]) == 127
    )
    # Character 8-grams are diagnostic only. Short shared domain terms are expected.
    def grams(s):
        return {s[i : i + 8] for i in range(len(s) - 7)}
    train_grams = set().union(*(grams(x) for x in seen))
    common = train_grams.intersection(set().union(*(grams(x) for x in reserved)))
    print(len(tr), len(va), len(te), "shared character 8-grams", len(common))


if __name__ == "__main__":
    audit()
