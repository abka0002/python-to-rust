def grade(score: float) -> str:
    if score >= 90:
        return "A"
    if score >= 75:
        return "B"
    return "C" if score >= 50 else "F"


def verdict(score: float) -> str:
    return "pass" if grade(score) != "F" else "fail"


def kind(n: int):
    if n % 2 == 0:
        return "even"
    else:
        return "odd"


def shout(score: float) -> str:
    g = grade(score)
    return g.lower() + "!"


def pick(flag: bool) -> str:
    label = "yes" if flag else "no"
    return label


def describe(n: int) -> str:
    if n < 0:
        size = "negative"
    elif n == 0:
        size = "zero"
    else:
        size = "positive"
    unit = "item"
    text = f"{n} {unit}s are {size}"
    return text


def collect(scores: list[float]) -> list[str]:
    out = []
    for s in scores:
        g = grade(s)
        out.append(g)
    return out


def tally(scores: list[float]) -> dict[str, int]:
    counts = {}
    for s in scores:
        g = grade(s)
        counts[g] = counts.get(g, 0) + 1
    return counts


class Report:
    def __init__(self, score: float):
        self.score = score
        self.grade = grade(score)
        self.note = verdict(score)

    def line(self) -> str:
        return f"{self.score}: {self.grade} ({self.note})"


scores = [95.0, 80.5, 62.0, 12.0]
print(" ".join(grade(s) for s in scores), verdict(30.0), verdict(99.0))
print(kind(3), kind(10), shout(91.0), pick(True), pick(False))
print(describe(-2), "|", describe(0), "|", describe(5))
print(" ".join(collect(scores)), len(tally(scores)))
best = grade(max(scores))
name = "exam"
title = name + " result: " + best
print(title, len(best), best == "A", best.lower(), name.upper())
labels = [grade(s) for s in scores]
labels.append(best)
print(len(labels), labels[0] == best, Report(77.0).line())
longest = max(["pass", "fail"], key=len)
mode = "strict"
if mode == "strict":
    print("strict mode", longest)
