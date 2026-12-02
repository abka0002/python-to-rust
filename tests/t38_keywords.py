"""Keyword arguments of user functions, dataclasses and built-ins; text padding."""
from dataclasses import dataclass


@dataclass
class Config:
    lr: float
    epochs: int = 10
    name: str = "run"


def train(steps: int, lr: float = 0.1, verbose: bool = False) -> float:
    loss = 1.0
    for _ in range(steps):
        loss *= 1.0 - lr
    if verbose:
        print("done")
    return loss


params = dict(lr=0.5, momentum=0.9)
print(sorted(params.items())[0][1], len(params))
cfg = Config(lr=0.01, name="test")
print(cfg.lr, cfg.epochs, cfg.name, round(train(steps=3, lr=0.5), 4), round(train(2, verbose=True), 4))
words = "one two  three".split(sep=" ")
print(len(words), "|".join("a,b,c".rsplit(",", maxsplit=1)), "x".center(5, "-"), "ab".center(5), "ab".center(6, "*") + "|", "7".zfill(3))
w = 7
print("ab".ljust(5, ".") + "|", "ab".rjust(w, "_"), "ab".ljust(w) + "|", "abc".center(w, "+"), "abcd".center(w), "long text".center(4))
print(int("12"), pow(2, exp=5), round(number=2.567, ndigits=1))
scores = {"a": 1}
print(scores.get("b", 0), scores.get("a"), scores.setdefault("c", 5), sum([1, 2], start=3))
