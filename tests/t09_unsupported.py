import numpy as np
import random
from typing import Iterator


def countdown(n: int) -> Iterator[int]:
    while n > 0:
        yield n
        n -= 1


def noisy(n: int) -> list[float]:
    return [random.random() for _ in range(n)]


def area(shape):
    match shape:
        case "square":
            return 1
        case _:
            return 0


def good(a: int, b: int) -> int:
    # this one converts fine
    return a * b + 1


async def fetch():
    return 1


with open("data.txt") as fh:
    text = fh.read()

arr = np.zeros(3)
print(good(2, 3))
squares = list(map(lambda v: v * v, [1, 2, 3]))
print(squares)
