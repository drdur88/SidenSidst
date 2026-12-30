"""Offline cross-check of the source register, map and fetch policy. No publisher requests."""

import json
import re
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from atlas import permitted
import atlas_links
from atlas_health import MARKERS

BASE = Path(__file__).resolve().parents[1]
CATEGORIES = {"local", "regional", "national", "special", "authority", "international"}


def require(test, message):
    if not test:
        raise ValueError(message)


def public_link(url):
    p = urlsplit(url)
    return (p.scheme == "https" and p.hostname and "." in p.hostname
            and not p.username and not p.password and not p.port
            and not re.search(r'[\s\x00-\x1f\\<>"]', url))


def check(media, areas):
    require(len(areas) == 98, "Map must have all 98 municipalities")
    ids, names, urls, catalog, enabled = set(), set(), set(), set(), set()
    enabled_titles, enabled_feeds = set(), set()
    for outlet in media:
        key = outlet["id"]
        require(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key) and key not in ids, key)
        ids.add(key)
        for field in ("name", "publisher", "reason"):
            require(outlet[field].strip() and outlet[field].strip() == outlet[field], f"{key}: {field}")
        name = outlet["name"].casefold()
        require(name not in names, f"{key}: duplicate title")
        names.add(name)
        require(outlet["type"] in CATEGORIES, f"{key}: category")
        require(public_link(outlet["url"]) and public_link(outlet["evidence"]), f"{key}: url")
        require(date.fromisoformat(outlet["checked"]).isoformat() == outlet["checked"], f"{key}: date")
        codes = set(outlet["areas"])
        require(codes <= areas and len(codes) == len(outlet["areas"]), f"{key}: municipality codes")
        feeds = outlet.get("feeds", [])
        if outlet["type"] == "local":
            require(codes, f"{key}: missing local municipality")
            catalog.update(codes)
        for feed in feeds:
            require(public_link(feed["url"]) and feed["url"] not in urls, f"{key}: feed URL")
            urls.add(feed["url"])
            require(public_link(feed["terms"]), f"{key}: terms URL")
            rights = feed["rights"]
            if rights.get("display") is False or rights.get("links") is False:
                # An explicit withdrawal must not prevent release of the corrected edition.
                continue
            require(permitted(feed) and feed["terms"] in MARKERS, f"{key}: missing review or rights")
            enabled_titles.add(key)
            enabled_feeds.add(feed["url"])
            if outlet["type"] == "local":
                enabled.update(codes)
    require(catalog == areas, f"Missing local titles in {sorted(areas - catalog)}")
    atlas_links.validate(media)
    links = [m for m in media if m["id"] in atlas_links.SOURCES]
    return {
        "linkIndexes": len(links),
        "localLinkIndexes": sum(m["type"]=="local" for m in links),
        "titlesAndEditions": dict(sorted(Counter(m["type"] for m in media).items())),
        "registered": len(media),
        "enabledTitles": len(enabled_titles),
        "enabledFeeds": len(enabled_feeds),
        "municipalitiesWithLocalListings": len(catalog),
        "municipalitiesWithEnabledLocalTitles": len(enabled)
    }


if __name__ == "__main__":
    register = json.loads((BASE / "data/media.json").read_text(encoding="utf-8"))
    features = json.loads((BASE / "data/dk-2026.geojson").read_text(encoding="utf-8"))["features"]
    print(json.dumps(check(register, {f["properties"]["id"] for f in features}), indent=2))
