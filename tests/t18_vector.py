class Vector:
    def __init__(self, x, y):
        self.x = x
        self.y = y

    def __repr__(self):
        return f"Vector({self.x}, {self.y})"

    def __add__(self, other):
        return Vector(self.x + other.x, self.y + other.y)

    def __sub__(self, other):
        return Vector(self.x - other.x, self.y - other.y)

    def __mul__(self, k):
        return Vector(self.x * k, self.y * k)

    def __lt__(self, other):
        return self.length() < other.length()

    def dot(self, other):
        return self.x * other.x + self.y * other.y

    def length(self):
        return (self.x ** 2 + self.y ** 2) ** 0.5


v = Vector(3, 4)
w = Vector(1, 2)
print(v, w, v.dot(w), v.length())
print(v + w, v - w, w * 3, w < v, v < w)
u = v + w + w
print(u.x, u.y)
