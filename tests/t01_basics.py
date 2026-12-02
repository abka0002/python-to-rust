def add(a: int, b: int) -> int:
    return a + b


def mean(xs: list[float]) -> float:
    total = 0.0
    for x in xs:
        total += x
    return total / len(xs)


def describe(n: int) -> str:
    if n < 0:
        return "negative"
    elif n == 0:
        return "zero"
    else:
        return "positive"


if __name__ == "__main__":
    print(add(2, 3))
    values = [1.5, 2.5, 4.0]
    print(mean(values))
    print(f"mean = {mean(values):.3f}")
    for i in range(-1, 2):
        print(i, describe(i))
    count = 0
    while count < 3:
        count += 1
    print("count:", count)
    print(7 // 2, 7 % 3, 2 ** 10, 7 / 2)
