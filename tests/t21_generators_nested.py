"""Generators, nested functions, lambdas bound to names, and a main() function."""
from typing import Iterator


def countdown(n: int) -> Iterator[int]:
    while n > 0:
        yield n
        n -= 1


def evens(limit):
    for i in range(limit):
        if i % 2 == 0:
            yield i


def pairs(words: list[str]):
    """Yield each word with its length."""
    for w in words:
        if not w:
            continue
        yield w, len(w)


def chain(a: list[int], b: list[int]):
    yield from a
    yield from b
    yield 99


def first_big(values: list[int], threshold: int):
    for v in values:
        if v > threshold:
            yield v
            return
    yield -1


def normalize(values: list[float]) -> list[float]:
    lo = min(values)
    hi = max(values)

    def scale(v: float) -> float:
        return (v - lo) / (hi - lo)

    return [scale(v) for v in values]


def summarize(numbers: list[int]) -> str:
    total = 0

    def describe(label: str, value: int) -> str:
        return f"{label}={value}"

    def is_big(v: int) -> bool:
        return v > limit

    limit = 10
    parts = []
    for n in numbers:
        total += n
        if is_big(n):
            parts.append(describe("big", n))
    parts.append(describe("total", total))
    return ", ".join(parts)


def fib_table(n: int) -> list[int]:
    def fib(k: int) -> int:
        if k < 2:
            return k
        return fib(k - 1) + fib(k - 2)

    return [fib(i) for i in range(n)]


def collect(limit: int) -> list[int]:
    seen = []

    def remember(x: int):
        seen.append(x)

    for i in range(limit):
        if i % 3 == 0:
            remember(i * i)
    return seen


square = lambda x: x * x
shout = lambda s: s.upper() + "!"


def main():
    print(list(countdown(5)))
    print(sum(evens(10)), [e for e in evens(7)])
    for word, size in pairs(["rust", "", "python"]):
        print(word, size)
    print(list(chain([1, 2], [3])))
    print(list(first_big([1, 5, 20, 30], 10)), list(first_big([1, 2], 10)))
    print(normalize([2.0, 4.0, 6.0]))
    print(summarize([3, 12, 7, 40]))
    print(fib_table(10))
    print(collect(10))
    print(square(7), shout("hi"))
    offset = 3
    add_offset = lambda v: v + offset
    print(add_offset(4), [add_offset(i) for i in range(3)])


if __name__ == "__main__":
    main()
