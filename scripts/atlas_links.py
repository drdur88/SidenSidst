"""A small index of dates and direct publisher links, separate from licensed headlines."""
from hashlib import sha256
import json
import re
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

from atlas_topics import category
from atlas_io import MAX_BODY, RetryLater, fetch, iso, parse_date, safe_host, source_link

SOURCES = json.loads((Path(__file__).resolve().parents[1] / 'data/link-feeds.json').read_text())
TOPICS = json.loads((Path(__file__).resolve().parents[1] / 'data/editorial-topics.json').read_text())
MAX_AGE = timedelta(days=30)
CACHE = timedelta(hours=6)
LIMIT = 3


def ascii_host(url):
    return urlsplit(url).netloc.encode("idna").decode("ascii")


def validate(media):
    # This file is a manually reviewed, exact endpoint allowlist, independent of media.json.
    by_id = {m['id']: m for m in media}
    used = set()
    for sid, url in SOURCES.items():
        outlet = by_id[sid]
        host = ascii_host(outlet['url'])
        if (not re.fullmatch(r'[a-z0-9.-]+\.(?:dk|com|media|nu|net|tv|international|org)', host) or
                safe_host(url, {host}) != host or (not urlsplit(url).path.strip('/') and not urlsplit(url).query) or
                url in used or outlet.get('feeds') or urlsplit(url).fragment):
            raise ValueError('Invalid or overlapping index source: ' + sid)
        used.add(url)
    return by_id


def article(url, host):
    p = urlsplit(url.strip())
    if ascii_host(url) != host:
        raise ValueError('off-site')
    clean = source_link(urlunsplit((p.scheme, host, p.path, p.query, '')), host)
    if all(key.lower() in ('pk_kwd', 'pk_campaign', 'pk_source', 'pk_medium') or (key.lower(), value.lower()) == ('ref','rss')
           for key, value in parse_qsl(urlsplit(clean).query, keep_blank_values=True, max_num_fields=50)):
        clean = clean.split('?', 1)[0]
    # No tracking, sessions, redirectors, contact URLs or signed download URLs in this index.
    if (len(clean) > 400 or urlsplit(clean).query or
            re.search(r'/(?:wp-admin|wp-login|login|logout|redirect|go|out|track|rss|feed)(?:[./?]|$)', p.path, re.I)):
        raise ValueError('not an article')
    return clean


def read_links(body, url, now):
    """Read only location and publication date. Never derive text from titles or URL slugs."""
    if len(body) > MAX_BODY:
        raise ValueError('size')
    text = body.decode('utf-8-sig')
    if '\x00' in text or re.search(r'<!\s*(DOCTYPE|ENTITY)', text, re.I):
        raise ValueError('unsafe XML')
    doc = ET.fromstring(text)
    kind = doc.tag.split('}')[-1]
    if kind == 'urlset':
        nodes = doc.findall('{*}url')
    elif kind == 'feed':
        nodes = doc.findall('{*}entry')
    elif kind == 'rss':
        nodes = doc.findall('./{*}channel/{*}item')
    else:
        raise ValueError('format')
    links = {}
    for node in nodes:
        try:
            if kind == 'urlset':
                loc = node.findtext('{*}loc')
                date = node.findtext('{*}news/{*}publication_date')
            elif kind == 'feed':
                loc = next(l.get('href') for l in node.findall('{*}link') if l.get('rel', 'alternate') == 'alternate')
                date = node.findtext('{*}published') or node.findtext('{*}updated')
            else:
                loc = node.findtext('{*}link')
                date = node.findtext('{*}pubDate') or node.findtext('{*}date')
            date = parse_date(date)
            if not loc or date > now:
                continue
            link = article(loc, urlsplit(url).netloc)
            if link != url:
                links[link] = max(date, links.get(link, date))
        except (ValueError, StopIteration, TypeError, UnicodeError, OverflowError):
            continue
    if not links:
        raise ValueError('no dated links')
    return [dict(url=k, publishedAt=iso(links[k])) for k in sorted(links, key=links.get, reverse=True)[:LIMIT]
            if links[k] > now - MAX_AGE]


