"""Patterns that have a more natural Rust form: if as an expression, match, moves, key functions."""
from enum import Enum


class Op(Enum):
    ADD = 1
    SUB = 2
    MUL = 3


def sign(x: float) -> int:
    if x > 0:
        return 1
    elif x < 0:
        return -1
    else:
        return 0


def bigger(a: int, b: int) -> int:
    if a > b:
        return a
    else:
        return b


def grade(score: int) -> str:
    # the usual ladder
    if score >= 90:
        label = "A"
    elif score >= 75:
        label = "B"
    else:
        label = "C"
    return label + "!"


def calc(op: str, a: float, b: float) -> float:
    if op == "+":
        return a + b
    elif op == "-":
        return a - b
    elif op in ("*", "x"):
        return a * b
    elif op == "/":
        if b == 0.0:
            return 0.0
        return a / b
    else:
        return 0.0


def apply(op: Op, a: int, b: int) -> int:
    if op == Op.ADD:
        result = a + b
    elif op == Op.SUB:
        result = a - b
    else:
        result = a * b
    return result


def weekday(n: int) -> str:
    if n == 0:
        name = "Mon"
    elif n == 1:
        name = "Tue"
    elif n in (5, 6):
        name = "weekend"
    else:
        name = "midweek"
    return name


def describe(code: int):
    if code == 200:
        print("ok")
    elif code == 404:
        print("not found")
    elif code == 500 or code == 503:
        print("server error")
    else:
        print("other", code)


def tokens(text: str) -> list[str]:
    words = text.split()
    cleaned = [w.strip(".,!").lower() for w in words]
    result = cleaned
    return result


def build(n: int) -> list[list[int]]:
    rows = []
    for i in range(n):
        row = [i * j for j in range(n)]
        rows.append(row)
    table = rows
    return table


class Team:
    def __init__(self, name: str, members: list[str]):
        self.name = name
        self.members = members
        self.log = []

    def add(self, member: str):
        self.members.append(member)
        self.log.append("added " + member)

    def rename(self, name: str):
        old = self.name
        self.name = name
        return old


print(sign(2.5), sign(-1.0), sign(0.0), bigger(3, 7), bigger(9, 2))
print(grade(95), grade(80), grade(10))
print(calc("+", 1.0, 2.0), calc("x", 3.0, 4.0), calc("/", 1.0, 0.0), calc("/", 9.0, 3.0), calc("?", 1.0, 1.0))
print(apply(Op.ADD, 2, 3), apply(Op.SUB, 2, 3), apply(Op.MUL, 2, 3))
print(weekday(0), weekday(1), weekday(6), weekday(3))
for status in [200, 404, 503, 418]:
    describe(status)
print(len(tokens("Hello, World! Hello.")), build(3))
names = ["ada", "bob"]
team = Team("core", names)
team.add("cy")
print(team.rename("kernel"), team.name, len(team.members), team.log[0])
level = 3
mode = "high" if level > 2 else "low"
if level % 2 == 0:
    parity = "even"
else:
    parity = "odd"
print(mode, parity)
