"""Subclasses used through their base class: mixed lists, shared methods, isinstance."""
import math


class Shape:
    kind = "shape"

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
    kind = "round"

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


class Animal:
    def __init__(self, name):
        self.name = name
        self.energy = 5

    def speak(self):
        return "..."

    def play(self, minutes):
        self.energy -= minutes
        return self.energy

    def __str__(self):
        return f"{self.name} ({self.energy})"


class Dog(Animal):
    def speak(self):
        return "Woof"


class Cat(Animal):
    def __init__(self, name, indoor):
        super().__init__(name)
        self.indoor = indoor

    def speak(self):
        return "Meow" if self.indoor else "MEOW"


def total_area(shapes: list[Shape]) -> float:
    return sum(s.area() for s in shapes)


def largest(shapes: list[Shape]) -> Shape:
    best = shapes[0]
    for s in shapes:
        if s.area() > best.area():
            best = s
    return best


def loudest(a: Animal) -> str:
    return a.speak().upper() + "!"


shapes = [Circle(1.0), Rect(2.0, 3.0), Circle(0.5)]
for s in shapes:
    print(s.describe(), s.name, s.kind)
print(round(total_area(shapes), 3))
print(largest(shapes).describe())
print(sum(1 for s in shapes if isinstance(s, Circle)), [isinstance(s, Rect) for s in shapes].count(True))
for s in shapes:
    s.grow(2.0)
    s.scale += 1.0
print(round(total_area(shapes), 3), shapes[0].scale)
shapes.append(Rect(1.0, 1.0))
print(len(shapes), shapes[-1].name)

pets = [Animal("generic"), Dog("Rex"), Cat("Tom", True), Cat("Kit", False)]
for p in pets:
    print(p, p.speak(), loudest(p))
pets[1].play(3)
left = [p.play(1) for p in pets]
print(pets[1].energy, pets[1], left)
rex = Dog("Rex2")
print(rex.speak(), loudest(rex), rex, isinstance(rex, Animal), isinstance(rex, Cat))
