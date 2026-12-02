"""k-means clustering of 2-D points, with plain lists and tuples."""
import math


def distance(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)


def nearest(point: tuple[float, float], centers: list[tuple[float, float]]) -> int:
    best, best_d = 0, distance(point, centers[0])
    for i in range(1, len(centers)):
        d = distance(point, centers[i])
        if d < best_d:
            best, best_d = i, d
    return best


def centroid(points: list[tuple[float, float]]) -> tuple[float, float]:
    n = len(points)
    return sum(p[0] for p in points) / n, sum(p[1] for p in points) / n


def kmeans(points: list[tuple[float, float]], k: int, iterations: int = 20):
    centers = points[:k]
    labels = [0] * len(points)
    for _ in range(iterations):
        labels = [nearest(p, centers) for p in points]
        new_centers = []
        for j in range(k):
            members = [p for p, label in zip(points, labels) if label == j]
            new_centers.append(centroid(members) if members else centers[j])
        if new_centers == centers:
            break
        centers = new_centers
    return centers, labels


if __name__ == "__main__":
    data = [(1.0, 1.1), (0.9, 1.3), (1.2, 0.8), (5.0, 5.2), (5.3, 4.9), (4.8, 5.1), (5.1, 5.0)]
    centers, labels = kmeans(data, 2)
    for j, (cx, cy) in enumerate(centers):
        size = labels.count(j)
        print(f"cluster {j}: center ({cx:.2f}, {cy:.2f}), {size} points")
