"""Objects with special methods, exceptions, loop-else, tuple assignment, setdefault: compared with Python."""
from typing import Optional


class Stack:
    def __init__(self, items=None):
        self.items = items if items is not None else []

    def push(self, x: int) -> None:
        self.items.append(x)

    def pop(self) -> int:
        if not self.items:
            raise IndexError("pop from empty stack")
        return self.items.pop()

    def peek(self) -> Optional[int]:
        return self.items[-1] if self.items else None

    def __len__(self) -> int:
        return len(self.items)

    def __contains__(self, x: int) -> bool:
        return x in self.items

    def __getitem__(self, i: int) -> int:
        return self.items[i]

    def __setitem__(self, i: int, value: int) -> None:
        self.items[i] = value

    def __eq__(self, other: "Stack") -> bool:
        return self.items == other.items

    def __str__(self) -> str:
        return "Stack(" + ", ".join(str(i) for i in self.items) + ")"

    @property
    def empty(self) -> bool:
        return len(self.items) == 0

    @staticmethod
    def of(*values: int) -> "Stack":
        s = Stack()
        for v in values:
            s.push(v)
        return s


class InsufficientFunds(Exception):
    pass


class Account:
    def __init__(self, owner: str, balance: float = 0.0):
        self.owner = owner
        self.balance = balance
        self.log: list[str] = []

    def withdraw(self, amount: float) -> float:
        if amount > self.balance:
            raise InsufficientFunds(f"{self.owner} has only {self.balance:.2f}")
        self.balance -= amount
        self.log.append(f"-{amount}")
        return self.balance


def find_first(items: list[int], target: int) -> Optional[int]:
    for i, v in enumerate(items):
        if v == target:
            return i
    return None


def safe_div(a: float, b: float) -> float:
    try:
        return a / b
    except ZeroDivisionError:
        return float("inf")
    finally:
        pass


def classify(n: int) -> str:
    for d in range(2, n):
        if n % d == 0:
            break
    else:
        return "prime"
    return "composite"


s = Stack.of(1, 2, 3)
s.push(4)
print(len(s), s.pop(), s.peek(), 2 in s, 9 in s, s[0], s, s.empty, Stack().empty)
t = Stack([1, 2, 3])
t[0] = 10
t[0] = t[0] - 9
print(s == t, s != Stack(), s.peek() is None, Stack().peek() is None)
acct = Account("Ada", 100.0)
try:
    acct.withdraw(30.0)
    acct.withdraw(500.0)
except InsufficientFunds as e:
    print("refused:", e)
try:
    Stack().pop()
except IndexError as e:
    print("error:", e)
print(acct.balance, len(acct.log), find_first([5, 6, 7], 6), find_first([5], 1), safe_div(1.0, 0.0), safe_div(1.0, 4.0))
print(classify(7), classify(9), classify(2))
pos = find_first([1, 2, 3], 3)
if pos is not None:
    print("found at", pos + 1)
x, y = 1, 2
x, y = y, x + y
matrix = [[1, 2], [3, 4]]
matrix[0][1], matrix[1][0] = matrix[1][0], matrix[0][1]
total = 0
i = 0
while i < 10:
    i += 1
    if i % 2:
        continue
    if i > 8:
        break
    total += i
print(x, y, matrix, total, i)
nested = {"a": [1, 2], "b": [3]}
nested["a"].append(5)
nested.setdefault("c", []).append(7)
flat = [v for vs in nested.values() for v in vs]
print(sorted(flat), sum(len(v) for v in nested.values()), len(sorted(nested)), max(nested, key=lambda k: len(nested[k])), min(nested, key=lambda k: nested[k][0]))
