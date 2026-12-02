import numpy as np

X = np.array([[1.0, 2.0], [2.0, 1.0], [3.0, 4.0], [4.0, 3.0]])
y = np.array([5.0, 4.0, 11.0, 10.0])
learning_rate = 0.05
t0, t1 = 5, 50
history = []
names = ["w0", "w1"]
scale = len(names) * 1.5


def predict(w, b):
    return X @ w + b


def cost(w, b):
    return float(np.mean((predict(w, b) - y) ** 2))


def step(w, b):
    error = predict(w, b) - y
    grad_w = 2.0 / len(y) * X.T @ error
    grad_b = 2.0 * float(np.mean(error))
    history.append(cost(w, b))
    return w - learning_rate * grad_w, b - learning_rate * grad_b


def schedule(t):
    return t0 / (t + t1)


def label(i):
    return names[i].upper() + "!"


scaled = lambda v: v * scale

w = np.zeros(2)
b = 0.0
for it in range(200):
    w, b = step(w, b)
print([round(float(v), 3) for v in w], round(b, 3), len(history), history[0] > history[-1])
print(round(cost(w, b), 6), round(schedule(10), 4), label(1), scaled(2.0))
learning_rate = 0.01
w, b = step(w, b)
print(len(history))
