"""What still does not convert: every block below ends up in the report."""
import pandas as pd
import matplotlib.pyplot as plt
import numpy as np

counter = 0


def bump():
    global counter  # module-level state changed inside a function
    counter += 1


def timed(fn):  # a decorator: a function that wraps another function
    def wrapper(*args, **kwargs):
        return fn(*args, **kwargs)
    return wrapper


@timed
def slow_square(x: int) -> int:
    return x * x


def naturals():  # a generator that never ends
    n = 0
    while True:
        yield n
        n += 1


async def fetch(url: str) -> str:  # async code
    return url


class Robot:
    built = 0  # one counter shared by all objects, changed through the class

    def __init__(self, name: str):
        self.name = name
        Robot.built += 1


person = {"name": "Ada", "age": 36}  # a dict used as a record with mixed values

scores = pd.read_csv("scores.csv")  # pandas has no mechanical translation
x = np.linspace(0.0, 1.0, 5)
plt.plot(x, x ** 2)  # plotting is kept as a comment
plt.show()

print(Robot("R2").name, slow_square(4), person["name"])
