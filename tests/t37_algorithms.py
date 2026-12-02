import math
import sys


def binary_search(items, target):
    lo, hi = 0, len(items) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if items[mid] == target:
            return mid
        elif items[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1


def sieve(limit):
    is_prime = [True] * (limit + 1)
    is_prime[0] = is_prime[1] = False
    for i in range(2, int(math.sqrt(limit)) + 1):
        if is_prime[i]:
            for j in range(i * i, limit + 1, i):
                is_prime[j] = False
    return [i for i, p in enumerate(is_prime) if p]


def gcd(a, b):
    while b:
        a, b = b, a % b
    return a


def matrix_multiply(A, B):
    rows, cols, inner = len(A), len(B[0]), len(B)
    result = [[0] * cols for _ in range(rows)]
    for i in range(rows):
        for j in range(cols):
            for k in range(inner):
                result[i][j] += A[i][k] * B[k][j]
    return result


def flatten(nested):
    flat = []
    for row in nested:
        flat.extend(row)
    return flat


def is_palindrome(text):
    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())
    return cleaned == cleaned[::-1]


def caesar(text, shift):
    out = []
    for ch in text:
        if ch.isalpha():
            base = ord("a") if ch.islower() else ord("A")
            out.append(chr((ord(ch) - base + shift) % 26 + base))
        else:
            out.append(ch)
    return "".join(out)


def main():
    primes = sieve(50)
    print(primes, binary_search(primes, 31), binary_search(primes, 32))
    print(gcd(84, 36), matrix_multiply([[1, 2], [3, 4]], [[5, 6], [7, 8]]))
    print(flatten([[1, 2], [3], []]), is_palindrome("A man, a plan, a canal: Panama"))
    print(caesar("Hello, World!", 3), caesar(caesar("Hello, World!", 3), -3))
    total = 0
    for n in range(1, 101):
        if n % 3 == 0 or n % 5 == 0:
            total += n
    print(total, sum(int(d) for d in str(2 ** 15)), max(len(str(p)) for p in primes))
    if len(sys.argv) > 5:
        sys.exit(1)


if __name__ == "__main__":
    main()
