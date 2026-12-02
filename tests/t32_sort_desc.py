pairs = [("a", 1), ("b", 3), ("c", 1), ("d", 3), ("e", 2)]
by_score = sorted(pairs, key=lambda p: p[1], reverse=True)
print(" ".join(name for name, _ in by_score))
words = ["pear", "fig", "apple", "kiwi", "plum", "date"]
words.sort(key=len, reverse=True)
print(" ".join(words))
nums = [3, 1, 2]
nums.sort(reverse=True)
print(nums, sorted([2.5, 1.0, 3.5], reverse=True), sorted(words, reverse=True)[0])
points = [(1.5, "x"), (0.5, "y"), (1.5, "z")]
points.sort(key=lambda p: p[0], reverse=True)
print(" ".join(tag for _, tag in points))
names = sorted(words, key=str.lower, reverse=True)
print(names[0], names[-1])
