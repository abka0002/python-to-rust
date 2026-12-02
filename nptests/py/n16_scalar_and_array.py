"""Functions used for single numbers and for whole arrays: sigmoid, a loss, a distance."""
import numpy as np


def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))


def squared_error(y, y_hat):
    return (y - y_hat) ** 2


def distance(a, b):
    return np.sqrt(np.sum((a - b) ** 2))


def predict(x, w, b):
    return sigmoid(np.dot(x, w) + b)


X = np.array([[0.5, 1.5], [1.0, -1.0], [-2.0, 0.5]])
w = np.array([0.8, -0.4])
print(round(float(sigmoid(0.0)), 4), round(float(sigmoid(2.0)), 4))
print([round(float(v), 4) for v in sigmoid(np.array([-1.0, 0.0, 1.0]))])
print([[round(float(v), 3) for v in row] for row in sigmoid(X)])
print(squared_error(3.0, 2.5), [float(v) for v in squared_error(np.array([1.0, 2.0]), np.array([1.5, 0.0]))])
print(round(float(distance(X[0], X[1])), 4), round(float(distance(X, np.zeros((3, 2)))), 4))
print(round(float(predict(X[0], w, 0.1)), 4), [round(float(p), 4) for p in predict(X, w, 0.1)])
total = 0.0
for row in X:
    total += predict(row, w, 0.1)
print(round(float(total), 4))
