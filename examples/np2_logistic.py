"""A small logistic-regression classifier and a scaler, as classes around NumPy arrays."""
import numpy as np


def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))


class StandardScaler:
    def __init__(self):
        self.mean = np.zeros(1)
        self.scale = np.ones(1)
        self.fitted = False

    def fit(self, X):
        self.mean = X.mean(axis=0)
        self.scale = X.std(axis=0)
        self.fitted = True

    def transform(self, X):
        return (X - self.mean) / self.scale


class LogisticRegression:
    def __init__(self, n_features, lr=0.1):
        self.w = np.zeros(n_features)
        self.b = 0.0
        self.lr = lr
        self.losses = []

    def predict_proba(self, X):
        return sigmoid(X @ self.w + self.b)

    def predict(self, X):
        return (self.predict_proba(X) >= 0.5).astype(int)

    def loss(self, X, y):
        p = np.clip(self.predict_proba(X), 1e-12, 1.0 - 1e-12)
        return -np.mean(y * np.log(p) + (1.0 - y) * np.log(1.0 - p))

    def step(self, X, y):
        n = X.shape[0]
        error = self.predict_proba(X) - y
        self.w -= self.lr * (X.T @ error) / n
        self.b -= self.lr * error.sum() / n

    def fit(self, X, y, epochs=300):
        for epoch in range(epochs):
            self.step(X, y)
            if epoch % 100 == 0:
                self.losses.append(self.loss(X, y))

    def accuracy(self, X, y):
        return float(np.mean(self.predict(X) == y))


X = np.array([
    [2.0, 1.0], [1.5, 2.5], [3.0, 1.5], [2.5, 3.0],
    [6.0, 5.5], [7.0, 6.0], [5.5, 7.0], [6.5, 6.5],
])
y = np.array([0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0])

scaler = StandardScaler()
scaler.fit(X)
Xs = scaler.transform(X)
print(scaler.fitted, [round(float(m), 3) for m in scaler.mean])

model = LogisticRegression(2, lr=0.5)
model.fit(Xs, y)
print([round(float(v), 4) for v in model.w], round(model.b, 4))
print([round(float(l), 5) for l in model.losses])
print("accuracy:", model.accuracy(Xs, y))
print("predictions:", model.predict(Xs).tolist())
probs = model.predict_proba(Xs)
print("confident:", int(np.sum((probs < 0.1) | (probs > 0.9))), "of", len(probs))

new_point = scaler.transform(np.array([[4.0, 4.5], [1.0, 1.0]]))
print([round(float(p), 3) for p in model.predict_proba(new_point)])
