"""Single inheritance: inherited methods, overriding, super().__init__ and super().method()."""
import math


class Shape:
    sides = 0

    def __init__(self, name: str):
        self.name = name
        self.tags = []

    def area(self) -> float:
        return 0.0

    def perimeter(self) -> float:
        return 0.0

    def describe(self) -> str:
        return f"{self.name}: area {self.area():.2f}, perimeter {self.perimeter():.2f}"

    def tag(self, label: str):
        self.tags.append(label)

    def is_larger_than(self, limit: float) -> bool:
        return self.area() > limit


class Circle(Shape):
    def __init__(self, radius: float):
        super().__init__("circle")
        self.radius = radius

    def area(self) -> float:
        return math.pi * self.radius ** 2

    def perimeter(self) -> float:
        return 2 * math.pi * self.radius


class Rectangle(Shape):
    sides = 4

    def __init__(self, width: float, height: float, name: str = "rectangle"):
        super().__init__(name)
        self.width = width
        self.height = height

    def area(self) -> float:
        return self.width * self.height

    def perimeter(self) -> float:
        return 2 * (self.width + self.height)

    def describe(self) -> str:
        base = super().describe()
        return base + f" ({self.width} x {self.height})"


class Square(Rectangle):
    def __init__(self, side: float):
        super().__init__(side, side, "square")

    def describe(self) -> str:
        return "square! " + super().describe()


class Counter:
    def __init__(self, start: int = 0):
        self.count = start
        self.step = 1

    def tick(self):
        self.count += self.step
        return self.count


class DoubleCounter(Counter):
    def __init__(self):
        Counter.__init__(self, 10)
        self.step = 2

    def reset(self):
        self.count = 0


c = Circle(1.5)
r = Rectangle(2.0, 3.0)
s = Square(4.0)
print(c.describe())
print(r.describe())
print(s.describe())
print(c.name, r.name, s.name, c.sides, r.sides, s.sides)
c.tag("round")
c.tag("red")
s.tag("big")
print(len(c.tags), ", ".join(c.tags), len(r.tags), s.tags[0])
print(c.is_larger_than(5.0), r.is_larger_than(10.0), s.is_larger_than(10.0))
print(round(s.area() + r.area() + c.area(), 3), s.width, s.height)

d = DoubleCounter()
d.tick()
print(d.tick(), d.count, d.step)
d.reset()
print(d.tick())
