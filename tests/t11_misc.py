def fizzbuzz(n: int) -> str:
    out = []
    for i in range(1, n + 1):
        if i % 15 == 0:
            out.append("FizzBuzz")
        elif i % 3 == 0:
            out.append("Fizz")
        elif i % 5 == 0:
            out.append("Buzz")
        else:
            out.append(str(i))
    return " ".join(out)


def gcd(a: int, b: int) -> int:
    while b:
        a, b = b, a % b
    return a


def fib(n: int) -> list[int]:
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]


def binary_search(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if xs[mid] == target:
            return mid
        if xs[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1


def transpose(m: list[list[int]]) -> list[list[int]]:
    return [[row[c] for row in m] for c in range(len(m[0]))]


def caesar(text: str, shift: int) -> str:
    result = ""
    for ch in text:
        if ch.isalpha() and ch.islower():
            result += chr((ord(ch) - ord("a") + shift) % 26 + ord("a"))
        else:
            result += ch
    return result


def temperature_report(readings: list[tuple[str, float]]) -> None:
    for city, temp in readings:
        status = "warm" if temp > 20 else "cold"
        print(f"{city:<10} {temp:5.1f} {status}")
    hottest = max(t for _, t in readings)
    print("max", hottest)


def to_binary(n: int) -> str:
    if n == 0:
        return "0"
    digits = ""
    while n > 0:
        digits = str(n % 2) + digits
        n //= 2
    return digits


if __name__ == "__main__":
    print(fizzbuzz(15))
    print(gcd(48, 18), fib(10), binary_search([1, 3, 5, 7, 9, 11], 7), binary_search([1, 3], 4))
    print(transpose([[1, 2, 3], [4, 5, 6]]))
    print(caesar("hello, world", 3), to_binary(37), int("42") + 1, float("2.5") * 2, str(3.0), str(7) + "!")
    temperature_report([("Karlsruhe", 23.4), ("Oslo", 11.0)])
    point = (3, 4)
    x, y = point
    print(x + y, point[0], len(point))
    evens = {n for n in range(10) if n % 2 == 0}
    print(len(evens), 4 in evens)
    lookup = {name: len(name) for name in ["ab", "cde"]}
    print(lookup["cde"], sorted(lookup.values()))
    flags = [True, False, True]
    print(sum(flags), flags[0], not flags[1], flags.count(True))
    text = "Line one\nLine two"
    for n, ln in enumerate(text.splitlines(), 1):
        print(n, ln, sep=": ")
    print("a\tb", 'quote"d', "back\\slash", "{braces}", f"{{literal}} {x}")
    values = [3, 1, 2]
    values.sort(reverse=True)
    values.remove(1)
    print(values, values.index(2), 1 in values)
    big = 1_000_000
    print(big, 0xFF, 1.5e-3, -x, +y, x - -y, (x + y) * 2, x - (y - 1), 2 ** 3 ** 2)
