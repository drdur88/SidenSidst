"""Read-only network boundary. URLs in downloaded documents never trigger requests."""
from __future__ import annotations

import html
import json
import re
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from zoneinfo import ZoneInfo

COPENHAGEN = ZoneInfo("Europe/Copenhagen")
SITE = "https://drdur88.github.io/SidenSidst/"
# Changes to the registry alone cannot enable fetches from a new host.
FEED_HOSTS = frozenset({"www.beredskabsinfo.dk", "digitalt.tv", "newsoresund.dk",
                        "geoserver.plandata.dk", "kjavis.dk", "y.dk", "solidaritet.dk"})
MAX_BODY = 2 * 1024 * 1024
MAX_SNAPSHOT = 3 * 1024 * 1024


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_date(s):
    if not isinstance(s, str) or len(s) > 80:
        raise ValueError("date")
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        dt = parsedate_to_datetime(s)
    if not dt or dt.tzinfo is None:
        raise ValueError("timezone")
    return dt.astimezone(timezone.utc)


def safe_host(url, hosts):
    if (not isinstance(url, str) or len(url) > 2500 or
            re.search(r'[\s\x00-\x1f\x7f\\<>"]', url)):
        raise ValueError("url")
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.netloc not in hosts:
        raise ValueError("host")
    return parsed.netloc


def source_link(url, host):
    """Allow only publisher links, remove known analytics, keep semantic query parameters."""
    allowed = {"dokument.plandata.dk"} if host == "geoserver.plandata.dk" else {host}
    safe_host(url, allowed)
    p = urlsplit(url)
    if not p.path.strip("/"):
        raise ValueError("missing article")
    query = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True, max_num_fields=50)
             if not k.lower().startswith("utm_") and k.lower() not in ("fbclid", "gclid")]
    return urlunsplit(("https", p.netloc, p.path, urlencode(query), ""))


class RetryLater(Exception):
    def __init__(self, status, delay=0):
        self.status = status
        self.delay = delay


class NoRedirect(urllib.request.HTTPRedirectHandler):
    # A moved source becomes a review item, not an unreviewed host or endpoint.
    def redirect_request(self, *args, **kwargs):
        return None


def retry_seconds(value, now):
    if value:
        try:
            if value.isascii() and value.isdigit() and len(value) < 12:
                return min(int(value), 315360000)
            return max(0, int((parse_date(value) - now).total_seconds()) + 1)
        except (ValueError, TypeError, OverflowError):
            pass
    return 0


def fetch(url, validators=None, previous=False, terms=False, index_urls=None):
    if index_urls is not None:
        if url not in index_urls or previous or terms:
            raise ValueError("unapproved index URL")
    elif previous:
        if url != SITE + "atlas/state.json":
            raise ValueError("state path")
    else:
        safe_host(url, FEED_HOSTS | {"www.plandata.dk"} if terms else FEED_HOSTS)
    headers = {"User-Agent": f"SidenSidst/1.0 (+{SITE})", "Accept-Encoding": "identity"}
    for key, name in (("ETag", "If-None-Match"), ("Last-Modified", "If-Modified-Since")):
        val = (validators or {}).get(key)
        if isinstance(val, str) and re.fullmatch(r"[ -~]{1,256}", val):
            headers[name] = val
    opener = urllib.request.build_opener(NoRedirect())
    limit = MAX_SNAPSHOT if previous else MAX_BODY
    # WFS can spend longer than the small RSS feeds building the filtered result.
    plan_service = urlsplit(url).netloc == "geoserver.plandata.dk"
    started = time.monotonic()
    try:
        with opener.open(urllib.request.Request(url, headers=headers), timeout=25 if plan_service else 6 if index_urls else 12) as res:
            if res.status != 200 or int(res.getheader("Content-Length", "0")) > limit:
                raise ValueError("size or status")
            body = bytearray()
            while len(body) <= limit:
                chunk = res.read1(65536)
                if not chunk:
                    break
                if time.monotonic() - started > (35 if plan_service else 9 if index_urls else 20):
                    raise TimeoutError("feed deadline")
                body.extend(chunk)
            # A 200 text/plain robots.txt with no directives is valid. An empty feed is not.
            empty_rules = (index_urls is not None and urlsplit(url).path == '/robots.txt' and
                           res.getheader('Content-Type', '').split(';', 1)[0].strip().lower() == 'text/plain')
            if (not body and not empty_rules) or len(body) > limit:
                raise ValueError("body")
            fields = {}
            for key in ["ETag", "Last-Modified"]:
                val = res.getheader(key, "")
                if re.fullmatch(r"[ -~]{1,256}", val):
                    fields[key] = val
            return bytes(body), fields
    except urllib.error.HTTPError as err:
        with err:
            if err.code == 304 and validators:
                return None, validators
            wait = retry_seconds(err.headers.get("Retry-After"), datetime.now(timezone.utc))
            raise RetryLater(err.code, wait) from None


