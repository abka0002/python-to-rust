def is_anagram(a, b):
    return sorted(a.lower()) == sorted(b.lower())


def reverse_words(s):
    return " ".join(reversed(s.split()))


def count_words(text):
    words = text.split()
    counts = {}
    for w in words:
        w = w.strip(".,!?").lower()
        if w in counts:
            counts[w] += 1
        else:
            counts[w] = 1
    return counts


def acronym(phrase):
    return "".join(word[0].upper() for word in phrase.split())


def most_common(counts):
    best = ""
    best_n = 0
    for word, n in counts.items():
        if n > best_n or (n == best_n and word < best):
            best, best_n = word, n
    return best


print(is_anagram("Listen", "Silent"), is_anagram("abc", "abd"))
print(reverse_words("the quick brown fox"))
c = count_words("The cat. The dog! the end?")
print(c["the"], len(c), most_common(c))
s = "Hello"
print(s[::-1], s.lower(), s * 2, s[0], s[-1], len(s))
print(",".join(str(i) for i in range(5)), acronym("portable network graphics"))
csv = "name,age\nada,36\nbob,41"
rows = [line.split(",") for line in csv.splitlines()]
header = rows[0]
for row in rows[1:]:
    print(f"{header[0]}={row[0]} {header[1]}={int(row[1]) + 1}")
