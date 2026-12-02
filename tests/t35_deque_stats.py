"""collections.deque, the statistics module, a memo dict handed through recursion, run-time range steps."""
from collections import defaultdict, deque
import statistics


def moving_average(values, window):
    buf = deque(maxlen=window)
    out = []
    for v in values:
        buf.append(v)
        out.append(sum(buf) / len(buf))
    return out


def fib(n, memo={}):
    if n < 2:
        return n
    if n not in memo:
        memo[n] = fib(n - 1) + fib(n - 2)
    return memo[n]


def bfs(graph, start):
    seen = {start}
    order = []
    queue = deque([start])
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph.get(node, []):
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return order


def dfs_sum(tree: dict[int, list[int]], root: int) -> int:
    total = 0
    stack = [root]
    while stack:
        node = stack.pop()
        total += node
        for child in tree.get(node, []):
            stack.append(child)
    return total


def every(start: int, stop: int, step: int) -> list[int]:
    return [i for i in range(start, stop, step)]


def last_three(items: list[str]) -> str:
    recent = deque(maxlen=3)
    for it in items:
        recent.appendleft(it)
    return "".join(recent)


print([round(v, 2) for v in moving_average([1.0, 2.0, 6.0, 4.0, 5.0], 3)])
print(fib(30), " ".join(bfs({"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": []}, "a")))
print(dfs_sum({1: [2, 3], 2: [4], 3: [], 4: []}, 1))
print(every(0, 10, 3), every(10, 0, -4), every(5, 5, 2), every(3, 0, 1))
print(last_three(["a", "b", "c", "d", "e"]))
q = deque()
q.append(5)
q.append(7)
q.appendleft(1)
print(len(q), q[0], q[-1], 7 in q, sum(q), max(q), sorted(q, reverse=True))
last = q.pop()
first = q.popleft()
print(first, last, len(q), list(q))
q.extend([8, 9])
q.clear()
print(len(q), not q)
data = [2.5, 3.5, 1.0, 4.0]
print(statistics.mean(data), statistics.median(data), round(statistics.stdev(data), 4), round(statistics.pstdev(data), 4))
print(round(statistics.variance(data), 4), statistics.fmean([1, 2, 4]) > 2.3, statistics.median([5.0, 1.0, 3.0]))
