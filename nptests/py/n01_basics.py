import numpy as np

a = np.array([1.0, 2.0, 3.0, 4.0])
b = np.array([0.5, 1.5, 2.5, 3.5])

print(len(a), a.shape, a.size, a.ndim)
print(a[0], a[-1], a[2])

c = a + b
d = a * b - 2.0 * a
e = (a - b) / (a + b)
f = a ** 2 + np.sqrt(b)
print(f"{c.sum():.4f} {d.sum():.4f} {e.sum():.4f} {f.sum():.4f}")
print(f"{a.mean():.4f} {a.std():.4f} {a.var():.4f} {a.min():.1f} {a.max():.1f}")
print(f"{np.mean(b):.4f} {np.std(b):.4f} {np.sum(b):.2f} {np.max(b):.1f} {np.min(b):.1f}")
print(a.argmax(), np.argmin(b), int(a.sum()))

dot = a @ b
print(f"{dot:.3f} {np.dot(a, b):.3f} {a.dot(b):.3f}")

z = np.zeros(3)
o = np.ones(4)
r = np.arange(5)
lin = np.linspace(0.0, 1.0, 5)
print(z.sum(), o.sum(), r.sum(), f"{lin.sum():.2f}")
print(r.tolist(), lin.tolist())

neg = -a
print(neg.tolist())
print(np.abs(neg).tolist())
print(np.exp(z).tolist())
print([round(float(v), 4) for v in np.log(a)])

total = 0.0
for v in a:
    total += v * v
print(total)

for i, v in enumerate(b):
    if v > 2.0:
        print(i, v)

a[1] = 10.0
a[-1] += 1.5
print(a.tolist())
a += b
a *= 2.0
print(a.tolist())

ints = np.array([3, 1, 2])
print(ints.sum(), ints.max(), (ints * 2).tolist(), (ints + ints).tolist())
print((ints / 2).tolist())
