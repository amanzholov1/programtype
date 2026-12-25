# @title: Classes and dunder methods
# @level: 2
# @tags: class, operator overloading, iterator, protocol

from __future__ import annotations

import math
from typing import Iterator


class Vec:
    __slots__ = ("x", "y")

    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y

    def __add__(self, other: Vec) -> Vec:
        return Vec(self.x + other.x, self.y + other.y)

    def __sub__(self, other: Vec) -> Vec:
        return Vec(self.x - other.x, self.y - other.y)

    def __mul__(self, k: float) -> Vec:
        return Vec(self.x * k, self.y * k)

    __rmul__ = __mul__

    def __abs__(self) -> float:
        return math.hypot(self.x, self.y)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Vec):
            return NotImplemented
        return (self.x, self.y) == (other.x, other.y)

    def __hash__(self) -> int:
        return hash((self.x, self.y))

    def __iter__(self) -> Iterator[float]:
        yield self.x
        yield self.y

    def __repr__(self) -> str:
        return f"Vec({self.x:g}, {self.y:g})"


def main() -> None:
    a, b = Vec(3, 4), Vec(1, 2)
    print(a + b, a - b, 2 * a)
    print("length:", abs(a))
    x, y = a
    print("unpacked:", x, y)
    print("unique:", {a, Vec(3, 4), b})


if __name__ == "__main__":
    main()
