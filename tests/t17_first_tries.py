print("Hello, world!")
name = "Rust"
print("Hello,", name)
x = 10
y = 3
print(x + y, x - y, x * y, x / y, x // y, x % y, x ** y)
if x > y:
    print("x is bigger")
numbers = [1, 2, 3, 4, 5]
squares = [n ** 2 for n in numbers]
print(squares, sum(squares))
for i in range(3):
    print("i =", i)
total = 0
for n in numbers:
    if n % 2 == 0:
        total += n
print(f"Sum of even numbers: {total}")
temperature = 21.5
status = "warm" if temperature > 20 else "cold"
print(f"It is {status} ({temperature} degrees)")
