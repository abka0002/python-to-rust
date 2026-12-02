"""Functions as values: callbacks, key functions, lambdas passed to your own functions."""


def apply(f, values):
    return [f(v) for v in values]


def apply_twice(f, x):
    return f(f(x))


def count_if(pred, items):
    n = 0
    for it in items:
        if pred(it):
            n += 1
    return n


def combine(op, a: float, b: float) -> float:
    return op(a, b)


def transform(words: list[str], fn) -> list[str]:
    return [fn(w) for w in words]


def square(x):
    return x * x


def shout(s: str) -> str:
    return s.upper() + "!"


def area(rect):
    return rect[0] * rect[1]


def by_second(pair):
    return pair[1]


def run_all(steps, start):
    value = start
    for name, weight in steps:
        value = apply_twice(lambda v: v + weight, value)
        print(name, value)
    return value


print(apply(square, [1, 2, 3]))
print(apply(lambda v: v * 10, [1, 2, 3]))
print(apply_twice(square, 3), apply_twice(lambda x: x - 1, 10))
print(count_if(lambda n: n % 2 == 0, [1, 2, 3, 4, 6]), count_if(lambda n: n > 2, [1, 2, 3]))
print(combine(lambda a, b: a * b, 3.0, 4.0), combine(max, 2.5, 1.5), combine(pow, 2.0, 3.0))
print(" ".join(transform(["a", "b"], shout)), " ".join(transform(["Ab", "cD"], str.lower)), " ".join(transform(["x"], lambda w: w * 3)))
factor = 3
print(apply(lambda v: v * factor, [1, 2]))

rects = [(3, 4), (1, 1), (2, 5)]
print(sorted(rects, key=area), max(rects, key=area), min(rects, key=area))
pairs = [("b", 2), ("a", 3), ("c", 1)]
pairs.sort(key=by_second)
print(pairs[0][0], pairs[-1][0], max(pairs, key=lambda p: p[1])[0], min(pairs, key=by_second)[0])
names = ["bob", "Alice", "carol"]
print(" ".join(sorted(names, key=str.lower)), " ".join(sorted(names, key=len)), max(names, key=len))
print(list(map(square, [4, 5])), list(filter(lambda n: n > 4, [3, 5, 8])), list(map(shout, ["hey"]))[0])
print(run_all([("first", 1), ("second", 10)], 0))