def plain(value, maxlen=500):
    if not isinstance(value, str) or len(value) > maxlen * 4:
        raise ValueError("text length")
    value = " ".join(html.unescape(value).split())
    if not value or len(value) > maxlen or re.search(r"[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", value):
        raise ValueError("unsafe text")
    return value


def parse_rss(body, host, now):
    # Reject DTDs/entities before XML parsing. Allow UTF-8 only; no external resource processing.
    if len(body) > MAX_BODY:
        raise ValueError("body")
    text = body.decode("utf-8-sig")
    if "\x00" in text or re.search(r"<!\s*(DOCTYPE|ENTITY)", text, re.I):
        raise ValueError("DTD")
    doc = ET.fromstring(text)
    is_atom = doc.tag.split("}")[-1] == "feed"
    items = doc.findall("{*}entry") if is_atom else doc.findall("./{*}channel/{*}item")
    good = []
    for item in items:
        try:
            title = plain(item.findtext("{*}title"))
            if is_atom:
                url = next(link.get("href") for link in item.findall("{*}link")
                           if link.get("rel", "alternate") == "alternate")
            else:
                url = item.findtext("{*}link")
            url = source_link((url or "").strip(), host)
            date = parse_date(item.findtext("{*}pubDate") or item.findtext("{*}published")
                              or item.findtext("{*}updated"))
            if date > now:
                continue
            row = dict(url=url, title=title, publishedAt=iso(date))
            byline = item.findtext("{*}creator") or item.findtext("{*}author/{*}name")
            if byline and "@" not in byline:
                row["author"] = plain(byline, 100)
            good.append(row)
        except (ValueError, OverflowError, TypeError, StopIteration):
            continue
    if not good or len(good) < len(items) / 2:
        raise ValueError("empty or degraded feed")
    return good


def request_url(url, now):
    if safe_host(url, FEED_HOSTS) != "geoserver.plandata.dk":
        return url
    day = now.astimezone(COPENHAGEN).date()
    first = (day - timedelta(days=30)).strftime("%Y%m%d")
    condition = "datopub>=" + first
    if url.endswith("_forslag"):
        condition = "datostart>=" + first + " OR datoslut>=" + day.strftime("%Y%m%d")
    elif not url.endswith("_vedtaget"):
        raise ValueError("unapproved WFS layer")
    return (url + "&outputFormat=application/json&propertyName=planid,komnr,plannavn,"
            "datopub,datostart,datoslut,doklink,status&count=2000&" +
            urlencode({"CQL_FILTER": condition}))


def plan_date(n):
    if not isinstance(n, int) or len(str(n)) != 8:
        raise ValueError("invalid YYYYMMDD")
    return datetime.strptime(str(n), "%Y%m%d").replace(tzinfo=COPENHAGEN)


def parse_plans(body, url, now):
    result = json.loads(body)
    features = result["features"]
    if result["type"] != "FeatureCollection" or not isinstance(features, list):
        raise ValueError("format")
    if len(features) >= 2000 or isinstance(result.get("numberMatched"), int) and result["numberMatched"] > len(features):
        raise ValueError("truncated")
    proposal = url.endswith("_forslag")
    rows = []
    for feature in features:
        try:
            props = feature["properties"]
            if props["status"] != ("F" if proposal else "V"):
                continue
            when = plan_date(props["datostart" if proposal else "datopub"])
            if when > now:
                continue
            link = source_link(props["doklink"], "geoserver.plandata.dk")
            if not re.fullmatch(r"https://dokument\.plandata\.dk/20_" + str(int(props["planid"])) + r"_\d+\.pdf", link):
                continue
            prefix = "Forslag til lokalplan" if proposal else "Vedtaget lokalplan"
            row = dict(title=prefix + " · " + plain(props["plannavn"], 440), url=link,
                       publishedAt=iso(when), dateOnly=True, places=[str(int(props["komnr"])).zfill(4)],
                       planKey=("F" if proposal else "V") + str(int(props["planid"])))
            if proposal and props["datoslut"]:
                row["until"] = plan_date(props["datoslut"]).date().isoformat()
            rows.append(row)
        except (TypeError, ValueError, KeyError):
            continue
    if not rows or len(rows) < len(features) / 2:
        raise ValueError("degraded WFS")
    return rows
