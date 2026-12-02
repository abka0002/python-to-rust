def squares(n: int) -> list[int]:
    return [i * i for i in range(n)]


def evens(xs: list[int]) -> list[int]:
    return [x for x in xs if x % 2 == 0]


def running_total(xs: list[float]) -> list[float]:
    out = []
    total = 0.0
    for x in xs:
        total += x
        out.append(total)
    return out


def bubble_sort(items: list[int]) -> list[int]:
    data = items.copy()
    n = len(data)
    for i in range(n):
        for j in range(0, n - i - 1):
            if data[j] > data[j + 1]:
                data[j], data[j + 1] = data[j + 1], data[j]
    return data


def push_twice(xs: list[int], v: int) -> None:
    xs.append(v)
    xs.append(v)


if __name__ == "__main__":
    sq = squares(6)
    print(sq)
    print(evens(sq))
    print(running_total([0.5, 1.5, 2.0]))
    print(bubble_sort([5, 2, 9, 1, 7]))
    nums = [3, 1, 2]
    push_twice(nums, 8)
    nums.sort()
    print(nums, len(nums), sum(nums), min(nums), max(nums))
    print(nums[0], nums[-1], nums[1:3])
    nums.reverse()
    print(nums)
    last = nums.pop()
    nums.insert(0, 42)
    print(last, nums, 42 in nums, 99 not in nums)
    zeros = [0] * 4
    zeros[2] = 7
    print(zeros)
    words = ["pear", "apple", "fig"]
    print(" ".join(sorted(words)), " ".join(sorted(words, key=lambda w: len(w))))
    for i, w in enumerate(words):
        print(i, w)
    pairs = list(zip(nums, sq))
    print(pairs)
    total = sum(x * 2 for x in nums if x > 2)
    print(total, any(x > 40 for x in nums), all(x > 0 for x in nums))
    a, b = 1, 2
    a, b = b, a
    print(a, b)
    grid = [[1, 2], [3, 4]]
    print(grid[1][0], sum(sum(row) for row in grid))
    floats = [2.5, 1.0, 3.75]
    print(max(floats), min(floats), sorted(floats), sum(floats) / len(floats))