def previous(old, url, now):
    """Allowlist the cache fields again. Invalid state can never add a new publisher."""
    host = urlsplit(url).netloc
    try:
        if old['endpoint'] != url or not (parse_date(old['checkedAt']) <= now):
            raise ValueError('cache')
        if not (parse_date(old['checkedAt']) <= parse_date(old['nextAt'])):
            raise ValueError('time')
        last = parse_date(old['lastSuccessAt']) if old['lastSuccessAt'] else None
        if last and last > parse_date(old['checkedAt']):
            raise ValueError('future')
        robots = parse_date(old['robotsAt']) if old.get('robotsAt') else None
        return dict(endpoint=url, checkedAt=iso(parse_date(old['checkedAt'])), nextAt=iso(parse_date(old['nextAt'])),
                    lastSuccessAt=iso(last) if last else None, failures=max(0, min(30, int(old['failures']))),
                    robotsAt=iso(robots) if robots and robots <= now else None,
                    blocked=old['blocked'] is True, validators={k:v for k,v in old['validators'].items()
                        if k in ('ETag','Last-Modified') and re.fullmatch(r'[ -~]{1,256}', v)},
                    items=[dict(url=article(r['url'], host), publishedAt=iso(parse_date(r['publishedAt'])))
                           for r in old['items'][:LIMIT] if last and now - MAX_AGE < parse_date(r['publishedAt']) <= last and r['url'] != url])
    except (ValueError, KeyError, TypeError, AttributeError, IndexError, OverflowError):
        return dict(endpoint=url, checkedAt=iso(now), nextAt=iso(now), lastSuccessAt=None,
                    failures=0, items=[], validators={}, blocked=False, robotsAt=None)


def _robots_match(pattern, path):
    """Match REP wildcards without compiling untrusted patterns into regexes."""
    exact = pattern.endswith('$')
    parts = pattern.removesuffix('$').split('*')
    if len(parts) == 1:
        return path == parts[0] if exact else path.startswith(parts[0])
    if not path.startswith(parts[0]):
        return False
    start, end = len(parts[0]), len(path)
    if exact:
        suffix = parts.pop()
        if not path.endswith(suffix):
            return False
        end -= len(suffix)
    for part in parts[1:]:
        pos = path.find(part, start, end)
        if pos < 0:
            return False
        start = pos + len(part)
    return start <= end


def robots_allowed(url, download):
    try:
        body, _ = download('https://' + urlsplit(url).netloc + '/robots.txt', {})
    except RetryLater as e:
        if e.status in (404, 410):
            return 'type=news' not in url
        raise
    # robotparser alone treats * and $ as literals. Merge groups for this agent
    # before falling back to wildcard groups. Sitemaps are independent of groups.
    groups, agents, rules, maps = [], set(), [], []
    for raw in body.decode('utf-8-sig').splitlines():
        line = raw.partition('#')[0].strip()
        if not line:
            continue
        if re.search(r'<(?:!doctype\s+html|/?[a-z][\w:-]*)(?=[\s/>]|$)', line, re.I):
            return False  # A challenge or error page is not permission to fetch.
        field, sep, value = line.partition(':')
        if not sep:
            continue
        field, value = field.strip().lower(), value.strip()
        if field == 'sitemap':
            maps.append(line)
        elif field == 'user-agent':
            if rules:
                groups.append((agents, rules))
                agents, rules = set(), []
            agents.add(value.split('/')[0].lower())
        elif agents and field in ('allow', 'disallow', 'crawl-delay'):
            rules.append((field, value))
    groups.append((agents, rules))
    agent = 'sidensidst' if any('sidensidst' in names for names, _ in groups) else '*'
    target = urlsplit(url)
    path = target.path + (('?' + target.query) if target.query else '')
    best, delay = (0, True), 0
    for names, directives in groups:
        if agent not in names:
            continue
        for field, value in directives:
            if field == 'crawl-delay':
                if re.fullmatch(r'[0-9]+(?:\.[0-9]+)?', value):
                    delay = max(delay, float(value))
            elif value and _robots_match(value, path):
                # Most specific path wins, with Allow winning equal lengths.
                best = max(best, (len(value.encode('utf-8')), field == 'allow'))
    if not best[1]:
        return False
    if delay:
        # Keep low-volume publishers' advertised spacing, including after robots.txt.
        if delay > 15:
            return False
        time.sleep(delay)
    if 'type=news' in url:
        parser = RobotFileParser()
        parser.parse(maps)
        return any(ascii_host(site) == ascii_host(url) and urlsplit(site).scheme == 'https' and
                   (urlsplit(site).path, urlsplit(site).query) == (urlsplit(url).path, urlsplit(url).query)
                   for site in parser.site_maps() or [])
    return True


