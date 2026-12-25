# @title: Graphs: BFS and Dijkstra
# @level: 3
# @tags: algorithms, heapq, bfs, shortest path

import heapq
from collections import defaultdict, deque

Graph = dict[str, list[tuple[str, int]]]


def build(edges: list[tuple[str, str, int]]) -> Graph:
    g: Graph = defaultdict(list)
    for a, b, w in edges:
        g[a].append((b, w))
        g[b].append((a, w))
    return g


def bfs(g: Graph, start: str) -> list[str]:
    seen, order = {start}, []
    queue = deque([start])
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt, _ in g[node]:
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return order


def dijkstra(g: Graph, src: str, dst: str) -> tuple[int, list[str]]:
    dist = {src: 0}
    prev: dict[str, str] = {}
    heap = [(0, src)]
    while heap:
        d, node = heapq.heappop(heap)
        if node == dst:
            break
        if d > dist.get(node, float("inf")):
            continue
        for nxt, w in g[node]:
            nd = d + w
            if nd < dist.get(nxt, float("inf")):
                dist[nxt], prev[nxt] = nd, node
                heapq.heappush(heap, (nd, nxt))

    path, node = [dst], dst
    while node != src:
        node = prev[node]
        path.append(node)
    return dist[dst], path[::-1]


if __name__ == "__main__":
    g = build([
        ("A", "B", 4), ("A", "C", 2), ("B", "C", 1),
        ("B", "D", 5), ("C", "D", 8), ("D", "E", 3),
    ])
    print("bfs:", bfs(g, "A"))
    cost, path = dijkstra(g, "A", "E")
    print(f"A -> E: {' -> '.join(path)} (cost {cost})")
