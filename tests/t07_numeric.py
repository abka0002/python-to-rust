import math

LEARNING_RATE = 0.5
EPOCHS = 200


def make_data(n: int, slope: float, intercept: float):
    xs = [i / n for i in range(n)]
    ys = [slope * x + intercept for x in xs]
    return xs, ys


def mse(xs, ys, w, b):
    return sum((w * x + b - y) ** 2 for x, y in zip(xs, ys)) / len(xs)


def fit(xs, ys, lr=LEARNING_RATE, epochs=EPOCHS):
    w, b = 0.0, 0.0
    n = len(xs)
    for epoch in range(epochs):
        grad_w = sum(2 * (w * x + b - y) * x for x, y in zip(xs, ys)) / n
        grad_b = sum(2 * (w * x + b - y) for x, y in zip(xs, ys)) / n
        w -= lr * grad_w
        b -= lr * grad_b
        if epoch % 50 == 0:
            print(f"epoch {epoch:3d}  loss {mse(xs, ys, w, b):.5f}")
    return w, b


def sigmoid(z: float) -> float:
    return 1 / (1 + math.exp(-z))


def std_dev(values: list[float]) -> float:
    m = sum(values) / len(values)
    var = sum((v - m) ** 2 for v in values) / (len(values) - 1)
    return math.sqrt(var)


def factorial(n: int) -> int:
    return 1 if n <= 1 else n * factorial(n - 1)


def is_prime(n: int) -> bool:
    if n < 2:
        return False
    i = 2
    while i * i <= n:
        if n % i == 0:
            return False
        i += 1
    return True


if __name__ == "__main__":
    xs, ys = make_data(100, 3.0, -1.0)
    w, b = fit(xs, ys)
    print(f"w = {w:.3f}, b = {b:.3f}")
    print(round(sigmoid(0.0), 3), f"{sigmoid(2.0):.4f}")
    print(f"{std_dev([2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]):.4f}")
    print(factorial(10), [p for p in range(20) if is_prime(p)])
    print(math.floor(2.7), math.ceil(2.1), abs(-3), abs(-2.5), round(2.5), round(3.5), int(7.9))
    print(f"{math.pi:.4f} {math.log(math.e):.1f} {math.hypot(3, 4)}")
    print(10 / 4, 10 // 4, -7 // 2, -7 % 3, 2 ** 0.5 > 1.41, 1e3, 5 * 1.0)
    x = 5
    x **= 2
    x //= 3
    print(x, float(x), max(3, 8, 1), min(2.5, 1.0))
    for i in range(10, 0, -3):
        print(i, end=" ")
    print()
    for i in range(0, 10, 4):
        print(i, end=" ")
    print()
