# @title: Thread pool with futures
# @level: 2
# @tags: concurrent.futures, threads, as_completed

import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass


@dataclass
class Report:
    name: str
    rows: int
    seconds: float


def export(name: str, rows: int) -> Report:
    start = time.perf_counter()
    if rows < 0:
        raise ValueError(f"{name}: negative rows")
    time.sleep(rows / 10_000)
    return Report(name, rows, time.perf_counter() - start)


def main() -> None:
    tasks = {"users": 1200, "orders": 800, "broken": -1, "items": 300}

    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {
            pool.submit(export, name, rows): name
            for name, rows in tasks.items()
        }
        for fut in as_completed(futures):
            name = futures[fut]
            try:
                r = fut.result()
            except ValueError as exc:
                print(f"{name:<7} failed: {exc}")
            else:
                print(f"{r.name:<7} {r.rows:>5} rows in {r.seconds:.2f}s")

        squares = list(pool.map(lambda x: x * x, range(6)))
        print("map:", squares)


if __name__ == "__main__":
    main()
