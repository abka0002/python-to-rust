"""Keyword forms of common calls: start=, default=, ndigits=, base=, sep=, atol=, decimals=, dtype=."""
import numpy as np

xs = [3, 1, 2]
for i, v in enumerate(xs, start=1):
    print(i, v)
empty: list[int] = []
print(max(empty, default=0), min(xs, default=9), sum(xs, start=10), sum(xs, 5), max([0.5, 2.5], default=1.0), min(empty, default=-1))
print(round(3.14159, ndigits=2), int("ff", base=16), int("101", 2), "|".join("a,b,c".split(sep=",", maxsplit=1)))
print(sorted(xs, key=lambda v: -v), list(zip(xs, "abc", strict=True))[0], "x".join(str(v) for v in xs))
print("%d items" % len(xs), "{} and {}".format(1, 2), "{a}-{b}".format(a=1, b=2), str(3.0))
a = np.array([1.0, 2.0, 4.0])
print(np.allclose(a, a + 1e-7, atol=1e-6), np.allclose(a, a + 1e-3, rtol=1e-2), np.round(a / 3.0, decimals=2).tolist())
print(a.sum(axis=0), a.std(ddof=1) > 1.5, np.linspace(0.0, 1.0, num=3).tolist(), np.arange(0, 6, 2).tolist())
print(np.mean(a, dtype=float), np.argmax(a, axis=0), a.astype(dtype=int).tolist(), np.sort(a)[::-1].tolist())
