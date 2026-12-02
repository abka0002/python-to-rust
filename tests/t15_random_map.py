import random
from random import randint


def roll(n: int) -> list[int]:
    return [randint(1, 6) for _ in range(n)]


def noisy_line(n: int, slope: float, noise: float) -> list[float]:
    return [slope * i + random.gauss(0.0, noise) for i in range(n)]


if __name__ == "__main__":
    random.seed(42)
    dice = roll(200)
    print(len(dice), min(dice) >= 1, max(dice) <= 6)
    ys = noisy_line(50, 2.0, 0.1)
    print(len(ys), abs(ys[10] - 20.0) < 1.0)
    u = random.random()
    v = random.uniform(5.0, 6.0)
    print(0.0 <= u < 1.0, 5.0 <= v <= 6.0)
    deck = list(range(10))
    random.shuffle(deck)
    print(sorted(deck) == list(range(10)), random.choice(deck) in deck)
    nums = list(map(int, "3 1 4 1 5".split()))
    squares = list(map(lambda v: v * v, nums))
    odd = list(filter(lambda v: v % 2 == 1, nums))
    print(nums, squares, odd, sum(map(float, ["1.5", "2.5"])))
    words = [w.upper() for w in map(str, nums)]
    print("".join(words))
