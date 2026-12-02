import numpy as np

A = np.array([[4.0, 1.0, 2.0], [1.0, 3.0, 0.0], [2.0, 0.0, 5.0]])
b = np.array([1.0, 2.0, 3.0])

x = np.linalg.solve(A, b)
print([round(float(v), 6) for v in x])
print([round(float(v), 6) for v in A @ x])
Ainv = np.linalg.inv(A)
print([round(float(v), 6) for v in Ainv[0]])
print(round(float(np.linalg.det(A)), 6), round(float(np.linalg.norm(b)), 6))
print(np.allclose(A @ Ainv, np.eye(3)), np.allclose(Ainv @ b, x))

# normal equations for least squares
X = np.column_stack([np.ones(5), np.arange(5.0)])
y = np.array([1.1, 2.9, 5.2, 7.1, 8.8])
theta = np.linalg.inv(X.T @ X) @ X.T @ y
print([round(float(t), 5) for t in theta], X.shape)
outer = np.outer(b, b)
print(outer.shape, outer[1, 2], outer.sum())
print(np.diag(b).tolist(), np.identity(2).tolist())

# random numbers: the sequence differs from NumPy's, so only properties are printed
np.random.seed(0)
u = np.random.rand(1000)
g = np.random.randn(1000)
ints = np.random.randint(0, 10, size=500)
W = np.random.normal(0.0, 0.1, size=(3, 4))
U = np.random.uniform(-1.0, 1.0, (2, 5))
print(u.shape, g.shape, ints.shape, W.shape, U.shape)
print(u.min() >= 0.0, u.max() < 1.0, 0.4 < u.mean() < 0.6, abs(g.mean()) < 0.2, 0.8 < g.std() < 1.2)
print(ints.min() >= 0, ints.max() <= 9, abs(W.mean()) < 0.2, U.min() >= -1.0)
rng = np.random.default_rng(42)
noise = rng.normal(0.0, 1.0, size=200)
picks = rng.integers(0, 5, size=50)
perm = rng.permutation(6)
print(noise.shape, picks.max() < 5, sorted(perm.tolist()), rng.random() < 1.0)
idx = np.arange(6)
np.random.shuffle(idx)
print(sorted(idx.tolist()), np.random.choice(5) < 5, np.random.random() < 1.0)
