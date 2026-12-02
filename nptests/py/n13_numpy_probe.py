import numpy as np

a = np.array([3.0, 1.0, 4.0, 1.0, 5.0, 9.0])
m = np.array([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])
print(a.sum(), a.mean(), a.min(), a.max(), a.argmax(), a.argmin(), round(float(a.std()), 6), round(float(a.var()), 6))
print(m.sum(axis=0).tolist(), m.sum(axis=1).tolist(), m.mean(axis=0).tolist(), m.max(axis=1).tolist(), m.argmax(axis=1).tolist())
print(m.T.tolist(), m.shape, m.size, m.ndim, len(m), a.shape, m.reshape(3, 2).tolist(), m.flatten().tolist())
print(np.sort(a).tolist(), np.argsort(a).tolist(), np.unique(a).tolist(), np.cumsum(a).tolist(), np.diff(a).tolist())
print(a[1:4].tolist(), a[::2].tolist(), a[-1], a[-2:].tolist(), m[0].tolist(), m[:, 1].tolist(), m[1, 2], m[0, :2].tolist())
print(a[a > 2].tolist(), (a > 2).sum(), np.where(a > 2, 1, 0).tolist(), np.any(a > 8), np.all(a > 0), np.count_nonzero(a > 2))
print((a * 2).tolist(), (a + a).tolist(), (a ** 2).tolist(), (a / 2).tolist(), (a // 2).tolist(), (a % 2).tolist(), (-a).tolist())
print(np.dot(a, a), (m @ m.T).tolist(), np.outer(a[:2], a[:2]).tolist(), np.sqrt(a).round(3).tolist(), np.abs(-a).tolist())
print(np.zeros(3).tolist(), np.ones((2, 2)).tolist(), np.full(3, 7.0).tolist(), np.eye(2).tolist(), np.arange(5).tolist(), np.arange(1, 2, 0.25).tolist())
print(np.linspace(0, 1, 5).tolist(), np.concatenate([a[:2], a[:2]]).tolist(), np.vstack([m, m]).shape, np.hstack([m, m]).shape)
print(np.maximum(a, 3).tolist(), np.minimum(a, 3).tolist(), np.clip(a, 2, 4).tolist(), np.exp(np.zeros(2)).tolist(), np.log(np.ones(2)).tolist())
print(np.mean(m), np.sum(m, axis=0).tolist(), np.max(a), np.min(m, axis=1).tolist(), np.median(a), np.prod(a[:3]), np.round(a / 3, 2).tolist())
print(a.astype(int).tolist(), np.array([1, 2]).astype(float).tolist(), a.copy().tolist() == a.tolist())
print(np.isclose(0.1 + 0.2, 0.3), np.allclose(a, a), np.array_equal(a, a), np.linalg.norm(a[:2]).round(4), np.trace(m[:, :2]), m.sum(), int(m.max()))
print(np.argmax(m), np.sum(a > 2), a.tolist().index(4.0), np.mean(a > 2), np.std(a, ddof=1).round(4), np.var(m, axis=0).tolist(), np.ptp(a))
b = a.copy()
b[0] = 100.0
b[1:3] = 0.0
b[b > 50] = -1.0
print(b.tolist(), a[0], np.sign(b).tolist(), np.floor(a / 2).tolist(), np.ceil(a / 2).tolist(), np.square(a[:2]).tolist(), np.power(a[:2], 3).tolist())
z = np.zeros((2, 3))
z[0, 1] = 5.0
z[1] = np.array([1.0, 2.0, 3.0])
z[:, 0] = 9.0
print(z.tolist(), np.transpose(m).shape, m.ravel().shape)
for row in m:
    print(row.sum(), end=" ")
for i, v in enumerate(a[:2]):
    print(i, v, end=" ")
print(sum(a), max(a), min(a), [float(v) for v in a[:2]], float(a[0]), int(a[1]), len(a), 4.0 in a)
