from dataclasses import dataclass


class Version:
    def __init__(self, major: int, minor: int):
        self.major = major
        self.minor = minor

    def __lt__(self, other: "Version") -> bool:
        if self.major != other.major:
            return self.major < other.major
        return self.minor < other.minor

    def __str__(self) -> str:
        return f"{self.major}.{self.minor}"


@dataclass(order=True)
class Reading:
    level: float
    sensor: str


versions = [Version(2, 1), Version(1, 9), Version(2, 0), Version(1, 10)]
versions.sort()
print(" ".join(str(v) for v in versions))
print(min(versions), max(versions), versions[0] < versions[1], versions[1] < versions[0])
newest = sorted(versions, reverse=True)
print(newest[0], newest[-1])
readings = [Reading(2.5, "b"), Reading(0.5, "z"), Reading(2.5, "a")]
ordered = sorted(readings)
print([r.sensor for r in ordered] == ["z", "a", "b"], max(readings).sensor, min(readings).level)
print(readings[0] > readings[2], readings[1] <= readings[0])
