"""Counters and indices: which integers can be usize, and which must stay signed."""


def last_index_of(items: list[int], target: int) -> int:
    i = len(items) - 1
    while i >= 0:
        if items[i] == target:
            return i
        i -= 1
    return -1


def window_sums(values: list[float], width: int) -> list[float]:
    out = []
    n = len(values)
    for start in range(n - width + 1):
        total = 0.0
        for k in range(width):
            total += values[start + k]
        out.append(total)
    return out


def pairs_below(xs: list[int], limit: int) -> int:
    count = 0
    n = len(xs)
    for i in range(n):
        for j in range(i + 1, n):
            if xs[i] + xs[j] < limit:
                count += 1
    return count


def matrix(rows: int, cols: int) -> list[list[int]]:
    grid = []
    for r in range(rows):
        row = [0] * cols
        for c in range(cols):
            row[c] = r * cols + c
        grid.append(row)
    return grid


def transpose(grid: list[list[int]]) -> list[list[int]]:
    rows = len(grid)
    cols = len(grid[0])
    result = [[0] * rows for _ in range(cols)]
    for i in range(rows):
        for j in range(cols):
            result[j][i] = grid[i][j]
    return result


def every_other(text: str) -> str:
    out = ""
    for i in range(0, len(text), 2):
        out += text[i]
    return out


def find_peaks(signal: list[float]) -> list[int]:
    peaks = []
    for i in range(1, len(signal) - 1):
        if signal[i] > signal[i - 1] and signal[i] > signal[i + 1]:
            peaks.append(i)
    return peaks


def mean_of_first(values: list[float], n: int) -> float:
    total = 0.0
    for i in range(n):
        total += values[i]
    return total / n


def numbered(lines: list[str]) -> list[str]:
    out = []
    for i, line in enumerate(lines):
        out.append(f"{i + 1}: {line}")
    return out


def half(n: int) -> int:
    middle = n // 2
    return middle


def countdown_from(n: int) -> list[int]:
    out = []
    step = n
    while step > 0:
        out.append(step)
        step -= 2
    return out


print(last_index_of([4, 7, 4, 9], 4), last_index_of([1, 2], 5), last_index_of([], 1))
print(window_sums([1.0, 2.0, 3.0, 4.0], 2), window_sums([1.0], 3))
print(pairs_below([1, 5, 2, 8], 7), matrix(2, 3), transpose(matrix(2, 3)))
print(every_other("abcdefg"), find_peaks([0.0, 2.0, 1.0, 3.0, 0.5]), mean_of_first([2.0, 4.0, 9.0], 2))
print(len(numbered(["a", "b"])), numbered(["x", "y"])[1], half(9), countdown_from(5))
data = [3, 1, 2]
size = len(data)
mid = size // 2
print(size, mid, data[mid], size * 2 + 1, size % 2 == 1, size > 2, size / 2)
if size:
    print("not empty", size - 5)
