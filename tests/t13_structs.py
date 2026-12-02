from dataclasses import dataclass, field


@dataclass
class Item:
    name: str
    price: float
    qty: int = 1
    tags: list[str] = field(default_factory=list)

    def cost(self) -> float:
        return self.price * self.qty


class Cart:
    def __init__(self, owner: str, coupon: float = 0.0):
        if coupon < 0 or coupon > 1:
            raise ValueError("coupon must be between 0 and 1")
        self.owner = owner.strip()
        self.items: list[Item] = []
        self.coupon = coupon
        self.log = [f"created for {self.owner}"]

    def add(self, item: Item) -> "Cart":
        self.items.append(item)
        self.log.append("add " + item.name)
        return self

    def subtotal(self) -> float:
        total = 0.0
        for it in self.items:
            total += it.cost()
        return total

    def total(self) -> float:
        return self.subtotal() * (1 - self.coupon)

    def cheapest(self) -> Item:
        best = self.items[0]
        for it in self.items[1:]:
            if it.price < best.price:
                best = it
        return best

    def rename(self, old: str, new: str) -> int:
        changed = 0
        for i in range(len(self.items)):
            if self.items[i].name == old:
                self.items[i].name = new
                self.items[i].qty += 1
                changed += 1
        return changed

    def by_tag(self) -> dict[str, list[str]]:
        groups: dict[str, list[str]] = {}
        for it in self.items:
            for tag in it.tags:
                if tag not in groups:
                    groups[tag] = []
                groups[tag].append(it.name)
        return groups

    def __str__(self):
        lines = [f"Cart of {self.owner}"]
        for it in self.items:
            lines.append(f"  {it.qty} x {it.name:<8} {it.cost():7.2f}")
        return "\n".join(lines)


class Matrix:
    def __init__(self, rows: int, cols: int):
        self.rows = rows
        self.cols = cols
        self.data = [[0.0] * cols for _ in range(rows)]

    def set(self, r: int, c: int, value: float) -> None:
        self.data[r][c] = value

    def multiply(self, other: "Matrix") -> "Matrix":
        out = Matrix(self.rows, other.cols)
        for i in range(self.rows):
            for j in range(other.cols):
                acc = 0.0
                for k in range(self.cols):
                    acc += self.data[i][k] * other.data[k][j]
                out.data[i][j] = acc
        return out

    def trace(self) -> float:
        return sum(self.data[i][i] for i in range(min(self.rows, self.cols)))


if __name__ == "__main__":
    cart = Cart("  Ada  ", 0.1)
    cart.add(Item("pen", 1.5, 4, ["office"]))
    cart.add(Item("lamp", 30.0, tags=["office", "home"]))
    cart.add(Item("tea", 4.25, qty=2))
    print(cart)
    print(f"{cart.subtotal():.2f} {cart.total():.2f}", cart.cheapest().name, len(cart.log))
    print(cart.rename("tea", "chai"), cart.items[2].name, cart.items[2].qty)
    groups = cart.by_tag()
    for tag in sorted(groups):
        print(tag, ",".join(groups[tag]))
    try:
        Cart("x", 2.0)
    except ValueError as e:
        print("bad cart:", e)
    m = Matrix(2, 2)
    m.set(0, 0, 1.0)
    m.set(0, 1, 2.0)
    m.set(1, 0, 3.0)
    m.set(1, 1, 4.0)
    p = m.multiply(m)
    print(p.data, p.trace(), p.rows)
    first = cart.items[0]
    first.qty = 10
    print(first.qty, first.name)
