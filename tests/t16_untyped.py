# Beginner-style script without type hints
PASS_MARK = 50


def average(numbers):
    return sum(numbers) / len(numbers)


def letter_grade(score):
    if score >= 90:
        return "A"
    if score >= 75:
        return "B"
    if score >= PASS_MARK:
        return "C"
    return "F"


def summarize(name, scores):
    avg = average(scores)
    best = max(scores)
    return f"{name:<5} avg {avg:5.1f} best {best} grade {letter_grade(avg)}"


def count_passing(table):
    passed = 0
    for name in table:
        if average(table[name]) >= PASS_MARK:
            passed += 1
    return passed


def celsius_to_fahrenheit(c):
    return c * 9 / 5 + 32


def is_leap(year):
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)


def repeat(word, times=2, sep="-"):
    return sep.join([word] * times)


def vowels_in(text):
    found = []
    for ch in text.lower():
        if ch in "aeiou" and ch not in found:
            found.append(ch)
    return found


students = {"Ann": [90, 85, 99], "Ben": [70, 35, 20], "Cy": [50, 60]}
for name, scores in sorted(students.items()):
    print(summarize(name, scores))
print(count_passing(students), "of", len(students), "passed")

temps = [0.0, 21.5, 100.0]
for t in temps:
    print(t, "->", celsius_to_fahrenheit(t))
print([y for y in range(1896, 1910) if is_leap(y)])
print(repeat("ab"), repeat("x", 3), repeat("q", sep="+"))
print("".join(vowels_in("Programming Language")))

shopping = []
shopping.append(("milk", 2, 0.99))
shopping.append(("bread", 1, 2.49))
total = 0
for item, qty, price in shopping:
    cost = qty * price
    total = total + cost
    print(f"{item}: {cost:.2f}")
print(f"total {total:.2f}", len(shopping))

n = 12
digits = []
while n > 0:
    digits.append(n % 10)
    n = n // 10
digits.reverse()
print(digits, n == 0)

text = "the rain in spain"
longest = ""
for word in text.split():
    if len(word) > len(longest):
        longest = word
print(longest, text.upper())
