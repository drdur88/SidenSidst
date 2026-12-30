"""Public Pages data build. No API credentials, D1 access or writes to source control."""
from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

from atlas_health import health, review
import atlas_links
from atlas_analysis import Places, group, volume_alarm
from atlas_io import (COPENHAGEN, FEED_HOSTS, MAX_SNAPSHOT, SITE, RetryLater, fetch, iso,
                      parse_date, parse_plans, parse_rss, plain, request_url, safe_host, source_link)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/atlas"
STATE_SCHEMA = 1


def encode(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, sort_keys=True,
                      separators=(",", ":")).encode() + b"\n"


def digest(data):
    return hashlib.sha256(encode(data)).hexdigest()[:24]


def load_previous(now):
    try:
        if (OUT / "state.json").exists():
            raw = (OUT / "state.json").read_bytes()
        else:
            raw, _ = fetch(SITE + "atlas/state.json", previous=True)
        state = json.loads(raw)
        if (len(raw) <= MAX_SNAPSHOT and state["schema"] == STATE_SCHEMA and
                isinstance(state["sources"], dict) and isinstance(state["version"], str) and re.fullmatch(r"[a-f0-9]{24}", state["version"]) and
                now - timedelta(days=31) <= parse_date(state["checkedAt"]) <= now):
            return state
    except Exception as exc:
        # All sources will be checked afresh. Never trust a previous snapshot as configuration.
        print("Previous snapshot unavailable:", type(exc).__name__)
    return {}


def permitted(feed):
    rights = feed.get("rights", {})
    return (rights.get("display") is True and rights.get("links") is True
            and type(rights.get("machine")) is bool
            and type(rights.get("storageHours")) is int and 1 <= rights["storageHours"] <= 720
            and type(feed.get("intervalMinutes")) is int and 15 <= feed["intervalMinutes"] <= 1440
            and str(feed.get("terms", "")).startswith("https://")
            and safe_host(feed["url"], FEED_HOSTS) in FEED_HOSTS)


def clean_rows(rows, host, now, places):
    """Use exactly the same validation for downloaded and previously published metadata."""
    cleaned = []
    for r in rows:
        try:
            published = parse_date(r["publishedAt"])
            seen = parse_date(r.get("firstSeenAt", iso(now)))
            if published > now or seen > now:
                continue
            entry = dict(url=source_link(r["url"], host), title=plain(r["title"]),
                         publishedAt=iso(published), firstSeenAt=iso(seen))
            if "author" in r:
                entry["author"] = plain(r["author"], 100)
            if host == "geoserver.plandata.dk":
                code = r["places"][0]
                key = r["planKey"]
                if (code not in places.ids or not re.fullmatch(r"[FV]\d{1,15}", key) or
                        not re.fullmatch(r"https://dokument\.plandata\.dk/20_" + key[1:] + r"_\d+\.pdf", entry["url"])):
                    continue
                entry.update(dateOnly=True, places=[code], planKey=key)
                if "until" in r:
                    entry["until"] = datetime.strptime(r["until"], "%Y-%m-%d").date().isoformat()
            cleaned.append(entry)
        except (ValueError, KeyError, TypeError, IndexError, OverflowError):
            continue
    return cleaned


def retry_delay(feed, host, failures):
    # WFS snapshots are normally three hours apart. A failed transfer should
    # retry sooner, then back off separately for each map layer.
    minutes = 15 if host == "geoserver.plandata.dk" else feed["intervalMinutes"]
    return min(86400, minutes * 60 * 2 ** min(8, failures - 1))


def old_result(state, feed, host, now, places):
    """Rebuild from a fixed whitelist. Discard cached rows immediately on any rights change."""
    try:
        if state["policy"] != digest(feed):
            return {}
        checked = parse_date(state["checkedAt"])
        previous = parse_date(state["lastSuccessAt"]) if state["lastSuccessAt"] else None
        due = parse_date(state["nextAt"])
        if checked > now or previous and previous > checked:
            return {}
        fail = min(100, max(0, int(state["failures"])))
        # Migrate old WFS timeouts without shortening an HTTP Retry-After.
        if host == "geoserver.plandata.dk" and fail and state["issue"] == "timeout":
            due = min(due, checked + timedelta(seconds=retry_delay(feed, host, fail)))
        validators = {k: v for k, v in state["validators"].items()
                      if k in ("ETag", "Last-Modified") and isinstance(v, str) and re.fullmatch(r"[ -~]{1,256}", v)}
        counts = [n for n in state["counts"] if type(n) is int and 0 <= n < 100000][-30:]
        rows = clean_rows(state["items"], host, now, places)
        if not rows or len(rows) != len(state["items"]):
            validators = {}
        return dict(checkedAt=iso(checked), lastSuccessAt=iso(previous) if previous else None,
                    nextAt=iso(due), counts=counts, validators=validators, failures=fail,
                    items=rows, policy=state["policy"], responseMs=int(state["responseMs"]),
                    issue=state["issue"] if state["issue"] in ("timeout", "data", "http", "volume") else "")
    except (ValueError, KeyError, TypeError, AttributeError, IndexError, OverflowError):
        return {}


