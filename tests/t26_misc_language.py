"""*args, class methods, enums, string formatting styles, star-unpacking, step slices, sys/time."""
import sys
import time
from enum import Enum, auto


class Color(Enum):
    RED = 1
    GREEN = 2
    DARK_BLUE = 3


class Level(Enum):
    LOW = auto()
    HIGH = auto()


class Status(Enum):
    OPEN = "open"
    DONE = "done"


def total(*numbers):
    result = 0
    for n in numbers:
        result += n
    return result


def describe(prefix: str, *words: str) -> str:
    return prefix + ": " + ", ".join(words) + f" ({len(words)})"


class Temperature:
    def __init__(self, celsius: float):
        self.celsius = celsius

    @classmethod
    def from_fahrenheit(cls, f: float):
        return cls((f - 32.0) * 5.0 / 9.0)

    @staticmethod
    def is_freezing(celsius: float) -> bool:
        return celsius <= 0.0

    def show(self) -> str:
        return "%.1f C" % self.celsius


def paint(c: Color) -> str:
    if c == Color.RED:
        return "warm"
    elif c in (Color.GREEN, Color.DARK_BLUE):
        return "cool"
    return "?"


def main():
    print(total(1, 2, 3), total(), total(10))
    print(describe("fruit", "apple", "pear"), describe("none"))
    values = [4, 5, 6]
    print(total(*values))

    t = Temperature.from_fahrenheit(212.0)
    print(t.show(), Temperature.is_freezing(-3.0), Temperature.is_freezing(t.celsius))

    favourite = Color.DARK_BLUE
    print(favourite, favourite.name, favourite.value, paint(favourite), paint(Color.RED))
    print(Color(2), Color(2) == Color.GREEN, len(Color), "-".join(c.name for c in Color))
    print(Level.HIGH.value, Level.LOW.name, Status.DONE.value, Status("open").name)
    counts = {Color.RED: 2, Color.GREEN: 5}
    counts[Color.RED] += 1
    print(counts[Color.RED], counts[Color.GREEN], Color.RED in counts, Color.DARK_BLUE in counts)

    name, score = "Ada", 91.456
    print("%s scored %.1f points (%d%%)" % (name, score, 91))
    print("%5d|%-5s|%05.1f|%x" % (42, "ab", 3.14159, 255))
    print("{} and {}".format("left", "right"), "{0}-{1}-{0}".format("a", "b"), "{who}: {n:.2f}".format(who=name, n=score))
    print("{:>6}|{:<6}|{:^6}|".format("r", "l", "c"), "{:05d} {:+.1f}".format(42, 2.5))
    print("hello world".title(), "hELLO".capitalize(), "MiXed".swapcase(), "prefix_name".removeprefix("prefix_"), "file.txt".removesuffix(".txt"))
    print("ABC".isupper(), "abc".islower(), "Abc".isupper(), "a,b,c".rfind(","), "hello".index("l"))

    items = [10, 20, 30, 40, 50, 60]
    first, *rest = items
    *init, last = items
    head, second, *middle, tail = items
    print(first, rest, init, last, head, second, middle, tail)
    print(items[::2], items[1::2], items[1:5:2], items[::-1], "abcdefg"[::2], "abcdefg"[1:6:2])

    start = time.time()
    time.sleep(0.01)
    elapsed = time.time() - start
    print(elapsed > 0.005, elapsed < 5.0, len(sys.argv) >= 1)
    if total(1, 1) != 2:
        sys.exit(3)
    sys.exit(0)


if __name__ == "__main__":
    main()
