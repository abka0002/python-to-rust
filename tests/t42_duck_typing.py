def describe(x):
    return f"<{x}>"


def double(x):
    return x + x


def first(items):
    return items[0]


class Dog:
    def speak(self) -> str:
        return "Woof"


class Robot:
    def speak(self) -> str:
        return "Beep"


def announce(thing):
    return thing.speak() + "!"


def show_all(a, b):
    return describe(a) + describe(b)


print(describe(3), describe("three"))
print(double(2), double("ab"), double([1, 2]))
print(first([1, 2]), first(["a", "b"]))
print(announce(Dog()), announce(Robot()))
print(show_all(1, 2), show_all("x", "y"))
