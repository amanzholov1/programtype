# @title: Comprehensions and f-strings
# @level: 1
# @tags: list, dict, set, comprehension, collections

from collections import Counter

TEXT = """
the quick brown fox jumps over the lazy dog
the dog barks and the fox runs away
"""


def words(text: str) -> list[str]:
    return [w.strip(".,!?").lower() for w in text.split() if w]


def frequencies(items: list[str]) -> dict[str, int]:
    freq: dict[str, int] = {}
    for item in items:
        freq[item] = freq.get(item, 0) + 1
    return freq


def main() -> None:
    ws = words(TEXT)
    freq = frequencies(ws)
    long_words = {w for w in ws if len(w) > 4}
    lengths = {w: len(w) for w in sorted(long_words)}

    top = sorted(freq.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
    for word, count in top:
        print(f"{word:<8} {'#' * count} ({count})")

    print(f"unique: {len(freq)}, long: {lengths}")
    assert Counter(ws).most_common(1)[0] == top[0]


if __name__ == "__main__":
    main()
