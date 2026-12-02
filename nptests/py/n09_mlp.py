import numpy as np


def one_hot(labels, num_classes):
    out = np.zeros((len(labels), num_classes))
    for i, label in enumerate(labels):
        out[i, label] = 1.0
    return out


def softmax(z):
    shifted = z - z.max(axis=1, keepdims=True)
    e = np.exp(shifted)
    return e / e.sum(axis=1, keepdims=True)


def cross_entropy(probs, targets):
    return -np.mean(np.sum(targets * np.log(probs + 1e-12), axis=1))


class MLP:
    def __init__(self, n_in, n_hidden, n_out, seed=0):
        rng = np.random.default_rng(seed)
        self.W1 = rng.normal(0.0, 0.5, (n_in, n_hidden))
        self.b1 = np.zeros(n_hidden)
        self.W2 = rng.normal(0.0, 0.5, (n_hidden, n_out))
        self.b2 = np.zeros(n_out)

    def forward(self, X):
        self.h = np.tanh(X @ self.W1 + self.b1)
        return softmax(self.h @ self.W2 + self.b2)

    def backward(self, X, probs, targets, lr):
        n = X.shape[0]
        d_out = (probs - targets) / n
        dW2 = self.h.T @ d_out
        db2 = d_out.sum(axis=0)
        d_h = (d_out @ self.W2.T) * (1.0 - self.h ** 2)
        dW1 = X.T @ d_h
        db1 = d_h.sum(axis=0)
        self.W2 -= lr * dW2
        self.b2 -= lr * db2
        self.W1 -= lr * dW1
        self.b1 -= lr * db1

    def predict(self, X):
        return np.argmax(self.forward(X), axis=1)


X = np.array([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
y = np.array([0, 1, 1, 0])
T = one_hot(y, 2)
model = MLP(2, 8, 2)
losses = []
for epoch in range(2000):
    probs = model.forward(X)
    if epoch % 500 == 0:
        losses.append(cross_entropy(probs, T))
    model.backward(X, probs, T, 0.5)
print(len(losses), losses[0] > losses[-1])
print(model.predict(X).shape, T.shape, T.sum())
acc = np.mean(model.predict(X) == y)
print(acc >= 0.5)
