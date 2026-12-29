"""Small public health summary; never records responses, personal data or raw exception messages."""
import html
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from atlas_io import COPENHAGEN, fetch, iso

# Narrow indicators for changes to already reviewed sources. Matching is not a new rights grant.
MARKERS = {
    "https://www.beredskabsinfo.dk/rss-feeds/": "velkommen til at bruge vores rss-feeds på din hjemmeside",
    "https://digitalt.tv/rss-feeds/": "nyheder fra digitalt.tv på din egen hjemmeside",
    "https://newsoresund.dk/om-news-oresund/": "uden omkostninger til medier i danmark og sverige",
    "https://www.plandata.dk/webservices/introduktion-til-webservices/wfs": "geografiske vektorer",
}


def check_terms(url):
    if url not in MARKERS:
        return "review"
    try:
        body, _ = fetch(url, terms=True)
        words = " ".join(html.unescape(re.sub(r"<[^>]*>", " ", body.decode("utf-8", "replace"))).casefold().split())
        if MARKERS[url] in words and not re.search(
                r"(kun til privat brug|må ikke (?:indgå|vises|anvendes|gengives)|alene til privat)", words):
            return "ok"
        return "review"
    except Exception:
        return "unreachable"


def review(media, previous, now, check=check_terms):
    week = now.astimezone(COPENHAGEN).strftime("%G-W%V")
    old = previous.get("weekly", {})
    targets = sorted({(m["id"], f["terms"]) for m in media for f in m.get("feeds", [])})
    if (isinstance(old, dict) and old.get("week") == week and isinstance(old.get("reviews"), list)
            and all(isinstance(r, dict) and r.get("status") in ("ok", "review", "unreachable")
                    and set(r) == {"sourceId", "url", "status"} for r in old["reviews"])
            and [(r["sourceId"], r["url"]) for r in old["reviews"]] == targets
            and isinstance(old.get("checkedAt"), str) and len(old["checkedAt"]) == 20):
        return dict(week=week, checkedAt=old["checkedAt"], reviews=old["reviews"])
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(check, [u for _, u in targets]))
    return dict(week=week, checkedAt=iso(now),
                reviews=[dict(sourceId=sid, url=url, status=result)
                         for (sid, url), result in zip(targets, results)])


def health(state, manifest, now):
    daily = dict(day=now.astimezone(COPENHAGEN).date().isoformat(), ok=0, cached=0, error=0, blocked=0)
    issues = defaultdict(set)
    for feed in manifest["feeds"]:
        daily[feed["status"]] += 1
        if feed["reason"]:
            issues[feed["reason"]].add(feed["sourceId"])
    for row in state["weekly"]["reviews"]:
        if row["status"] != "ok":
            issues["Vilkår bør kontrolleres"].add(row["sourceId"])
    daily["issues"] = [dict(reason=key, sources=sorted(ids)) for key, ids in sorted(issues.items())]
    model = dict(name="kNN på antal poster", total=len(manifest["feeds"]),
                 active=sum(len(s["counts"]) > 8 for s in state["sources"].values()))
    return dict(checkedAt=iso(now), daily=daily, weekly=state["weekly"], model=model)
