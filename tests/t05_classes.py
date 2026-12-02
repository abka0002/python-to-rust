from dataclasses import dataclass


@dataclass
class Point:
    x: float
    y: float

    def norm(self) -> float:
        return (self.x ** 2 + self.y ** 2) ** 0.5

    def scaled(self, k: float) -> "Point":
        return Point(self.x * k, self.y * k)


class Account:
    """A bank account with a transaction log."""

    def __init__(self, owner: str, balance: float = 0.0):
        self.owner = owner
        self.balance = balance
        self.history: list[str] = []

    def deposit(self, amount: float) -> None:
        self.balance += amount
        self.history.append(f"deposit {amount:.2f}")

    def withdraw(self, amount: float) -> bool:
        if amount > self.balance:
            self.history.append("declined")
            return False
        self.balance -= amount
        self.history.append(f"withdraw {amount:.2f}")
        return True

    def __str__(self) -> str:
        return f"{self.owner}: {self.balance:.2f}"

    def __len__(self) -> int:
        return len(self.history)


class Counter:
    def __init__(self):
        self.n = 0

    def tick(self) -> int:
        self.n += 1
        return self.n


def total_balance(accounts: list[Account]) -> float:
    return sum(a.balance for a in accounts)


if __name__ == "__main__":
    p = Point(3.0, 4.0)
    print(p.norm(), p.scaled(2.0).norm(), p.x)
    acct = Account("Ada", 100.0)
    acct.deposit(50.0)
    ok = acct.withdraw(500.0)
    acct.withdraw(30.5)
    print(acct, ok, len(acct))
    for entry in acct.history:
        print(" -", entry)
    other = Account("Bob")
    other.deposit(10.0)
    print(total_balance([acct, other]))
    c = Counter()
    c.tick()
    print(c.tick(), c.n)
