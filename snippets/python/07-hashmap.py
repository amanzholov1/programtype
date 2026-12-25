# @title: Own dict: open addressing
# @level: 3
# @tags: hash table, linear probing, data structure, dunder

from typing import Generic, Iterator, TypeVar

K = TypeVar("K")
V = TypeVar("V")

_EMPTY = object()
_DELETED = object()


class HashMap(Generic[K, V]):
    def __init__(self, capacity: int = 8) -> None:
        self._keys: list = [_EMPTY] * capacity
        self._vals: list = [None] * capacity
        self._size = 0

    def _probe(self, key: K) -> Iterator[int]:
        n = len(self._keys)
        i = hash(key) % n
        for _ in range(n):
            yield i
            i = (i + 1) % n

    def _find(self, key: K) -> int:
        for i in self._probe(key):
            k = self._keys[i]
            if k is _EMPTY:
                return -1
            if k is not _DELETED and k == key:
                return i
        return -1

    def __setitem__(self, key: K, value: V) -> None:
        if (self._size + 1) / len(self._keys) > 0.66:
            self._resize(len(self._keys) * 2)
        if (i := self._find(key)) >= 0:
            self._vals[i] = value
            return
        for i in self._probe(key):
            if self._keys[i] is _EMPTY or self._keys[i] is _DELETED:
                self._keys[i], self._vals[i] = key, value
                self._size += 1
                return

    def __getitem__(self, key: K) -> V:
        if (i := self._find(key)) < 0:
            raise KeyError(key)
        return self._vals[i]

    def __delitem__(self, key: K) -> None:
        if (i := self._find(key)) < 0:
            raise KeyError(key)
        self._keys[i], self._vals[i] = _DELETED, None
        self._size -= 1

    def __contains__(self, key: object) -> bool:
        return self._find(key) >= 0  # type: ignore[arg-type]

    def __len__(self) -> int:
        return self._size

    def __iter__(self) -> Iterator[K]:
        for k in self._keys:
            if k is not _EMPTY and k is not _DELETED:
                yield k

    def _resize(self, capacity: int) -> None:
        items = [(k, self[k]) for k in self]
        self._keys = [_EMPTY] * capacity
        self._vals = [None] * capacity
        self._size = 0
        for k, v in items:
            self[k] = v


if __name__ == "__main__":
    m: HashMap[str, int] = HashMap()
    for i, lang in enumerate(["go", "python", "sql", "rust", "zig", "c"]):
        m[lang] = i
    m["go"] = 100
    del m["c"]
    print(len(m), "go" in m, "c" in m, m["go"])
    print(sorted(m))
