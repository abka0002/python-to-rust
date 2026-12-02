"""An exam report: a file is written and read back, with a generator, a closure and a sort key."""


def write_scores(path: str, rows: list[tuple[str, float]]):
    with open(path, "w") as f:
        f.write("name,score\n")
        for name, score in rows:
            f.write(f"{name},{score}\n")


def read_scores(path: str):
    """Yield one (name, score) pair per line, skipping the header."""
    with open(path) as f:
        f.readline()
        for line in f:
            parts = line.strip().split(",")
            if len(parts) == 2:
                yield parts[0], float(parts[1])


def grade(score: float) -> str:
    return "excellent" if score >= 90 else "good" if score >= 75 else "passed" if score >= 50 else "failed"


def report(path: str) -> list[str]:
    scores = list(read_scores(path))
    mean = sum(s for _, s in scores) / len(scores)

    def line_for(name: str, score: float) -> str:
        diff = score - mean
        return f"{name:<8}{score:6.1f}  {diff:+6.1f}  {grade(score)}"

    ranked = sorted(scores, key=lambda pair: pair[1], reverse=True)
    lines = [line_for(name, score) for name, score in ranked]
    lines.append(f"mean    {mean:6.1f}")
    return lines


def main():
    path = "/tmp/scores.csv"
    write_scores(path, [("Ada", 93.5), ("Linus", 71.0), ("Grace", 88.0), ("Edsger", 42.5)])
    for line in report(path):
        print(line)


if __name__ == "__main__":
    main()
