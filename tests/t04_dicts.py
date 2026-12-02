def word_count(text: str) -> dict[str, int]:
    counts = {}
    for word in text.lower().split():
        counts[word] = counts.get(word, 0) + 1
    return counts


def invert(d: dict[str, int]) -> dict[int, str]:
    return {v: k for k, v in d.items()}


if __name__ == "__main__":
    counts = word_count("the quick brown fox jumps over the lazy dog the end")
    for word in sorted(counts):
        print(word, counts[word])
    print(len(counts), "the" in counts, "cat" in counts)
    top = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    print(top[0][0], top[0][1])
    prices = {"apple": 0.5, "pear": 0.75}
    prices["fig"] = 2.0
    prices["apple"] += 0.25
    total = 0.0
    for name, price in sorted(prices.items()):
        total += price
        print(f"{name:<6}{price:6.2f}")
    print(total, prices.get("kiwi", 0.0), prices.get("pear"))
    del prices["pear"]
    print(len(prices), ",".join(sorted(prices.keys())))
    inv = invert({"a": 1, "b": 2})
    print(inv[1], inv[2])
    seen = set()
    for x in [3, 1, 3, 2, 1]:
        seen.add(x)
    print(len(seen), 2 in seen, sorted(seen))
    ages: dict[str, int] = {}
    ages["bo"] = 31
    if "bo" in ages:
        print(ages["bo"])
