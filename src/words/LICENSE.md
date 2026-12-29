# Word list license

`en.txt` lists the 15,000 most frequent English words, most frequent first, then
(after a `#rare` line) a few hundred less common words with j, q, x or z.

It is derived from **wordfreq** by Robyn Speer and contributors
(https://github.com/rspeer/wordfreq), whose word frequency data is licensed under
**CC BY-SA 4.0** (https://creativecommons.org/licenses/by-sa/4.0/). wordfreq's
data in turn includes material from SUBTLEX, OpenSubtitles, Wikipedia, Google
Books Ngrams, Reddit and other sources credited in its README.

Changes: filtered to lowercase a-z words, proper nouns / abbreviations / profanity
removed, cut to 15,000 entries plus the rare-letter tail. Regenerate with `scripts/gen-words.py`.

This file and `en.txt` are distributed under CC BY-SA 4.0 (the rest of the
project's code is unaffected).
