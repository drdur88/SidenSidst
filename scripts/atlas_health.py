"""Small public health summary; never records responses, personal data or raw exception messages."""
import html
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from datetime import timedelta

from atlas_io import COPENHAGEN, RetryLater, fetch, iso, parse_date

# Narrow indicators for changes to already reviewed sources. Matching is not a new rights grant.
MARKERS = {
    "https://y.dk/vilkaar": "hente og vise overskrifter, resuméer og links til y",
    "https://solidaritet.dk/copyleft/": "frit for at dele og bruge alt indhold på solidaritet",
    "https://kjavis.dk/ophavsret-ejer-vilkaar/": "gengivelse med angivelse af kilde er tilladt",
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
    except RetryLater:
        raise
    except Exception:
        return "unreachable"


def review(media, previous, now, check=check_terms):
    week = now.astimezone(COPENHAGEN).strftime("%G-W%V")
    old = previous.get("weekly", {})
    targets = sorted({(m["id"], f["terms"]) for m in media for f in m.get("feeds", [])})
    if not isinstance(old, dict) or not isinstance(old.get("reviews"), list):
        old = {}
    saved = {(r.get("sourceId"), r.get("url")): r for r in old.get("reviews", [])
             if isinstance(r, dict) and isinstance(r.get("sourceId"), str) and isinstance(r.get("url"), str)}

    def one(target):
        # Trust only the version-controlled URL. A transient network failure should
        # not leave the weekly check unresolved until the next calendar week.
        sid, url = target
        prior = saved.get(target, {})
        failures = 0
        try:
            last = parse_date(prior.get("checkedAt", old.get("checkedAt")))
            if last <= now:
                if (prior.get("status") == "review" or
                        (prior.get("status") == "ok" and old.get("week") == week and
                         last.astimezone(COPENHAGEN).strftime("%G-W%V") == week)):
                    return dict(sourceId=sid, url=url, status=prior["status"], checkedAt=iso(last))
                if prior.get("status") == "unreachable":
                    failures = min(10, max(1, int(prior.get("failures", 1))))
                    date = prior.get("nextAt")
                    due = parse_date(date) if date else last + timedelta(minutes=5)
                    if now < due:
                        return dict(sourceId=sid, url=url, status="unreachable", checkedAt=iso(last),
                                    nextAt=iso(due), failures=failures)
        except (ValueError, TypeError, OverflowError):
            failures = 0

        delay = 0
        try:
            result = check(url)
        except RetryLater as error:
            result, delay = "unreachable", error.delay
        row = dict(sourceId=sid, url=url, status=result, checkedAt=iso(now))
        if result == "unreachable":
            pause = (300, 3600, 21600, 86400)[min(3, failures)]
            row.update(failures=min(10, failures + 1), nextAt=iso(now + timedelta(seconds=max(delay, pause))))
        return row

    with ThreadPoolExecutor(max_workers=3) as pool:
        reviews = list(pool.map(one, targets))
    return dict(week=week, checkedAt=max((r["checkedAt"] for r in reviews), default=iso(now)), reviews=reviews)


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
