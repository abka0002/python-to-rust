"""Reading and writing text files."""


def write_report(path: str, rows: list[tuple[str, int]]) -> int:
    total = 0
    with open(path, "w") as f:
        f.write("name,score\n")
        for name, score in rows:
            f.write(f"{name},{score}\n")
            total += score
        print("total", total, file=f)
    return total


def read_scores(path: str) -> dict[str, int]:
    scores = {}
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("name") or line.startswith("total"):
                continue
            parts = line.split(",")
            scores[parts[0]] = int(parts[1])
    return scores


def count_lines(path: str) -> int:
    with open(path, "r", encoding="utf-8") as fh:
        text = fh.read()
    return len(text.splitlines())


def longest_line(path: str) -> str:
    best = ""
    with open(path) as f:
        lines = f.readlines()
    for line in lines:
        if len(line.rstrip("\n")) > len(best):
            best = line.rstrip("\n")
    return best


def append_note(path: str, note: str):
    with open(path, "a") as out:
        out.write(note)
        out.write("\n")


def copy_upper(src: str, dst: str):
    with open(src) as fin, open(dst, "w") as fout:
        for line in fin:
            fout.write(line.upper())


def load_or_default(path: str) -> str:
    try:
        with open(path) as f:
            return f.read().strip()
    except FileNotFoundError:
        return "missing"


path = "/tmp/py2rs_report.csv"
print(write_report(path, [("ada", 90), ("linus", 75), ("grace", 88)]))
scores = read_scores(path)
for name, score in sorted(scores.items()):
    print(name, score)
print(count_lines(path), longest_line(path))
append_note(path, "checked by hand")
print(count_lines(path))
copy_upper(path, "/tmp/py2rs_report_upper.csv")
with open("/tmp/py2rs_report_upper.csv") as f:
    first = f.read().split("\n")[0]
print(first)
print(load_or_default("/tmp/py2rs_does_not_exist.txt"), load_or_default(path)[:10])
words = [w for line in open(path) for w in line.split(",")]
print(len(words))
