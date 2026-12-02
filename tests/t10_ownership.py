class Student:
    def __init__(self, name: str, grades: list[float]):
        self.name = name
        self.grades = grades

    def average(self) -> float:
        if not self.grades:
            return 0.0
        return sum(self.grades) / len(self.grades)

    def add_grade(self, g: float) -> None:
        self.grades.append(g)

    def label(self) -> str:
        return self.name + " (" + str(len(self.grades)) + ")"


class Classroom:
    def __init__(self, title: str):
        self.title = title
        self.students: list[Student] = []
        self.index: dict[str, int] = {}

    def enroll(self, student: Student) -> None:
        self.index[student.name] = len(self.students)
        self.students.append(student)

    def find(self, name: str) -> Student | None:
        if name in self.index:
            return self.students[self.index[name]]
        return None

    def best(self) -> str:
        best_name = ""
        best_avg = -1.0
        for s in self.students:
            if s.average() > best_avg:
                best_avg = s.average()
                best_name = s.name
        return best_name

    def names(self) -> list[str]:
        return [s.name for s in self.students]


def normalise(values: list[float]) -> list[float]:
    top = max(values)
    return [v / top for v in values]


def append_all(target: list[str], extra: list[str]) -> None:
    for e in extra:
        target.append(e)


def bump(stats: dict[str, int], key: str) -> None:
    stats[key] = stats.get(key, 0) + 1


def join_words(words: list[str], sep: str = " ") -> str:
    return sep.join(words)


def greet(name: str, excited: bool = False) -> str:
    text = "Hello, " + name
    if excited:
        text += "!"
    return text


if __name__ == "__main__":
    room = Classroom("ML 101")
    ada = Student("Ada", [1.0, 1.3])
    room.enroll(ada)
    room.enroll(Student("Bob", [2.7]))
    ada.add_grade(4.0)
    print(room.title, len(room.students), room.best(), ", ".join(room.names()))
    found = room.find("Bob")
    if found is not None:
        print(found.label(), f"{found.average():.2f}")
    print(room.find("Zed") is None, ada.label(), f"{ada.average():.2f}")
    print(normalise([2.0, 4.0, 8.0]))
    words = ["a", "b"]
    append_all(words, ["c", "d"])
    copy = words
    print(join_words(words), join_words(copy, "-"), len(words))
    stats: dict[str, int] = {}
    for w in ["x", "y", "x"]:
        bump(stats, w)
    print(stats["x"], stats["y"])
    title = room.title
    print(greet(title), greet("you", True), greet(name="kw", excited=True))
    lookup = {"one": [1], "many": [1, 2, 3]}
    lookup["many"].append(4)
    for key in sorted(lookup):
        print(key, lookup[key], len(lookup[key]))
    names = [s.name.upper() for s in room.students if s.average() < 3.0]
    print(names == ["BOB"], len(names))
