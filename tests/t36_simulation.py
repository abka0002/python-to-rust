from dataclasses import dataclass, field
import random


@dataclass
class Particle:
    x: float
    v: float
    mass: float = 1.0
    history: list[float] = field(default_factory=list)

    def step(self, force: float, dt: float) -> None:
        a = force / self.mass
        self.v += a * dt
        self.x += self.v * dt
        self.history.append(self.x)

    @property
    def energy(self) -> float:
        return 0.5 * self.mass * self.v ** 2


@dataclass(order=True)
class Task:
    priority: int
    name: str = ""


class Simulation:
    def __init__(self, n: int, seed: int = 42):
        random.seed(seed)
        self.particles = [Particle(float(i), 0.0, 1.0 + i) for i in range(n)]
        self.time = 0.0

    def run(self, steps: int, dt: float = 0.1):
        for _ in range(steps):
            for p in self.particles:
                p.step(-p.x, dt)
            self.time += dt

    def total_energy(self) -> float:
        return sum(p.energy for p in self.particles)

    def fastest(self) -> Particle:
        return max(self.particles, key=lambda p: abs(p.v))

    def __repr__(self) -> str:
        return f"Simulation(t={self.time:.1f}, n={len(self.particles)})"


sim = Simulation(3)
sim.run(50)
print(sim, round(sim.total_energy(), 4))
f = sim.fastest()
print(round(f.x, 4), round(f.v, 4), len(f.history), f.mass)
tasks = [Task(3, "write"), Task(1, "plan"), Task(2, "test")]
tasks.sort()
print([t.name for t in tasks][0], min(tasks).name, tasks[0] < tasks[1])
values = [random.random() for _ in range(5)]
print(len(values), all(0.0 <= v < 1.0 for v in values))
