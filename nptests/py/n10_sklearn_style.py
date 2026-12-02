import numpy as np


class LinearRegression:
    """Ordinary least squares via the normal equation."""

    def __init__(self):
        self.coef_ = None
        self.intercept_ = 0.0

    def fit(self, X, y):
        Xb = np.hstack([np.ones((X.shape[0], 1)), X])
        theta = np.linalg.inv(Xb.T @ Xb) @ Xb.T @ y
        self.intercept_ = theta[0]
        self.coef_ = theta[1:]
        return self

    def predict(self, X):
        return X @ self.coef_ + self.intercept_

    def score(self, X, y):
        pred = self.predict(X)
        ss_res = ((y - pred) ** 2).sum()
        ss_tot = ((y - y.mean()) ** 2).sum()
        return 1 - ss_res / ss_tot


def train_test_split(X, y, test_ratio=0.25):
    n = len(X)
    n_test = int(n * test_ratio)
    return X[:-n_test], X[-n_test:], y[:-n_test], y[-n_test:]


def min_max_scale(X):
    lo = X.min(axis=0)
    hi = X.max(axis=0)
    return (X - lo) / (hi - lo)


def confusion_matrix(y_true, y_pred, n_classes):
    cm = np.zeros((n_classes, n_classes), dtype=int)
    for t, p in zip(y_true, y_pred):
        cm[t, p] += 1
    return cm


def accuracy(y_true, y_pred):
    return np.mean(y_true == y_pred)


def knn_predict(X_train, y_train, x, k=3):
    dists = np.sqrt(((X_train - x) ** 2).sum(axis=1))
    nearest = np.argsort(dists)[:k]
    votes = y_train[nearest]
    return int(np.bincount(votes).argmax())


X = np.array([[1.0, 2.0], [2.0, 0.5], [3.0, 1.5], [4.0, 3.0], [5.0, 2.5], [6.0, 4.0], [7.0, 3.5], [8.0, 5.0]])
y = 3.0 * X[:, 0] - 2.0 * X[:, 1] + 1.0
X_train, X_test, y_train, y_test = train_test_split(X, y)
model = LinearRegression().fit(X_train, y_train)
print([round(float(c), 4) for c in model.coef_], round(float(model.intercept_), 4))
print(round(float(model.score(X_test, y_test)), 6), X_train.shape, X_test.shape)
Xs = min_max_scale(X)
print(Xs.min(), Xs.max(), [round(float(v), 3) for v in Xs[1]])
labels = np.array([0, 0, 0, 1, 1, 1, 2, 2])
preds = np.array([knn_predict(X, labels, X[i]) for i in range(len(X))])
print(preds.tolist(), accuracy(labels, preds))
print(confusion_matrix(labels, preds, 3).tolist())