def update(outlet, url, old, now, download, deadline):
    sid = outlet['id']
    current = previous(old, url, now)
    if now >= parse_date(current['nextAt']) and time.monotonic() < deadline:
        delay = 3600 if outlet['type'] in ('national', 'regional') else 7200
        try:
            if not current['robotsAt'] or now - parse_date(current['robotsAt']) >= timedelta(days=1):
                if not robots_allowed(url, download):
                    current.update(blocked=True, items=[], validators={}, robotsAt=None)
                    raise RetryLater(403, 86400)
                current.update(robotsAt=iso(now), blocked=False)
            body, headers = download(url, current['validators'] if current['items'] else {})
            if body is not None:
                current['items'] = read_links(body, url, now)
            if not current['items']:
                current['validators'] = {}
            else:
                current['validators'] = headers
            current.update(lastSuccessAt=iso(now), failures=0)
        except Exception as exc:
            current['failures'] += 1
            if isinstance(exc, RetryLater) and exc.status in (401, 403, 410):
                current.update(blocked=True, items=[], validators={}, robotsAt=None)
            delay = max(min(86400, 1800 * 2 ** min(6, current['failures'] - 1)),
                        exc.delay if isinstance(exc, RetryLater) else 0, 86400 if current['blocked'] else 0)
            print('Link index:', sid, type(exc).__name__)
        current.update(checkedAt=iso(now), nextAt=iso(now + timedelta(seconds=delay)))
    expires = (parse_date(current['lastSuccessAt']) + CACHE) if current['lastSuccessAt'] else None
    if not expires or expires <= now or current['blocked']:
        current.update(items=[], validators={})
    status = ('blocked' if current['blocked'] else 'cached' if current['items'] and current['failures']
              else 'ok' if current['items'] else 'error')
    reason = ('Kilden tillader ikke hentning' if current['blocked'] else 'Hentning mislykkedes' if current['failures']
              else '' if current['items'] else 'Ingen aktuelle links' if expires else 'Afventer første kontrol')
    report = dict(sourceId=sid, url=url, mode='links', status=status, reason=reason,
                  checkedAt=current['checkedAt'], lastSuccessAt=current['lastSuccessAt'],
                  nextAt=current['nextAt'], expiresAt=iso(expires) if expires else None, count=len(current['items']))
    return sid, current, report


def annotate(item):
    """Add an independent navigation label only to the public view, never the source cache."""
    url = item['url']
    key = sha256(url.encode()).hexdigest()[:16]
    topic = TOPICS.get(key)
    if topic:
        return dict(item, topic=topic)
    label = category(url)
    return dict(item, category=label) if label else item.copy()


def collect(media, state, manifest, old, now, download=None, budget=180):
    by_id = validate(media)
    endpoints = set(SOURCES.values()) | {'https://' + urlsplit(u).netloc + '/robots.txt' for u in SOURCES.values()}
    def approved(url, headers):
        if url not in endpoints:
            raise ValueError('unknown endpoint')
        return fetch(url, headers, index_urls=endpoints)
    cache = old.get('linkIndex', {})
    if not isinstance(cache, dict):
        cache = {}
    deadline = time.monotonic() + budget
    def run(sid):
        return update(by_id[sid], SOURCES[sid], cache.get(sid, {}), now, download or approved, deadline)
    def due(sid):
        return previous(cache.get(sid, {}), SOURCES[sid], now)['nextAt']
    state['linkIndex'] = {}
    batches = {}
    for sid in sorted(SOURCES, key=due):
        batches.setdefault(urlsplit(SOURCES[sid]).netloc, []).append(sid)
    def serial(sids):
        return [run(sid) for sid in sids]
    # Serialize every host and prioritize overdue sources on a slow run.
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = sorted(result for batch in pool.map(serial, batches.values()) for result in batch)
    for sid, saved, report in results:
        state['linkIndex'][sid] = saved
        outlet = by_id[sid]
        outlet.update(linkFeed=SOURCES[sid], recent=[annotate(row) for row in saved['items']], checked='2026-12-30',
                      reason='Dato og link fra mediet. Emner og kategorier fra Siden sidst.')
        manifest['feeds'].append(report)
    print('Publisher link index:', sum(bool(v['items']) for v in state['linkIndex'].values()), 'of', len(SOURCES))
