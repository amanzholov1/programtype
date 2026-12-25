# @title: Generators and itertools
# @level: 2
# @tags: generator, yield, itertools, lazy pipeline

from collections import deque
from itertools import count, islice, pairwise, takewhile
from typing import Iterable, Iterator, TypeVar

T = TypeVar("T")


def chunked(items: Iterable[T], size: int) -> Iterator[list[T]]:
    it = iter(items)
    while batch := list(islice(it, size)):
        yield batch


def window(items: Iterable[T], size: int) -> Iterator[tuple[T, ...]]:
    buf: deque[T] = deque(maxlen=size)
    for item in items:
        buf.append(item)
        if len(buf) == size:
            yield tuple(buf)


def primes() -> Iterator[int]:
    found: list[int] = []
    for n in count(2):
        if all(n % p for p in takewhile(lambda p: p * p <= n, found)):
            found.append(n)
            yield n


def read_lines(lines: Iterable[str]) -> Iterator[str]:
    for line in lines:
        line = line.strip()
        if line and not line.startswith("#"):
            yield line


def main() -> None:
    print(list(chunked(range(10), 4)))
    print([sum(w) / len(w) for w in window([1, 5, 3, 8, 2, 9], 3)])
    print(list(islice(primes(), 10)))
    gaps = [b - a for a, b in pairwise(islice(primes(), 12))]
    print("gaps:", gaps)

    raw = ["# config", "host=db", "", "port=5432"]
    print(dict(line.split("=") for line in read_lines(raw)))


if __name__ == "__main__":
    main()
