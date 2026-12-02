# Variables that outlive the block they are first assigned in
MAX_ITEMS = 5
greeting = "hi"


def classify(score: int) -> str:
    if score >= 90:
        grade = "A"
    elif score >= 75:
        grade = "B"
    else:
        grade = "C"
    return grade


def first_negative(xs: list[int]) -> int | None:
    for x in xs:
        if x < 0:
            return x
    return None


def find_index(xs: list[str], target: str) -> int:
    idx = -1
    for i, x in enumerate(xs):
        if x == target:
            idx = i
            break
    return idx


def collatz_steps(n: int) -> int:
    steps = 0
    while n != 1:
        if n % 2 == 0:
            n = n // 2
        else:
            n = 3 * n + 1
        steps += 1
    return steps


def describe(xs: list[int], label: str = "values", limit: int = MAX_ITEMS) -> str:
    shown = xs[:limit]
    text = ", ".join(str(x) for x in shown)
    return f"{greeting} {label}: {text}"


def longest(words: list[str]) -> str:
    best = ""
    for w in words:
        if len(w) > len(best):
            best = w
    return best


def tally(text: str) -> dict[str, int]:
    out: dict[str, int] = {}
    for ch in text:
        if ch.isalpha():
            key = ch.lower()
            out[key] = out.get(key, 0) + 1
    return out


if __name__ == "__main__":
    print(classify(95), classify(80), classify(10))
    neg = first_negative([3, -4, 5])
    if neg is not None:
        print("negative:", neg + 0)
    print(first_negative([1, 2]) is None)
    print(find_index(["a", "b", "c"], "c"), find_index(["a"], "z"))
    print(collatz_steps(27))
    print(describe([1, 2, 3, 4, 5, 6, 7]))
    print(describe([9, 8], label="pair", limit=1))
    print(longest(["rust", "python", "go"]))
    t = tally("Hello, World")
    print(t["l"], t["o"], len(t))
    matrix = [[i * j for j in range(3)] for i in range(3)]
    flat = [v for row in matrix for v in row if v > 0]
    print(matrix, flat)
    label = "even" if len(flat) % 2 == 0 else "odd"
    print(label)
    i = 0
    total = 0
    while True:
        i += 1
        if i > 10:
            break
        if i % 2:
            continue
        total += i
    print(total)
    name = None
    if total > 10:
        name = "big"
    print(name)
    x: float = 3
    y = x / 2
    print(y, 3 < x + 1 <= 4, not (x > 2 and y < 1))
    assert total == 30, "unexpected total"
