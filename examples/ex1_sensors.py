"""Average temperature per sensor from a comma-separated log."""


def parse(line: str) -> tuple[str, float]:
    sensor, value = line.strip().split(",")
    return sensor, float(value)


def summarize(lines: list[str]) -> dict[str, float]:
    totals: dict[str, float] = {}
    counts: dict[str, int] = {}
    for line in lines:
        try:
            sensor, celsius = parse(line)
        except ValueError:
            continue  # skip malformed lines
        totals[sensor] = totals.get(sensor, 0.0) + celsius
        counts[sensor] = counts.get(sensor, 0) + 1
    return {s: totals[s] / counts[s] for s in totals}


if __name__ == "__main__":
    data = ["a,21.5", "b,19.0", "a,22.5", "oops", "b,20.0", "c,warm"]
    for sensor, mean in sorted(summarize(data).items()):
        print(f"{sensor}: {mean:.2f} °C")
