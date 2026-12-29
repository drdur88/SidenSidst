"""Small CPU-only models. No publisher content or identifiers sent to external APIs."""
import hashlib
import math
import re
from collections import defaultdict
from datetime import timedelta
from statistics import median

from atlas_io import parse_date

# Original implementation and parameters of the count detector below released under
# CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/. No third-party weights.
def volume_alarm(samples, n):
    """One-dimensional nearest-neighbour outlier model, fitted to recent feed sizes."""
    if len(samples) < 8:
        return False
    def distance(x, peers):
        return sorted(abs(math.log1p(x) - math.log1p(y)) for y in peers)[2]
    base = [distance(x, samples[:i] + samples[i+1:]) for i, x in enumerate(samples)]
    # Only flag unusually large changes, even when counts are historically constant.
    return distance(n, samples) > max(math.log(2.4), 4 * median(base))


class Places:
    def __init__(self, municipalities):
        aliases = defaultdict(set)
        self.ids = {r["id"] for r in municipalities}
        for row in municipalities:
            for name in [row["name"], *row["towns"]]:
                if len(name) >= 3 and not name.isdecimal():
                    aliases[name].add(row["id"])
        self.by_name = {k: next(iter(v)) for k, v in aliases.items() if len(v) == 1}
        self.by_name.pop("Kastrup", None)
        self.by_name.update({"2770 Kastrup": "0185", "Kastrup Lufthavn": "0185",
                             "Københavns Lufthavn": "0185"})
        options = "|".join(re.escape(k) for k in sorted(self.by_name, key=len, reverse=True))
        self.mentions = re.compile(r"(?<![\w-])(" + options + r")(?![\w-])")
        self.locative = re.compile(r"\b(i|ved|nær|på|mellem|fra|til|uden for|og) $", re.I)

    def locate(self, title):
        matches = set()
        for m in self.mentions.finditer(title):
            if (self.locative.search(title[:m.start()]) or
                    title[m.end():].startswith((" Kommune", ":"))):
                matches.add(self.by_name[m.group(0)])
        return sorted(matches & self.ids)


def signature(title):
    words = re.findall(r"\w+", title)
    entities = frozenset(w for w in words[1:] if w[0].isupper() or w[0].isdigit())
    tokens = frozenset(w.casefold() for w in words if len(w) > 2)
    return entities, tokens


def same_event(left, right):
    if left["sourceId"] == right["sourceId"] or not left["places"] or left["places"] != right["places"]:
        return False
    if abs(parse_date(left["publishedAt"]) - parse_date(right["publishedAt"])) > timedelta(hours=6):
        return False
    # Decline ambiguous matches, contradictory quantities, person names and republished updates.
    a, x = signature(left["title"])
    b, y = signature(right["title"])
    if not a or a != b or len(x & y) < 4:
        return False
    denied = {"ikke", "ingen", "aldrig", "aflyst", "udskudt", "afvist", "godkendt"}
    return not ((x ^ y) & denied) and len(x & y) / len(x | y) >= 0.82


def group(items):
    """Oldest seen item anchors a cluster. A new source never resets firstSeenAt."""
    groups = []
    by_key = {}
    recent = defaultdict(list)
    for row in sorted(items, key=lambda x: (x["firstSeenAt"], x["publishedAt"], x["url"])):
        key = row["sourceId"] + ":" + row.get("planKey", row["url"].rstrip("/"))
        if key in by_key:
            continue
        by_key[key] = True
        link = {k: row[k] for k in ("sourceId", "url", "title", "publishedAt", "author", "dateOnly",
                                   "expiresAt", "feedUrl") if k in row}
        bucket = recent[tuple(row["places"])]
        if row.get("machine") and row["places"] and not row.get("dateOnly"):
            match = next((story for story, first in reversed(bucket)
                          if same_event(row, first) and
                          not any(l["sourceId"] == row["sourceId"] for l in story["links"])), None)
            if match:
                match["links"].append(link)
                continue
        uid = hashlib.sha256(key.encode()).hexdigest()[:20]
        story = dict(id=uid, links=[link])
        for k in ("title", "places", "publishedAt", "firstSeenAt", "dateOnly", "until"):
            if k in row:
                story[k] = row[k]
        groups.append(story)
        if row.get("machine") and row["places"] and not row.get("dateOnly"):
            bucket.append((story, row))
    return sorted(groups, key=lambda s: (s["publishedAt"], s["id"]), reverse=True)
