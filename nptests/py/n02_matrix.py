import numpy as np

X = np.array([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])
w = np.array([0.5, -1.0, 2.0])

print(X.shape, X.shape[0], X.shape[1], X.size, len(X), X.ndim)
print(X[0, 0], X[1, 2], X[-1, -1])

y = X @ w
print(y.tolist())
print((X.T @ y).tolist())
G = X.T @ X
print(G.shape, G[0, 0], G[2, 1])
print(np.dot(X, w).tolist(), X.dot(w).tolist())

print(X.sum(), X.mean(), X.max(), X.min())
print(X.sum(axis=0).tolist(), X.sum(axis=1).tolist())
print(X.mean(axis=0).tolist(), np.mean(X, axis=1).tolist())
print(X.max(axis=0).tolist(), X.min(axis=1).tolist())
print(X.argmax(axis=1).tolist(), np.argmax(X, axis=0).tolist())
print([round(float(v), 5) for v in X.std(axis=0)])

row = X[1]
col = X[:, 1]
print(row.tolist(), col.tolist(), row.sum(), col.mean())
sub = X[:, 1:]
print(sub.shape, sub.tolist())
top = X[0:1, :2]
print(top.shape, top.tolist())

Z = np.zeros((2, 3))
Z[0, 1] = 7.0
Z[1] = w
Z[:, 2] = np.array([9.0, 8.0])
Z[0, 0] += 1.5
print(Z.tolist())

n, m = X.shape
total = 0.0
for i in range(n):
    for j in range(m):
        total += X[i, j] * (i + 1) * (j + 1)
print(total)

for r in X:
    print(r.sum(), r[0], len(r))

for i, r in enumerate(X):
    print(i, r.max())

centered = X - X.mean(axis=0)
print(centered.tolist())
scaled = X / X.sum(axis=1, keepdims=True)
print([round(float(v), 4) for v in scaled[0]])
print((X * 2.0 + 1.0).tolist())
print((X * X).sum(), (X ** 2).sum(), np.sqrt(X).sum() > 9.0)

I = np.eye(3)
print(I.tolist(), np.trace(G), np.trace(I))
flat = X.flatten()
print(flat.tolist(), X.reshape(3, 2).tolist(), X.reshape(-1).tolist())
print(np.zeros((2, 2)).tolist(), np.ones((1, 3)).tolist(), np.full((2, 2), 7.0).tolist())
both = np.vstack([X, X * 10.0])
print(both.shape, both[3, 2])
side = np.hstack([X, X])
print(side.shape, side[1, 5])
print(np.concatenate([w, w]).tolist())
