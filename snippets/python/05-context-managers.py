# @title: Context managers
# @level: 2
# @tags: with, contextlib, resource, exception handling

import contextlib
import os
import tempfile
import time
from typing import Iterator


class Timer:
    def __init__(self, label: str) -> None:
        self.label = label
        self.elapsed = 0.0

    def __enter__(self) -> "Timer":
        self.start = time.perf_counter()
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        self.elapsed = time.perf_counter() - self.start
        status = "failed" if exc_type else "ok"
        print(f"[{self.label}] {status} in {self.elapsed * 1000:.1f}ms")
        return False


@contextlib.contextmanager
def atomic_write(path: str) -> Iterator:
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path) or ".")
    try:
        with os.fdopen(fd, "w") as f:
            yield f
        os.replace(tmp, path)
    except BaseException:
        os.remove(tmp)
        raise


@contextlib.contextmanager
def chdir(path: str) -> Iterator[None]:
    prev = os.getcwd()
    os.chdir(path)
    try:
        yield
    finally:
        os.chdir(prev)


def main() -> None:
    with tempfile.TemporaryDirectory() as d, chdir(d):
        with Timer("write"):
            with atomic_write("config.toml") as f:
                f.write("debug = true\n")

        with contextlib.suppress(ValueError), Timer("parse"):
            int("not a number")

        print(open("config.toml").read().strip())


if __name__ == "__main__":
    main()
