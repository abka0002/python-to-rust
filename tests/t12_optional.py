from typing import Optional

DEFAULT_NAME = "anonymous"


class Node:
    def __init__(self, label: str, weight: float = 1.0):
        self.label = label
        self.weight = weight
        self.children: list[Node] = []
        self.note: Optional[str] = None

    def add(self, child: "Node") -> None:
        self.children.append(child)

    def total(self) -> float:
        t = self.weight
        for ch in self.children:
            t += ch.total()
        return t

    def depth(self) -> int:
        if not self.children:
            return 1
        return 1 + max(ch.depth() for ch in self.children)

    @staticmethod
    def leaf(label: str) -> "Node":
        return Node(label, 0.5)

    @property
    def size(self) -> int:
        return 1 + sum(ch.size for ch in self.children)


def display_name(name: Optional[str] = None) -> str:
    if name is None:
        return DEFAULT_NAME
    return name.upper()


def find_user(users: dict[int, str], uid: int) -> Optional[str]:
    return users.get(uid)


def parse_port(text: str) -> Optional[int]:
    if not text.isdigit():
        return None
    port = int(text)
    if port > 65535:
        return None
    return port


def first_word(text: str) -> Optional[str]:
    words = text.split()
    if words:
        return words[0]
    return None


def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def scale(values: list[float], factor: float = 2) -> list[float]:
    return [v * factor for v in values]


if __name__ == "__main__":
    root = Node("root")
    a = Node("a", 2.0)
    a.add(Node.leaf("a1"))
    a.add(Node.leaf("a2"))
    root.add(a)
    root.add(Node("b", 3))
    root.note = "top"
    print(root.total(), root.depth(), root.size, len(root.children), root.children[0].label)
    if root.note is not None:
        print("note:", root.note)
    print(a.note is None)
    print(display_name(), display_name("kay"))
    users = {1: "ada", 2: "bob"}
    u = find_user(users, 2)
    v = find_user(users, 9)
    print(u, v, u is not None, v is None)
    if u:
        print(u.upper())
    port = parse_port("8080")
    bad = parse_port("http")
    print(port, bad, parse_port("70000"))
    if port is not None and port > 1024:
        print("unprivileged", port + 1)
    w = first_word("hello there")
    print(w, first_word("   "))
    print(clamp(1.7), clamp(-3), clamp(0.25, hi=0.2), scale([1.0, 2.5]), scale([1.0], 3))
    best: Optional[float] = None
    for x in [2.5, 9.0, 4.0]:
        if best is None or x > best:
            best = x
    print(best)
    limit = None
    count = 0
    limit = 3
    while limit is None or count < limit:
        count += 1
    print(count, limit or 0)
