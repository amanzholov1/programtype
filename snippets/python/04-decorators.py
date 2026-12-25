# @title: Decorators: timing, retry, cache
# @level: 2
# @tags: decorator, functools, closure, retry

import functools
import random
import time
from typing import Callable, ParamSpec, TypeVar

P = ParamSpec("P")
R = TypeVar("R")


def timed(fn: Callable[P, R]) -> Callable[P, R]:
    @functools.wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        start = time.perf_counter()
        try:
            return fn(*args, **kwargs)
        finally:
            ms = (time.perf_counter() - start) * 1000
            print(f"{fn.__name__} took {ms:.2f}ms")

    return wrapper


def retry(times: int = 3, delay: float = 0.01, on: type = Exception):
    def decorator(fn: Callable[P, R]) -> Callable[P, R]:
        @functools.wraps(fn)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            for attempt in range(1, times + 1):
                try:
                    return fn(*args, **kwargs)
                except on as exc:
                    if attempt == times:
                        raise
                    print(f"attempt {attempt} failed: {exc}")
                    time.sleep(delay * 2**attempt)
            raise RuntimeError("unreachable")

        return wrapper

    return decorator


@retry(times=5, on=ConnectionError)
def flaky_request() -> str:
    if random.random() < 0.6:
        raise ConnectionError("network down")
    return "200 OK"


@functools.cache
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)


@timed
def fib_report(n: int) -> str:
    return f"fib({n}) = {fib(n)}"


if __name__ == "__main__":
    random.seed(7)
    print(flaky_request())
    print(fib_report(90))
