"""Reading a file line by line with readline(), and chained conditional expressions."""


def first_line(path: str) -> str:
    with open(path) as f:
        return f.readline().strip()


def header_and_rows(path: str):
    with open(path) as f:
        header = f.readline().strip().split(",")
        rows = []
        for line in f:
            if line.strip():
                rows.append([float(v) for v in line.strip().split(",")])
    return header, rows


def count_until_blank(path: str) -> int:
    f = open(path)
    n = 0
    while True:
        line = f.readline()
        if not line or line == "\n":
            break
        n += 1
    f.close()
    return n


def tail_text(path: str) -> str:
    with open(path) as f:
        f.readline()
        return f.read()


def rest_lines(path: str) -> int:
    with open(path) as f:
        f.readline()
        f.readline()
        return len(f.readlines())


def grade(score: float) -> str:
    return "excellent" if score >= 90 else "good" if score >= 75 else "sufficient" if score >= 50 else "failed"


def label(n: int, singular: str, plural: str) -> str:
    text = f"{n} {singular}" if n == 1 else f"{n} {plural}" if n > 1 else f"no {plural} at all in this collection"
    return text


with open("/tmp/py2rs_t31.csv", "w") as out:
    out.write("a,b,c\n1,2,3\n4.5,5,6\n\n7,8,9\n")
print(first_line("/tmp/py2rs_t31.csv"))
names, rows = header_and_rows("/tmp/py2rs_t31.csv")
print(" | ".join(names), rows, len(rows))
print(count_until_blank("/tmp/py2rs_t31.csv"), rest_lines("/tmp/py2rs_t31.csv"))
print(tail_text("/tmp/py2rs_t31.csv"), end="")
print(grade(91.5), grade(80), grade(55.0), grade(3))
print(label(1, "apple", "apples"), label(4, "pear", "pears"), label(0, "fig", "figs"))
sign = lambda v: "negative" if v < 0 else "zero" if v == 0 else "positive"
print(sign(-2), sign(0), sign(7))
