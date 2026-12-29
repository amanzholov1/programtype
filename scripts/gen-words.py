#!/usr/bin/env python3
"""Builds src/words/en.txt: the 15,000 most frequent plain English words.

Source: wordfreq (https://github.com/rspeer/wordfreq), whose data is
CC BY-SA 4.0, so the generated list is too (see src/words/LICENSE.md).
One word per line, most frequent first: the app takes the first 1k / 5k /
10k / 15k lines for its word lists.

Filters: lowercase a-z only; no proper nouns or abbreviations (checked
against the macOS system dictionary, /usr/share/dict/web2); no profanity.

usage: python3 -m venv /tmp/wf && /tmp/wf/bin/pip install wordfreq
       /tmp/wf/bin/python scripts/gen-words.py
"""
import re
from pathlib import Path

from wordfreq import top_n_list

N = 15000
OUT = Path(__file__).resolve().parent.parent / "src" / "words" / "en.txt"

# The system dictionary tells common words from names: "john" and "london"
# only appear capitalized there. Words missing from it (it is from 1934) are
# kept when long enough to be real words: "email", "online", "website".
web2 = Path("/usr/share/dict/web2").read_text().split()
# first names ("hanna", "burt"); frequent ones that are also words stay: will, mark, rose
first_names = {w.lower() for w in Path("/usr/share/dict/propernames").read_text().split()}
lower = {w for w in web2 if w.islower()}
capital_only = {w.lower() for w in web2 if w[:1].isupper()} - lower

# Brands, people and places too new for the 1934 dictionary, seen near the top.
NAMES = set("""
google facebook twitter youtube instagram amazon microsoft apple iphone ipad android
windows linux netflix tiktok reddit wikipedia obama trump biden clinton hillary
covid usa nfl nba mlb nhl espn cnn bbc fox nyc la uk eu ok tv dvd pdf html url
usb wifi http https www com org net inc ltd vs etc st dr mr mrs ms jr sr
hanna burt
mozambique johannes josie cortez roxy jed jagger jackman arjun jeter menzies schwarz frazer
hamza mirza joshi quinton jeffers angelique zimmer jordans jacoby juba zak quan jing jama
masjid taj fuji gaz razer coz pax joes juju jud joss quot zee zed
""".split())

# Kept out of a typing trainer. Matched as whole words.
BLOCK = set("""
fuck fucking fucked fucker fuckers fucks motherfucker shit shitty shits bullshit
bitch bitches bitching asshole assholes ass asses bastard bastards damn damned
dick dicks cock cocks pussy cunt cunts whore whores slut sluts piss pissed crap
fag faggot faggots nigga nigger niggas retard retarded porn porno sex sexy horny
nude nudes naked boobs tits titties penis vagina anal rape raped rapist dildo
cum jizz wank wanker twat bollocks prick hoe hoes thot milf incest
jackass homosexual homosexuals ejaculation sexiest jap squaw jerking jerked jerks jerk
sexist sexism sexually sexual
""".split())

# Modern everyday words the 1934 dictionary has never heard of.
MODERN = set("""
okay online offline website websites internet email emails blog blogs blogger download
downloads downloaded upload uploaded video videos app apps software hardware login logout
password passwords smartphone smartphones laptop laptops desktop online podcast podcasts
gonna wanna gotta info selfie emoji hashtag streaming playlist update updates updated
updating feedback database databases username usernames browser browsers wifi bluetooth
startup startups gaming gamer gamers teen teens weekend weekends cyber digital
""".split())

# Real two-letter words (the dictionary also lists "de", "re", "al", ...).
TWO = set("""
am an as at be by do go he hi if in is it me my no of oh ok on or so to up us we
""".split())

word_re = re.compile(r"^[a-z]+$")


def stems(w: str) -> set[str]:
    """Base forms the dictionary would list: played -> play, cities -> city."""
    c = {w}
    for suf in ("s", "es", "ed", "d", "ing", "er", "ers", "est", "ly", "ness", "ment", "ments"):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            b = w[: -len(suf)]
            c |= {b, b + "e"}
            if len(b) >= 4 and b[-1] == b[-2]:
                c.add(b[:-1])  # stopped -> stop
    for suf, rep in (("ies", "y"), ("ied", "y"), ("ier", "y"), ("iest", "y"), ("ily", "y")):
        if w.endswith(suf):
            c.add(w[: -len(suf)] + rep)
    return c


def keep(w: str) -> bool:
    if not word_re.match(w) or w in BLOCK or w in NAMES:
        return False
    if len(w) == 1:
        return w in ("a", "i")
    if len(w) == 2:
        return w in TWO
    if w in MODERN:
        return True
    if w in capital_only:
        return False
    # a dictionary word or a form of one; anything else is a name or a brand
    return any(s in lower and s not in capital_only for s in stems(w))


# Rare letters (j, q, x, z) appear in too few common words for the priority
# feature. After the main 15k, the file gets a tail of the next most frequent
# (still clean) words with them, until every letter has RARE_TARGET words.
# The 1k-15k lists never use the tail; only priority letters draw from it.
RARE_TARGET = 400

out: list[str] = []
seen: set[str] = set()
candidates = top_n_list("en", 200000)
rest = iter(candidates)
for w in rest:
    if w in first_names and len(out) >= 2000:
        continue
    if w not in seen and keep(w):
        seen.add(w)
        out.append(w)
    if len(out) == N:
        break
assert len(out) == N, f"only {len(out)} words"

count = {c: sum(c in w for w in out) for c in "abcdefghijklmnopqrstuvwxyz"}
need = {c for c, n in count.items() if n < RARE_TARGET}
tail: list[str] = []
for w in rest:
    if not need:
        break
    if w in seen or w in first_names or not keep(w) or not any(c in w for c in need):
        continue
    seen.add(w)
    tail.append(w)
    for c in set(w) & need:
        count[c] += 1
        if count[c] >= RARE_TARGET:
            need.discard(c)

OUT.parent.mkdir(parents=True, exist_ok=True)
# "#rare" separates the main list from the rare-letter tail
OUT.write_text("\n".join(out) + "\n#rare\n" + "\n".join(tail) + "\n")
print(f"{len(out)} words + {len(tail)} rare-letter words -> {OUT}")
print("short of target:", {c: n for c, n in count.items() if n < RARE_TARGET} or "none")
