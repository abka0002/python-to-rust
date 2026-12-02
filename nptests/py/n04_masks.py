import numpy as np

temps = np.array([18.5, 21.0, 19.5, 30.2, 28.9, 17.0, 25.5])
days = np.arange(7)

hot = temps > 25.0
print(hot.tolist(), hot.sum(), np.sum(temps > 20.0), hot.any(), hot.all())
print(temps[hot].tolist(), days[hot].tolist())
print(temps[temps < 19.0].tolist(), temps[(temps > 18.0) & (temps < 26.0)].tolist())
print(temps[~hot].mean(), np.mean(temps[hot]))
print(np.where(temps > 25.0, 1.0, 0.0).tolist())
print(np.where(hot, temps, 25.0).tolist())
print(np.where(hot)[0].tolist())
print(np.count_nonzero(hot), (temps == 21.0).sum(), (temps != 21.0).sum())

clipped = np.clip(temps, 18.0, 28.0)
print(clipped.tolist(), temps.clip(19.0, 20.0).tolist())
print(np.maximum(temps, 20.0).tolist(), np.minimum(temps, clipped).tolist())

adjusted = temps.copy()
adjusted[adjusted > 25.0] = 25.0
adjusted[hot] -= 1.0
adjusted[0:2] = 0.0
adjusted[2:4] += 0.5
print(adjusted.tolist(), temps[3])

order = np.argsort(temps)
print(order.tolist(), temps[order].tolist(), np.sort(temps).tolist())
print(temps[[0, 2, 4]].tolist(), temps[1:4].tolist(), temps[:2].tolist(), temps[-2:].tolist(), temps[::2].tolist())
print(temps[::-1].tolist(), np.flip(days).tolist())
print(np.cumsum(days).tolist(), np.diff(temps).round(1).tolist(), np.unique(np.array([3, 1, 3, 2, 1])).tolist())
print(np.round(temps / 3.0, 2).tolist(), np.floor(temps).tolist(), np.ceil(temps / 10.0).tolist())
print(np.isnan(temps).any(), np.allclose(temps, temps + 1e-9), np.array_equal(days, days))
print(21.0 in temps, 99.0 in temps)

M = np.array([[1, 2, 3], [4, 5, 6], [7, 8, 9]])
big = M > 4
print(big.sum(), M[big].tolist(), M[M % 2 == 0].tolist())
keep = np.array([True, False, True])
print(M[keep].tolist(), M[keep, 1].tolist(), M[[2, 0]].tolist())
M2 = M.copy()
M2[M2 > 6] = 0
M2[1, :] = 1
M2[:, 0] *= 10
print(M2.tolist(), M.sum(), M2.sum())
labels = np.array([0, 1, 0, 2, 1, 0, 2])
for k in range(3):
    members = temps[labels == k]
    print(k, len(members), round(float(members.mean()), 3))
print(M.astype(float).mean(), M.T.tolist(), M.diagonal().tolist(), np.diag(M).tolist())
