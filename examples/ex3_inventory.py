class InsufficientStock(Exception):
    pass


class Inventory:
    """Stock levels per part name."""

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

    def __len__(self) -> int:
        return sum(self.stock.values())


if __name__ == "__main__":
    inv = Inventory()
    inv.add("resistor", 40)
    inv.add("capacitor", 12)
    try:
        inv.remove("capacitor", 20)
    except InsufficientStock as err:
        print(f"Cannot ship: {err}")
    inv.remove("resistor", 5)
    print(f"{len(inv)} parts left")
