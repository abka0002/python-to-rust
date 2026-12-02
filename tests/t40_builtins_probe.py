"""Many variants of built-ins and text, list and dict methods, each compared with Python."""
s = "hello world, hello moon"
print(s.find("hello", 5), s.count("l", 3), s.index("o", 5), s.replace("hello", "bye", 1))
print(s.startswith("world", 6), s.endswith("moon"), s.split(",")[0], s.strip("hn"), s.lstrip("h"), s.rstrip("n"))
print(s.rfind("hello"), s.find("zzz"), s.title())
xs = [5, 3, 8, 3]
print(xs.index(3, 2), xs.pop(0), xs.pop(), sorted(xs)[0])
xs.insert(1, 9)
print(xs, xs.count(3), xs[::-1], xs[1:], xs[-1])
d = {"a": 1}
print(d.pop("zz", 7), d.get("zz"), len(d), d.pop("a"), len(d))
print(list(range(10))[2:8:2], list(range(10, 0, -3)), "abcdef"[1:5:2], "abcdef"[::-1])
print(round(2.5), round(3.5), round(-2.5), round(7.123456, 3), int(3.99), int(-3.99), 7 // 2, -7 // 2, 7 % -3, divmod(-7, 2))
print(min(3, 1, 2), max(2.5, 1), abs(-3), abs(-2.5), pow(2, 10), pow(2.0, 0.5) > 1.41, 2 ** -1, 10 % 3, -10 % 3, 2 ** 62)
print(str(1.0), str(0.1 + 0.2), 1 / 3, 2 ** 0.5, 10 ** -2, 2 ** 10, 5 / 2, 1e3, 100.0, 123456789.123)
print(bool(xs), bool("a"), not 0, 1 == 1.0, "a" < "b", [1, 2] < [1, 3], (1, "a") < (1, "b"), 3 > 2 > 1, 1 < 2 < 2)
print("%5.2f|%-4d|%s|%03d|%e" % (3.14159, 42, "x", 7, 12345.678), "{:>6.1f}|{:<4}|{:^5}|".format(2.5, "ab", "c"))
print(f"{3.14159:8.3f}|{42:05d}|{'x':>3}|{1234567:,}|{0.5:.0%}|{255:x}|{5:b}|{2.5:e}|{1234.5:,.2f}|{7:+d}|{'ab':*^6}|")
print(", ".join(map(str, [1, 2])), list(map(int, ["1", "2"])), any([0, 0]), all([1, 2]), sum(range(5)))
print(max("abc"), min("abc"), len("héllo"), "héllo".upper(), ord("a"), chr(98), "abc" * 2, "a" in "abc", "ab" not in "abc")
print(list(zip([1, 2, 3], [4, 5])), list(enumerate([7, 8], 1)), list(reversed([1, 2, 3])), sorted([3, 1, 2], reverse=True))
print(1 if xs else 2, [x * x for x in range(4) if x % 2], {k: len(k) for k in ["a", "bb"]}["bb"])
print(float("1e3"), float(" 2.5 "), int(" 42 "), str(42) + "!", int(True) + 1, 7 / 2, 7.0 // 2, -7.5 // 2, 7.5 % 2)
print([1, 2] + [3], [0] * 3, [1, 2, 3][1:][0], 10 // 3 * 3 + 10 % 3, 0.1 * 3, 1 - 0.9, 3 * 1.1)
