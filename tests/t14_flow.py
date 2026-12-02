def quicksort(xs: list[int]) -> list[int]:
    if len(xs) <= 1:
        return xs
    pivot = xs[0]
    smaller = [x for x in xs[1:] if x < pivot]
    larger = [x for x in xs[1:] if x >= pivot]
    return quicksort(smaller) + [pivot] + quicksort(larger)


def merge(a: list[int], b: list[int]) -> list[int]:
    out = []
    i = j = 0
    while i < len(a) and j < len(b):
        if a[i] <= b[j]:
            out.append(a[i])
            i += 1
        else:
            out.append(b[j])
            j += 1
    out.extend(a[i:])
    out.extend(b[j:])
    return out


def normalize(name):
    name = name.strip().lower()
    name = name.replace(" ", "_")
    return name


def histogram(data: list[int], width: int = 20) -> list[str]:
    peak = max(data)
    rows = []
    for i, v in enumerate(data):
        bar = "#" * (v * width // peak)
        rows.append(f"{i:2d} | {bar} {v}")
    return rows


def stats(values):
    n = len(values)
    mean = sum(values) / n
    lo, hi = min(values), max(values)
    return n, mean, lo, hi


def moving_average(xs: list[float], k: int) -> list[float]:
    out = []
    for i in range(len(xs) - k + 1):
        window = xs[i:i + k]
        out.append(sum(window) / k)
    return out


def count_matches(words: list[str], prefix: str) -> int:
    return len([w for w in words if w.startswith(prefix)])


def parse_kv(line: str) -> tuple[str, int]:
    key, value = line.split("=")
    return key.strip(), int(value)


def safe_parse(lines: list[str]) -> dict[str, int]:
    result = {}
    errors = 0
    for line in lines:
        try:
            k, v = parse_kv(line)
            result[k] = v
        except ValueError:
            errors += 1
    result["errors"] = errors
    return result


if __name__ == "__main__":
    print(quicksort([5, 3, 8, 1, 9, 2, 7]))
    print(merge([1, 4, 6], [2, 3, 5, 7, 8]))
    print(normalize("  Hello World "))
    for row in histogram([3, 7, 10, 4]):
        print(row)
    n, mean, lo, hi = stats([2.0, 4.0, 9.0])
    print(n, mean, lo, hi)
    print(moving_average([1.0, 2.0, 3.0, 4.0, 5.0], 3))
    print(count_matches(["apple", "apricot", "banana"], "ap"))
    parsed = safe_parse(["a = 1", "b=22", "c = x"])
    print(parsed["a"], parsed["b"], parsed["errors"], len(parsed))
    names = ["delta", "alpha", "charlie", "bravo"]
    names.sort()
    print(names[0], names[-1], "alpha" in names, min(names), max(len(n) for n in names))
    by_len = sorted(names, key=lambda s: (len(s), s))
    print(" ".join(by_len))
    table = {"x": 1.5, "y": 2.5}
    doubled = {k: v * 2 for k, v in table.items()}
    print(sum(doubled.values()), max(doubled.values()))
    total = 0
    for a in range(3):
        for b in range(a, 3):
            if (a + b) % 2 == 0:
                total += a * b
    print(total)
    s = ""
    for ch in "abc":
        s = ch + s
    print(s, s == "cba", s < "d", "b" in s, s.upper().lower())
    counter = 10
    counter -= 3
    counter *= 2
    counter %= 5
    print(counter, counter == 4, bool(counter), bool(0), float(counter) / 3 > 1)
