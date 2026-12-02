from collections import Counter, defaultdict
import collections


def word_lengths(words: list[str]) -> dict[int, list[str]]:
    groups = defaultdict(list)
    for w in words:
        groups[len(w)].append(w)
    return groups


def letter_counts(text: str) -> Counter:
    counts = Counter()
    for ch in text:
        if ch.isalpha():
            counts[ch.lower()] += 1
    return counts


def totals(pairs: list[tuple[str, float]]) -> dict[str, float]:
    out = defaultdict(float)
    for name, amount in pairs:
        out[name] += amount
    return out


words = "the quick brown fox jumps over the lazy dog and the end".split()
freq = Counter(words)
print(freq["the"], freq["cat"], len(freq))
for word, n in freq.most_common(1):
    print(word, n)
groups = word_lengths(words)
for size in sorted(groups):
    print(size, " ".join(groups[size]))
letters = letter_counts("Hello World")
print(letters["l"], letters["o"], letters["z"], sum(letters.values()))
sums = totals([("a", 1.5), ("b", 2.0), ("a", 0.5)])
print(sums["a"], sums["b"], sums["zzz"])
seen = collections.defaultdict(int)
for x in [3, 1, 3, 3]:
    seen[x] += 1
print(seen[3], seen[1], seen[7])
index = defaultdict(set)
for i, w in enumerate(words):
    index[w[0]].add(i)
print(len(index["t"]), sorted(index["q"]))
tags: dict[str, list[str]] = {}
tags["x"] = []
tags["x"].append("one")
print(tags["x"][0], len(tags["x"]))
