"""K-means clustering with NumPy: the version you would write in a notebook."""
import numpy as np


def assign_clusters(X, centroids):
    n = X.shape[0]
    k = centroids.shape[0]
    labels = np.zeros(n, dtype=int)
    for i in range(n):
        best = 0
        best_dist = np.inf
        for j in range(k):
            diff = X[i] - centroids[j]
            dist = np.sqrt(np.sum(diff ** 2))
            if dist < best_dist:
                best_dist = dist
                best = j
        labels[i] = best
    return labels


def assign_fast(X, centroids):
    """Same result, computed for all points at once."""
    k = centroids.shape[0]
    dists = np.zeros((X.shape[0], k))
    for j in range(k):
        dists[:, j] = np.linalg.norm(X - centroids[j], axis=1)
    return np.argmin(dists, axis=1)


def update_centroids(X, labels, k):
    centroids = np.zeros((k, X.shape[1]))
    for j in range(k):
        members = X[labels == j]
        if len(members) > 0:
            centroids[j] = members.mean(axis=0)
    return centroids


def inertia(X, labels, centroids):
    total = 0.0
    for i in range(len(X)):
        total += np.sum((X[i] - centroids[labels[i]]) ** 2)
    return total


def kmeans(X, k, max_iter=20):
    centroids = X[:k].copy()
    labels = assign_clusters(X, centroids)
    for it in range(max_iter):
        centroids = update_centroids(X, labels, k)
        new_labels = assign_clusters(X, centroids)
        if np.array_equal(new_labels, labels):
            print("converged after", it + 1, "iterations")
            break
        labels = new_labels
    return labels, centroids


X = np.array([
    [1.0, 1.1], [1.2, 0.9], [0.8, 1.0],
    [5.0, 5.2], [5.1, 4.9], [4.9, 5.0],
    [9.0, 1.0], [9.2, 1.1], [8.8, 0.9],
])

labels, centroids = kmeans(X, 3)
print("labels:", labels.tolist())
for j in range(3):
    print(f"centroid {j}: ({centroids[j, 0]:.3f}, {centroids[j, 1]:.3f}), size {int(np.sum(labels == j))}")
print(f"inertia: {inertia(X, labels, centroids):.4f}")
print("fast assignment agrees:", np.array_equal(assign_fast(X, centroids), labels))
counts = np.bincount(labels)
sizes = np.array([int(np.sum(labels == j)) for j in range(3)])
print(sizes.tolist(), np.array_equal(sizes, counts))
print(counts.tolist(), counts.sum())
