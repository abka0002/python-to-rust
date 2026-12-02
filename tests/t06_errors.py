class InsufficientStock(Exception):
    pass


class Inventory:
    def __init__(self):
        self.stock: dict[str, int] = {}

    def add(self, item: str, qty: int = 1) -> None:
        if qty <= 0:
            raise ValueError("qty must be positive")
        self.stock[item] = self.stock.get(item, 0) + qty

    def remove(self, item: str, qty: int = 1) -> None:
        available = self.stock.get(item, 0)
        if qty > available:
            raise InsufficientStock(f"{item}: wanted {qty}, only {available} in stock")
        self.stock[item] = available - qty

    def total(self) -> int:
        return sum(self.stock.values())


def parse_reading(line: str) -> float | None:
    try:
        return float(line)
    except ValueError:
        return None


def safe_div(a: float, b: float) -> float:
    if b == 0:
        raise ZeroDivisionError("division by zero")
    return a / b


if __name__ == "__main__":
    inv = Inventory()
    inv.add("resistor", 40)
    inv.add("capacitor", 12)
    try:
        inv.remove("capacitor", 20)
    except InsufficientStock as err:
        print(f"Cannot ship: {err}")
    try:
        inv.add("diode", 0)
    except ValueError as err:
        print("Rejected:", err)
    inv.remove("resistor", 5)
    print(inv.total(), "parts left")
    readings = ["21.5", "oops", "19"]
    good = 0
    for r in readings:
        value = parse_reading(r)
        if value is None:
            print("skip", r)
        else:
            good += 1
            print(value + 0.5)
    print(good)
    try:
        print(safe_div(1.0, 4.0))
        print(safe_div(1.0, 0.0))
    except ZeroDivisionError as e:
        print("error:", e)
    except Exception:
        print("other")
    result = 0
    try:
        result = int("12") + int("x3")
    except ValueError:
        result = -1
    finally:
        print("done", result)