def check_one(sid, feed, old, places, now, download):
    url = feed["url"]
    try:
        allowed = permitted(feed)
    except (ValueError, AttributeError, TypeError):
        allowed = False
    if not allowed:
        return {}, dict(url=url, sourceId=sid, checkedAt=iso(now), lastSuccessAt=None,
                        count=0, status="blocked", reason="Afventer kildekontrol", expiresAt=None), []
    host = urlsplit(url).netloc
    ttl = timedelta(hours=feed["rights"]["storageHours"])
    current = old_result(old, feed, host, now, places)
    if not current:
        current = dict(policy=digest(feed), failures=0, lastSuccessAt=None, items=[],
                       validators={}, counts=[], issue="", nextAt=iso(now))
    if parse_date(current["nextAt"]) <= now:
        started = time.monotonic()
        seconds = feed["intervalMinutes"] * 60
        try:
            body, headers = download(request_url(url, now), current["validators"])
            if body is None and current["validators"] and current["items"]:
                rows = current["items"]
            else:
                fetched = (parse_plans(body, url, now) if sid == "plandata"
                           else parse_rss(body, host, now))
                rows = clean_rows(fetched, host, now, places)
                if sid in {"y-dk", "kjerteminde-avis", "solidaritet"}:
                    # Small, non-archival headline selection from the publisher's most recent feed.
                    rows = sorted(rows, key=lambda row: row["publishedAt"], reverse=True)[:10]
                    fetched = fetched[:10]
                if not rows or len(rows) < len(fetched) / 2:
                    raise ValueError("metadata")
            seen = {r.get("planKey", r["url"]): r["firstSeenAt"] for r in current["items"]}
            for row in rows:
                row["firstSeenAt"] = seen.get(row.get("planKey", row["url"]), iso(now))
            alarm = volume_alarm(current["counts"], len(rows))
            # The model signals a review; it cannot change the approved publisher list or content.
            current.update(items=rows, lastSuccessAt=iso(now), failures=0, validators=headers,
                           counts=(current["counts"] + [len(rows)])[-30:], issue="volume" if alarm else "")
        except Exception as exc:
            current["failures"] = min(current["failures"] + 1, 100)
            current["issue"] = ("http" if isinstance(exc, RetryLater) else
                                "timeout" if isinstance(exc, OSError) else "data")
            seconds = max(retry_delay(feed, host, current["failures"]),
                          exc.delay if isinstance(exc, RetryLater) else 0)
            print("Isolated feed:", sid, current["issue"])
        current.update(checkedAt=iso(now), nextAt=iso(now + timedelta(seconds=seconds)),
                       responseMs=round((time.monotonic() - started) * 1000))
    expires = parse_date(current["lastSuccessAt"]) + ttl if current["lastSuccessAt"] else None
    if not expires or expires <= now:
        current.update(items=[], validators={})
    status = ("error" if not current["items"] else "cached" if current["failures"] else "ok")
    reason = {"volume": "Ændret antal poster, bør kontrolleres", "timeout": "Netværksfejl",
              "http": "Kilden svarer ikke som forventet", "data": "Ugyldigt eller tomt svar", "": ""}[current["issue"]]
    report = dict(sourceId=sid, url=url, status=status, reason=reason,
                  expiresAt=iso(expires) if expires else None, count=len(current["items"]))
    for key in ["checkedAt", "lastSuccessAt", "nextAt", "responseMs", "failures"]:
        report[key] = current[key]
    items = []
    for row in current["items"]:
        if (parse_date(row["publishedAt"]) < now - timedelta(days=30) and
                row.get("until", "") < now.astimezone(COPENHAGEN).date().isoformat()):
            continue
        machine = feed["rights"]["machine"]
        codes = row.get("places") if "places" in row else places.locate(row["title"]) if machine else []
        items.append({**row, "places": codes, "machine": machine, "sourceId": sid, "expiresAt": iso(expires), "feedUrl": url})
    return current, report, items


