def shout(text: str) -> str:
    return text.upper() + "!"


def initials(name: str) -> str:
    parts = name.split()
    result = ""
    for p in parts:
        result += p[0]
    return result


def count_vowels(text: str) -> int:
    n = 0
    for ch in text.lower():
        if ch in "aeiou":
            n += 1
    return n


def is_palindrome(s: str) -> bool:
    cleaned = "".join(ch.lower() for ch in s if ch.isalpha())
    return cleaned == cleaned[::-1]


if __name__ == "__main__":
    greeting = "hello"
    name = "Ada Lovelace"
    print(shout(greeting))
    print(initials(name))
    print(count_vowels("Programming in Rust"))
    print(is_palindrome("A man, a plan, a canal: Panama"))
    print(is_palindrome("Rust"))
    line = "  a,b,c  "
    fields = line.strip().split(",")
    print(len(fields), fields[1])
    print("-".join(fields))
    print(name.replace("Ada", "Countess"), name.startswith("Ada"), len(name))
    msg = greeting + ", " + name + "!"
    print(msg)
    print(f"{greeting:>10}|{name:<15}|{42:05d}|{3.14159:8.2f}|")
    if greeting == "hello" and name != "Bob":
        print("match")
    word = "banana"
    print(word.count("a"), word.find("n"), word[1], word[1:4], word[-1])
    print("ab" * 3)
