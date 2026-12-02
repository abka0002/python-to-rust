"""Fit y = w*x + b by gradient descent, with plain Python lists."""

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
        # gradients of the mean squared error
        grad_w = sum(2 * (w * x + b - y) * x for x, y in zip(xs, ys)) / n
        grad_b = sum(2 * (w * x + b - y) for x, y in zip(xs, ys)) / n
        w -= lr * grad_w
        b -= lr * grad_b
        if epoch % 50 == 0:
            print(f"epoch {epoch:3d}  loss {mse(xs, ys, w, b):.5f}")
    return w, b


if __name__ == "__main__":
    xs, ys = make_data(100, 3.0, -1.0)
    w, b = fit(xs, ys)
    print(f"w = {w:.3f}, b = {b:.3f}")
