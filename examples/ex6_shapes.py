"""Inheritance: subclasses share code from their base class and sit together in one list."""
import math


class Shape:
    def __init__(self, name: str):
        self.name = name
        self.scale = 1.0

    def area(self) -> float:
        raise NotImplementedError

    def describe(self) -> str:
        return f"{self.name} with area {self.area():.2f}"

    def grow(self, factor: float):
        self.scale *= factor


class Circle(Shape):
    def __init__(self, radius: float):
        super().__init__("circle")
        self.radius = radius

    def area(self) -> float:
        return math.pi * (self.radius * self.scale) ** 2


class Rect(Shape):
    def __init__(self, w: float, h: float):
        super().__init__("rect")
        self.w = w
        self.h = h

    def area(self) -> float:
        return self.w * self.h * self.scale * self.scale

    def describe(self) -> str:
        return f"{self.w} by {self.h} " + super().describe()


def total_area(shapes: list[Shape]) -> float:
    return sum(s.area() for s in shapes)


def largest(shapes: list[Shape]) -> Shape:
    best = shapes[0]
    for s in shapes:
        if s.area() > best.area():
            best = s
    return best


shapes = [Circle(1.0), Rect(2.0, 3.0), Circle(0.5)]
for s in shapes:
    print(s.describe())
print("total:", round(total_area(shapes), 3))
print("largest:", largest(shapes).name)
print("circles:", sum(1 for s in shapes if isinstance(s, Circle)))

for s in shapes:
    s.grow(2.0)
shapes.append(Rect(1.0, 1.0))
print(len(shapes), "shapes, total now", round(total_area(shapes), 3))