def assemble(media, municipalities, previous, now, download=fetch, weekly=None):
    places = Places(municipalities)
    if len(places.ids) != 98 or len(municipalities) != 98 or any(not re.fullmatch(r"0\d{3}", k) for k in places.ids):
        raise ValueError("expected 98 municipality codes")
    for source in media:
        if not set(source["areas"]) <= places.ids:
            raise ValueError("invalid municipality in registry")
        for key in ["evidence", "url"]:
            if not source[key].startswith("https://") or not urlsplit(source[key]).hostname or "@" in urlsplit(source[key]).netloc:
                raise ValueError("invalid media URL")
    if len({s["id"] for s in media}) != len(media):
        raise ValueError("duplicate media ID")
    jobs = defaultdict(list)
    blocked = {r["url"] for r in (weekly or {}).get("reviews", []) if r["status"] == "review"}
    used = set()
    for outlet in media:
        for feed in outlet.get("feeds", []):
            if feed["url"] in used:
                raise ValueError("duplicate feed URL")
            used.add(feed["url"])
            if feed.get("terms") in blocked:
                feed = {**feed, "rights": {}}
            jobs[urlsplit(feed["url"]).netloc].append((outlet["id"], feed))

    def run_host(batch):
        # Serialize requests to a given publisher. Never let a downloaded feed enqueue new URLs.
        return [check_one(sid, feed, previous.get("sources", {}).get(feed["url"], {}),
                          places, now, download) for sid, feed in batch]

    state = dict(schema=STATE_SCHEMA, checkedAt=iso(now), sources={}, weekly=weekly or dict(reviews=[]))
    feeds, articles = [], []
    with ThreadPoolExecutor(max_workers=4) as executor:
        for batch in executor.map(run_host, jobs.values()):
            for result, report, rows in batch:
                feeds.append(report)
                if result:
                    state["sources"][report["url"]] = result
                articles.extend(rows)
    stories = group(articles)
    if len({s["id"] for s in stories}) != len(stories):
        raise ValueError("duplicate story ID")
    if not stories:
        if any(f["status"] == "blocked" for f in feeds):
            raise RuntimeError("Publication halted on rights check. Review existing release immediately "
                               "and unpublish it if it includes withdrawn material.")
        raise RuntimeError("No current data. Refusing to replace previous site.")
    local = {k: [] for k in sorted(places.ids)}
    for story in stories:
        for code in story["places"]:
            local[code].append(story)
    # Ignore fresh check timestamps/expiry extensions when deciding whether there is new content.
    summary = [{**s, "links": [{k: v for k, v in l.items() if k != "expiresAt"}
                                for l in s["links"]]} for s in stories]
    version = digest([summary, media, [(r["url"], r["status"], r["reason"]) for r in feeds]])
    state["version"] = version
    manifest = dict(version=version, checkedAt=iso(now),
                    lastSuccessAt=max((r["lastSuccessAt"] for r in feeds if r["lastSuccessAt"]), default=None),
                    startsAt=min(s["publishedAt"] for s in stories), count=len(stories),
                    regions={k: len(v) for k, v in local.items()}, feeds=feeds)
    return state, manifest, stories, local


def outputs(state, manifest, stories, local, media):
    files = {"health.json": encode(health(state, manifest, parse_date(state["checkedAt"]))),
             "state.json": encode(state), "manifest.json": encode(manifest),
             "index.json": encode(stories), "media.json": encode(media)}
    files.update({k + ".json": encode(v) for k, v in local.items()})
    if len(files["state.json"]) > MAX_SNAPSHOT or sum(map(len, files.values())) > 3 * 1024 * 1024:
        raise ValueError("Publication budget exceeded. Partition before increasing capacity.")
    return files


def main():
    now = datetime.now(timezone.utc)
    media = json.loads((ROOT / "data/media.json").read_text())
    municipalities = json.loads((ROOT / "public/dk.json").read_text())
    previous = load_previous(now)
    weekly = review(media, previous, now)
    state, manifest, stories, local = assemble(media, municipalities, previous, now, weekly=weekly)
    atlas_links.collect(media, state, manifest, previous, now)
    # Link updates also need a new CDN version, even if licensed headlines did not change.
    version = digest([manifest['version'], [(m["id"], m["linkFeed"], m["recent"]) for m in media if "linkFeed" in m],
                      [(r["sourceId"], r["status"]) for r in manifest["feeds"] if r.get("mode") == "links"]])
    state['version'] = manifest['version'] = version
    files = outputs(state, manifest, stories, local, media)
    # Publish only whole editions; the manifest is written last in staging.
    OUT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=OUT.parent) as tmp:
        for name, body in files.items():
            (Path(tmp) / name).write_bytes(body)
        for name in sorted(files, key=lambda x: x == "manifest.json"):
            (Path(tmp) / name).replace(OUT / name)
    changed = (previous.get("weekly") != state["weekly"] or previous.get("version") != state["version"] or
               now - parse_date(previous["checkedAt"]) >= timedelta(minutes=30) or
               any(s["checkedAt"] == iso(now) and s["status"] != "blocked" for s in manifest["feeds"]))
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("changed=" + str(changed).lower(), file=out)
    print(f'{len(stories)} stories in {sum(bool(v) for v in local.values())} municipalities, '
          f'{len(manifest["feeds"])} feeds, {sum(map(len,files.values()))} bytes, changed={changed}')


if __name__ == "__main__":
    main()
