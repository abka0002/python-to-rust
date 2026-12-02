"""Linear regression with gradient descent, written the usual NumPy way."""
import numpy as np


def predict(X, w, b):
    return X @ w + b


def mse(y_true, y_pred):
    return np.mean((y_true - y_pred) ** 2)


def gradients(X, y, w, b):
    n = len(y)
    error = predict(X, w, b) - y
    grad_w = 2.0 / n * X.T @ error
    grad_b = 2.0 / n * np.sum(error)
    return grad_w, grad_b


def fit(X, y, lr=0.05, epochs=200):
    w = np.zeros(X.shape[1])
    b = 0.0
    history = []
    for epoch in range(epochs):
        grad_w, grad_b = gradients(X, y, w, b)
        w -= lr * grad_w
        b -= lr * grad_b
        if epoch % 50 == 0:
            history.append(mse(y, predict(X, w, b)))
    return w, b, history


def standardize(X):
    mean = X.mean(axis=0)
    std = X.std(axis=0)
    return (X - mean) / std, mean, std


def r2_score(y_true, y_pred):
    ss_res = np.sum((y_true - y_pred) ** 2)
    ss_tot = np.sum((y_true - np.mean(y_true)) ** 2)
    return 1.0 - ss_res / ss_tot


X = np.array([
    [1.0, 2.0],
    [2.0, 1.0],
    [3.0, 4.0],
    [4.0, 3.0],
    [5.0, 6.0],
    [6.0, 5.0],
])
y = np.array([8.1, 6.9, 18.2, 16.8, 28.1, 27.0])

Xs, mean, std = standardize(X)
print([round(float(v), 4) for v in mean], [round(float(v), 4) for v in std])

w, b, history = fit(Xs, y)
print(f"w = [{w[0]:.4f}, {w[1]:.4f}], b = {b:.4f}")
for i, loss in enumerate(history):
    print(f"epoch {i * 50:3d}: mse = {loss:.5f}")

pred = predict(Xs, w, b)
print(f"final mse = {mse(y, pred):.5f}, r2 = {r2_score(y, pred):.5f}")
for target, guess in zip(y, pred):
    print(f"{target:6.2f} {guess:6.2f} {abs(target - guess):.3f}")

residual = y - pred
worst = int(np.argmax(np.abs(residual)))
print("worst sample:", worst, f"{residual[worst]:.3f}")
