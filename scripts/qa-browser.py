"""Read-only acceptance checks in an isolated Chromium profile.

Run after a Pages build: python scripts/qa-browser.py
Requires Playwright for Python plus Chromium. Optional environment variables:
QA_URL points to an existing Pages deployment. Otherwise serve dist-pages locally.
The case catalog is served directly from the Pages build. External requests fail the test.
QA_CHROMIUM overrides the browser executable, QA_AXE loads an optional local
axe.min.js. QA_STRICT_AXE=1 fails on any automated WCAG AA finding.
No subscribers are created. Only GET and HEAD requests are allowed.
"""
import json
import os
import re
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ONLINE = os.getenv('QA_URL')
AXE = os.getenv('QA_AXE')
TIMEOUT = int(os.getenv('QA_TIMEOUT', '20000' if ONLINE else '7000'))
READER = 'siden-sidst-feed-v1'
TRACKED = 'siden-sidst-cases-reader-v1'
AREAS = 'siden-sidst-kommuner-v1'
errors, violations = [], []


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextmanager
def serve():
    if ONLINE:
        yield ONLINE.rstrip('/') + '/'
        return
    dist = ROOT / 'dist-pages'
    assert (dist / 'atlas/manifest.json').exists(), 'Build the Pages site with an edition first'
    with TemporaryDirectory() as temp:
        (Path(temp) / 'SidenSidst').symlink_to(dist, target_is_directory=True)
        handler = partial(QuietHandler, directory=temp)
        with ThreadingHTTPServer(('127.0.0.1', int(os.getenv('QA_PORT', '7712'))), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                yield f'http://127.0.0.1:{server.server_port}/SidenSidst/'
            finally:
                server.shutdown()


def page(browser, url, width, height):
    mobile = width < 500
    p = browser.new_page(viewport={'width': width, 'height': height}, locale='da-DK',
                         timezone_id='Europe/Copenhagen', reduced_motion='reduce',
                         has_touch=mobile, is_mobile=mobile, service_workers='block')
    p.set_default_timeout(TIMEOUT)
    p.on('pageerror', lambda e: errors.append(str(e)))

    def network(route):
        req = route.request
        if req.method not in ('GET', 'HEAD'):
            errors.append('Blocked unexpected ' + req.method)
            return route.abort()
        if not req.url.startswith(url):
            errors.append('Unexpected external request')
            return route.abort()
        return route.continue_()
    p.route('**/*', network)
    return p


def check_axe(p, screen):
    if not AXE:
        return
    if not p.evaluate('!!window.axe'):
        p.add_script_tag(path=AXE)
    issues = p.evaluate(r"""async () => (await axe.run({runOnly:{type:'tag',
      values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations
      .map(v=>({rule:v.id,count:v.nodes.length,examples:[...new Set(v.nodes.map(n=>
      n.target.join(' ').replace(/:nth-child\(\d+\)/g,'')))].slice(0,20)}))""")
    print('axe', screen, issues, flush=True)
    if issues:
        violations.append((screen, issues))


def load(p, url):
    start = time.monotonic()
    p.goto(url, wait_until='domcontentloaded', timeout=60000)
    expect(p.locator('.zone')).to_have_count(98)
    p.locator('.news-row').first.wait_for()
    p.evaluate('document.fonts.ready')
    elapsed = round(1000 * (time.monotonic() - start))
    width, height = p.viewport_size.values()
    assert p.evaluate('document.body.scrollWidth <= innerWidth'), f'Overflow at {width}px'
    first = p.locator('.news-row').first.bounding_box()
    assert first['y'] < height, 'No story visible in first viewport'
    print(f'{width}px ready in {elapsed}ms, first story top {first["y"]:.0f}px', flush=True)


def button(p, label):
    return p.get_by_role('button', name=label, exact=True)


def stored(p, key):
    return p.evaluate('k=>JSON.parse(localStorage.getItem(k))', key)


def close_dialog(p):
    p.keyboard.press('Escape')
    expect(p.locator('dialog[open]')).to_have_count(0)


def camera(p):
    return p.locator('svg.geography > g[transform]').first.get_attribute('transform')


def choose(p, query, name, key, touch=False):
    search = p.get_by_role('combobox', name='Søg efter by eller kommune')
    search.fill(query)
    option = p.get_by_role('option').first
    expect(option).to_contain_text(name)
    if touch:
        option.tap()
    else:
        search.press('Enter')
    expect(p.locator('.headline h1')).to_have_text(name)
    assert parse_qs(urlsplit(p.url).query) == {'kommune': [key]}
    expect(p.locator(f'.zone.chosen[data-id="{key}"]')).to_have_count(1)
    rows = p.locator('.news-row')
    for row in rows.all():
        expect(row.locator('.by b')).to_contain_text(name)
    if not rows.count():
        expect(p.locator('.empty')).to_be_visible()
    print('Selected', name, rows.count(), 'visible rows', flush=True)


def locations(p):
    search = p.get_by_role('combobox', name='Søg efter by eller kommune')
    search.fill('Nykøbing')
    expect(p.get_by_role('option')).to_have_count(3)
    search.press('ArrowDown')
    expect(p.get_by_role('option').nth(1)).to_have_attribute('aria-selected', 'true')
    search.press('Escape')
    expect(search).to_have_attribute('aria-expanded', 'false')
    choose(p, 'Kastrup', 'Tårnby', '0185')
    button(p, 'Følg kommune').click()
    expect(button(p, 'Følger kommune')).to_be_visible()
    button(p, 'Zoom ind').click()
    before = camera(p)
    p.locator('.layer-switch').click()
    assert camera(p) == before
    p.locator('.layer-switch').click()
    button(p, 'Hele Danmark').click()
    expect(p.locator('.headline h1')).to_have_text('Seneste nyt')
    p.locator('.followed button').first.click()
    assert camera(p) == before
    p.go_back()
    expect(p.locator('.headline h1')).to_have_text('Seneste nyt')
    p.go_forward()
    expect(p.locator('.headline h1')).to_have_text('Tårnby')
    assert camera(p) == before
    for target in [('Hvidovre', 'Hvidovre', '0167'), ('Århus', 'Aarhus', '0751'),
                   ('Rønne', 'Bornholm', '0400')]:
        choose(p, *target)
    p.reload(wait_until='domcontentloaded')
    expect(p.locator('.headline h1')).to_have_text('Bornholm')
    assert '0185' in stored(p, AREAS)
    button(p, 'Hele Danmark').click()
    p.locator('.news-row').first.wait_for()
    print('PASS keyboard, search, shared links, follow and camera history', flush=True)


def filters(p):
    def amount(selector):
        return int(p.locator('.breakdown ' + selector).inner_text().split()[0])

    totals = []
    for period in ('24 timer', '7 dage', '30 dage'):
        button(p, period).click()
        expect(button(p, period)).to_have_attribute('aria-pressed', 'true')
        total, mapped = amount('span'), amount('button')
        assert 0 <= mapped <= total
        assert p.locator('.news-row').count() == min(total, 9)
        assert bool(p.locator('.map-bubble').count()) == bool(mapped)
        totals.append(total)
    assert totals == sorted(totals)
    button(p, 'Åbne høringer').click()
    expect(p.locator('.headline h1')).to_have_text('Åbne høringer')
    assert parse_qs(urlsplit(p.url).query) == {'vis': ['hoeringer']}
    count = amount('span')
    assert p.locator('time.hearing-date').count() == min(count, 9)
    dates = p.locator('time.hearing-date').evaluate_all("els => els.map(el => el.dateTime)")
    assert dates == sorted(dates)
    check_axe(p, 'hearings')
    button(p, '30 dage').click()
    assert 'vis' not in parse_qs(urlsplit(p.url).query)
    print('PASS hearings, sorted deadlines and share URL', count, flush=True)
    p.locator('.filters').click()
    p.locator('dialog .fields select').first.select_option('press')
    p.locator('dialog .primary').click()
    assert all('Myndighed' not in value for value in p.locator('.publisher').all_inner_texts())
    button(p, 'Ryd filtre').click()
    assert amount('span') == totals[-1]
    if totals[-1] > 9:
        first = p.locator('.news-row h2').first.inner_text()
        button(p, 'Næste side').click()
        expect(p.locator('.pages span')).to_contain_text('10 til')
        button(p, 'Forrige side').click()
        expect(p.locator('.news-row h2').first).to_have_text(first)
    print('PASS 24h / 7d / 30d filters, map presence, publisher types and pagination', totals, flush=True)


def bookmarks(p):
    first = p.locator('.news-row').first
    title = first.locator('h2').text_content()
    first.locator('.save').click()
    first.locator('.article-open').click()
    expect(p.locator('dialog .story-source a').first).to_have_attribute('href', re.compile('^https://'))
    close_dialog(p)
    assert not stored(p, READER)['read']
    first.locator('.article-open').click()
    button(p, 'Markér som læst').click()
    expect(p.locator('.news-row.read').first).to_be_visible()
    p.locator('.mast nav button').last.click()
    expect(first.locator('h2')).to_have_text(title)
    p.reload(wait_until='domcontentloaded')
    expect(first.locator('h2')).to_have_text(title)
    p.locator('.mast nav button').first.click()
    button(p, 'Mine valg og data').click()
    with p.expect_download() as download:
        button(p, 'Eksportér nyhedsprofil').click()
    exported = json.loads(download.value.path().read_bytes())
    assert exported['saved'][0]['title'] == title and exported['areas'] == ['0185']
    assert not {'email', 'receiptToken'} & exported.keys()
    exported['preferences'].update(compact=True, hiddenSources=[f'old-{i}' for i in range(55)])
    p.locator('dialog input[type="file"]').set_input_files({
        'name': 'news.json', 'mimeType': 'application/json',
        'buffer': json.dumps(exported).encode()})
    expect(p.locator('dialog[open]')).to_have_count(0)
    p.reload(wait_until='domcontentloaded')
    expect(p.locator('.rows.compact .news-row').first).to_be_visible()
    assert len(stored(p, READER)['preferences']['hiddenSources']) == 55
    assert stored(p, READER)['saved'][0]['title'] == title
    button(p, 'Siden sidst').click()
    expect(button(p, 'Siden sidst')).to_have_attribute('aria-pressed', 'true')
    button(p, '30 dage').click()
    print('PASS read state, bookmarks, export, previous preferences, import', flush=True)


def cases(p):
    p.locator('.mast nav').get_by_role('button', name=re.compile('^Mine sager')).click()
    p.locator('.c-read-case').first.wait_for()
    expect(button(p, 'Hent fra Siden sidst Beta').first).to_be_visible()
    check_axe(p, 'cases')
    p.locator('.c-read-case').first.click()
    panel = p.locator('.c-case-detail')
    expect(panel).to_be_visible()
    case_id = parse_qs(urlsplit(p.url).query)['sag'][0]
    panel.locator('.c-detail-actions button').first.click()
    button(panel, 'Prioritér').click()
    button(panel, 'Sæt på pause').click()
    button(panel, 'Genoptag').click()
    progress = stored(p, TRACKED)['cases'][case_id]
    assert progress['openedRevision'] > 0 and not progress['acknowledgedRevision']
    button(panel, 'Jeg er ajour').click()
    expect(button(panel, 'Færdig for nu')).to_be_visible()
    check_axe(p, 'case detail')
    button(panel, 'Færdig for nu').click()
    assert 'sag' not in parse_qs(urlsplit(p.url).query)
    settings = button(p, 'Indstillinger og mine data')
    settings.click()
    with p.expect_download() as result:
        button(p, 'Eksportér mine sager').click()
    blob = result.value.path().read_bytes()
    item = json.loads(blob)['cases'][case_id]
    assert item['acknowledgedRevision'] > 0 and item['priority'] == 'high'
    p.locator('.c-settings-buttons input[type="file"]').set_input_files({
        'name':'cases.json','mimeType':'application/json','buffer':blob})
    p.get_by_text('Dine sager og læsepositioner er importeret.').wait_for()
    close_dialog(p)
    assert stored(p, TRACKED)['cases'][case_id] == item
    p.locator('.mast nav button').first.click()
    expect(p.locator('.news-row').first).to_be_visible()
    print('PASS cases: follow, open vs acknowledge, pause, export, import', flush=True)


def forms(p):
    button(p,'Åbn menu').click()
    button(p, 'Venteliste og afmelding').click()
    expect(p.locator('#n-signup-email')).to_be_visible()
    button(p, 'Har du allerede en tilmelding?').click()
    expect(button(p, 'Slet min tilmelding')).to_be_disabled()
    close_dialog(p)
    button(p, 'Feedback').click()
    expect(p.locator('#n-feedback-comment')).to_be_visible()
    close_dialog(p)
    p.locator('.daybar button').last.click()
    expect(p.locator('.metrics')).to_be_visible()
    p.get_by_label('Søg medie').fill('Plandata')
    expect(p.locator('.directory')).to_contain_text('Plandata.dk')
    check_axe(p, 'directory')
    close_dialog(p)
    print('PASS forms without submission, source directory',flush=True)


def failures(p):
    before = p.locator('.news-row h2').first.inner_text()
    pattern = '**/atlas/manifest.json*'
    p.route(pattern, lambda r:r.fulfill(status=503,body='unavailable'))
    button(p,'Opdatér nyheder').click()
    p.get_by_text('Udgaven kunne ikke opdateres.',exact=False).wait_for()
    expect(p.locator('.news-row h2').first).to_have_text(before)
    p.unroute(pattern)

    def stale(route):
        res = route.fetch()
        status = res.json()
        status['checkedAt'] = (datetime.now(timezone.utc) - timedelta(hours=2)).strftime('%Y-%m-%dT%H:%M:%SZ')
        route.fulfill(response=res, json=status)

    p.route(pattern, stale)
    button(p, 'Prøv igen').first.click()
    p.get_by_text('Forsinket opdatering.',exact=False).wait_for()
    p.unroute(pattern)
    button(p, 'Prøv igen').first.click()
    p.get_by_text('Forsinket opdatering.',exact=False).wait_for(state='hidden')
    expect(p.locator('.news-row').first).to_be_visible()
    print('PASS simulated outage, retained edition, stale warning, recovery',flush=True)


def original_reader(p):
    # All publisher calls are fulfilled locally. Only an explicit click may issue a request.
    box = p.get_by_label('Find avis eller kommune')
    choice = p.locator('.press-only input')
    choice.check()
    group = p.locator('.press-entry').filter(has=p.locator('.press-load')).first
    if not group.count():
        choice.uncheck()
        return
    outlet = group.locator('h2').inner_text()
    box.fill(outlet)
    article = group.locator('.press-headlines a').first
    url = article.evaluate('a => a.href')
    original = article.text_content()
    delivered = []
    def fixture(route):
        req = route.request
        assert req.method == 'GET' and urlsplit(req.url).netloc == urlsplit(url).netloc
        assert 'referer' not in req.headers and 'cookie' not in req.headers
        delivered.append(req.url)
        return route.fulfill(json=[{'link':url,'title':{'rendered':'Overskriftsprøve &amp; byliv'}}],
                            headers={'access-control-allow-origin':'*'})
    pattern = 'https://' + urlsplit(url).netloc + '/**'
    p.route(pattern, fixture)
    assert not delivered
    group.locator('.press-load').click()
    expect(article).to_contain_text('Overskriftsprøve & byliv')
    assert len(delivered) == 1
    assert not p.evaluate("JSON.stringify(localStorage).includes('Overskriftsprøve')")
    box.fill('Overskriftsprøve')
    expect(p.locator('.press-entry')).to_have_count(1)
    box.fill(outlet)
    group.locator('.press-load').click()
    expect(article).to_have_text(original)
    p.unroute(pattern, fixture)
    p.route(pattern, lambda route: route.fulfill(status=503, headers={'access-control-allow-origin':'*'}), times=1)
    group.locator('.press-load').click()
    expect(group.get_by_role('status')).to_contain_text('kunne ikke levere')
    expect(article).to_have_text(original)
    group.locator('summary').click()
    check_axe(p, 'privat læser')
    def send(text):
        group.locator('input[type=file]').set_input_files({
            'name':'news.xml', 'mimeType':'application/xml', 'buffer':text.encode()})
    send('<!DOCTYPE rss><rss/>')
    expect(group.get_by_role('status')).to_contain_text('kunne ikke læses')
    send('<rss><channel><item><link>https://andre.dk/post</link><title>Uvedkommende</title></item></channel></rss>')
    expect(group.get_by_role('status')).to_contain_text('Ingen overskrifter')
    expect(article).to_have_text(original)
    for xml in (
        f'<rss><channel><item><link>{url}</link><title>Test af avis</title></item></channel></rss>',
        f'<feed xmlns="http://www.w3.org/2005/Atom"><entry><link href="{url}"/><title>Test af avis</title></entry></feed>',
        f'<urlset xmlns:news="urn:news"><url><loc>{url}</loc><news:news><news:title>Test af avis</news:title></news:news></url></urlset>',
    ):
        send(xml)
        expect(article).to_contain_text('Test af avis')
        expect(group).to_contain_text('Fra din fil')
        group.locator('.press-load').click()
        expect(article).to_have_text(original)
    assert len(delivered) == 1
    choice.uncheck()
    box.fill('')
    print('PASS private headlines, search, reset, invalid files, RSS, Atom and news sitemaps', flush=True)


def automatic_reader(p):
    # All publisher calls are fulfilled locally. Exercise a first visit,
    # reopening with a remembered preference, and a subsequent opt-out.
    endpoints = json.loads((ROOT / 'data/private-reader.json').read_text())
    target = {v: k for k, v in endpoints.items()}
    toggle = p.locator('.press-auto input')
    only = p.locator('.press-only input')
    expect(toggle).not_to_be_checked()
    only.check()
    more = p.locator('.press-index .primary')
    while more.count():
        more.click()
    articles = p.locator('.press-entry').evaluate_all("""rows => Object.fromEntries(rows.map(row =>
        [row.dataset.source, [...row.querySelectorAll('.press-headlines a')].map(a=>a.href)]))""")
    wanted = set(articles).intersection(endpoints)
    assert len(wanted) > 12
    failed = sorted(wanted)[-1]
    calls = []

    def fixture(route):
        req = route.request
        sid = target[req.url]
        assert req.method == 'GET' and sid in wanted
        assert 'referer' not in req.headers and 'cookie' not in req.headers
        calls.append(sid)
        headers = {'access-control-allow-origin': '*'}
        if sid == failed and len(calls) <= len(wanted):
            return route.fulfill(status=503, headers=headers)
        return route.fulfill(headers=headers, json=[
            {'link': url, 'title': {'rendered': 'Automatiskprøve ' + str(i)}}
            for i, url in enumerate(reversed(articles[sid]))])

    pattern = re.compile('^(?:' + '|'.join(map(re.escape, target)) + ')$')
    p.route(pattern, fixture)
    only.uncheck()
    assert not calls
    toggle.check()
    expect(p.locator('.press-index')).to_have_attribute('data-pending', '0')
    expect(only).to_be_checked()
    expect(p.locator('.press-entry')).to_have_count(len(articles))
    expect(more).to_have_count(0)
    assert sorted(calls) == sorted(wanted)
    expect(p.locator('.press-progress')).to_contain_text(f'{len(articles)-1} af {len(articles)}')
    problem = p.locator(f'.press-entry[data-source="{failed}"]')
    expect(problem).to_contain_text('Midlertidigt utilgængelig')
    assert problem.locator('.press-headlines a').count() == len(articles[failed])
    expect(p.locator('.press-headlines a[data-origin=publisher]')).to_have_count(
        sum(len(a) for sid,a in articles.items() if sid != failed))
    assert not p.evaluate("JSON.stringify(localStorage).includes('Automatiskprøve')")
    field = p.get_by_label('Find avis eller kommune')
    field.fill('Automatiskprøve')
    expect(p.locator('.press-entry')).to_have_count(len(wanted)-1)
    first = p.locator('.press-entry').first
    sid = first.get_attribute('data-source')
    field.fill('')
    entry = p.locator(f'.press-entry[data-source="{sid}"]')
    entry.locator('.press-load').click()
    expect(entry.locator('a[data-origin=publisher]')).to_have_count(0)
    entry.locator('.press-load').click()
    expect(entry.locator('a[data-origin=publisher]')).to_have_count(len(articles[sid]))
    check_axe(p, 'automatiske overskrifter')
    assert len(calls) == len(wanted)
    p.reload(wait_until='domcontentloaded')
    expect(toggle).to_be_checked()
    expect(p.locator('.press-index')).to_have_attribute('data-pending', '0')
    expect(p.locator('.press-progress')).to_contain_text(f'{len(articles)} af {len(articles)}')
    assert sorted(calls) == sorted(list(wanted)*2)
    toggle.uncheck()
    expect(only).not_to_be_checked()
    expect(p.get_by_text('Automatiskprøve', exact=False)).to_have_count(0)
    p.unroute(pattern, fixture)
    p.reload(wait_until='domcontentloaded')
    expect(toggle).not_to_be_checked()
    p.wait_for_timeout(250)
    print('PASS automatic reader, single opt-in, failures, hide, search, persistence, off', len(wanted), flush=True)



def press_view(p):
    p.locator('.press-open').click()
    expect(p.locator('.headline h1')).to_have_text('Fra medierne')
    expect(p.locator('.press-count')).to_be_visible()
    assert parse_qs(urlsplit(p.url).query) == {'vis': ['medier']}
    assert p.locator('.press-entry').count() > 0
    check_axe(p, 'medier')
    original_reader(p)
    automatic_reader(p)
    if p.locator('.press-index .primary').count():
        p.locator('.press-index .primary').click()
        assert p.locator('.press-entry').count() > 12
    kind = p.get_by_label('Vælg medietype')
    kind.select_option('national')
    assert all(t.startswith('Landsmedie') for t in p.locator('.press-type').all_inner_texts())
    kind.select_option('')
    search = p.get_by_label('Find avis eller kommune')
    search.fill('ingenresultaterqxn')
    expect(p.locator('.press-entry')).to_have_count(0)
    search.fill('')
    assert p.locator('.press-entry a').evaluate_all("""a => a.length > 0 &&
        a.every(e => e.href.startsWith('https://') && e.rel.includes('noreferrer'))""")
    box = p.get_by_role('combobox', name='Søg efter by eller kommune')
    box.fill('Tårnby')
    box.press('Enter')
    expect(p.locator('.headline h1')).to_have_text('Tårnby')
    assert parse_qs(urlsplit(p.url).query) == {'kommune':['0185'], 'vis':['medier']}
    p.reload(wait_until='domcontentloaded')
    expect(p.locator('.press-count')).to_be_visible()
    expect(p.locator('.headline h1')).to_have_text('Tårnby')
    check_axe(p, 'lokalmedier')
    button(p, 'Hele Danmark').click()
    expect(p.locator('.headline h1')).to_have_text('Fra medierne')
    button(p,'Nyheder').click()
    expect(p.locator('.news-row').first).to_be_visible()
    assert 'vis' not in parse_qs(urlsplit(p.url).query)
    print('PASS publisher view, search, local link, reload, return to news', flush=True)


def atlas_controls(p):
    p.locator('.layer-switch').click()
    p.get_by_role('button', name=re.compile('^Fordeling')).click()
    expect(p.locator('.map-key.layer-heat')).to_be_visible()
    p.locator('.layer-switch').click()
    p.get_by_role('button', name=re.compile('^Historier')).click()
    button(p, 'Udforsk tidslinje').click()
    button(p, 'Dagen før').click()
    expect(p.locator('.time-strip output')).to_contain_text('opslag')
    button(p, 'Alle dage').click()
    button(p, 'Udforsk tidslinje').click()
    p.locator('.news-row .article-open').first.click()
    button(p, 'Følg historie').click()
    close_dialog(p)
    button(p, 'Mit Danmark').click()
    expect(p.locator('.headline h1')).to_have_text('Mit Danmark')
    expect(p.locator('.news-row').first).to_be_visible()
    assert len(stored(p, 'ss-tracked')) == 1
    button(p, 'Danmark').click()
    choose(p, 'Læsø', 'Læsø', '0825')
    button(p, 'Hele Danmark').click()
    print('PASS layers, timeline, followed stories and island selection', flush=True)


def mobile(p):
    assert p.locator('.mast nav').evaluate('(n) => n.getBoundingClientRect().bottom <= innerHeight+1')
    p.locator('.sheet-handle').tap()
    expect(p.locator('.ss')).to_have_attribute('data-sheet', 'high')
    p.locator('.sheet-handle').tap()
    expect(p.locator('.ss')).to_have_attribute('data-sheet', 'mid')
    button(p,'Vis kort i fuld skærm').tap()
    expect(button(p,'Luk fuld skærm')).to_be_visible()
    choose(p,'2770 Kastrup','Tårnby','0185',touch=True)
    button(p,'Vis kort').tap()
    button(p,'Vis nyheder').tap()
    button(p,'Vis kort').tap()
    button(p,'Luk fuld skærm').tap()
    expect(p.locator('.headline h1')).to_have_text('Tårnby')
    assert p.evaluate('document.body.scrollWidth <= innerWidth')
    print('PASS touch, fullscreen, drawer, exit',flush=True)


def local_auto_reader(browser, url):
    # A local view must never start the national queue while dk.json is loading.
    # This profile blocks saving just the reader preference.
    p = page(browser, url, 390, 844)
    p.add_init_script("""(() => {
        const original = Storage.prototype.setItem
        Storage.prototype.setItem = function(key, value) {
            if (key === 'ss-auto-headlines-v1') throw new DOMException('blocked', 'SecurityError')
            return original.apply(this, arguments)
        }
    })()""")
    p.goto(url + '?kommune=0167&vis=medier', wait_until='domcontentloaded')
    expect(p.locator('.headline h1')).to_have_text('Hvidovre')
    toggle = p.locator('.press-auto input')
    expect(toggle).not_to_be_checked()
    entry = p.locator('.press-entry[data-source="hvidovrenyt"]')
    if not entry.count():
        p.close()
        return
    endpoint = json.loads((ROOT / 'data/private-reader.json').read_text())['hvidovrenyt']
    article = entry.locator('.press-headlines a').first.get_attribute('href')
    calls = []
    def fixture(route):
        calls.append(route.request.url)
        return route.fulfill(json=[{'link':article, 'title':{'rendered':'Kun i denne fane'}}],
                             headers={'access-control-allow-origin':'*'})
    p.route(endpoint, fixture)
    toggle.check()
    expect(entry).to_contain_text('Kun i denne fane')
    expect(p.locator('.press-automation [role=alert]')).to_be_visible()
    expect(p.locator('.press-index')).to_have_attribute('data-pending', '0')
    p.reload(wait_until='domcontentloaded')
    expect(toggle).not_to_be_checked()
    # Pre-set an explicit preference for a return visit. Other origins
    # and additional publisher requests are still intercepted by page().
    p.evaluate("localStorage['ss-auto-headlines-v1']='true'")
    p.reload(wait_until='domcontentloaded')
    expect(toggle).to_be_checked()
    expect(entry).to_contain_text('Kun i denne fane')
    assert calls == [endpoint, endpoint]
    p.goto(url + '?kommune=9999&vis=medier', wait_until='domcontentloaded')
    expect(p.get_by_text('Kommunen kunne ikke indlæses.', exact=False)).to_be_visible()
    expect(p.locator('.press-index')).to_have_count(0)
    p.goto(url + '?kommune=0167&vis=medier', wait_until='domcontentloaded')
    expect(entry).to_contain_text('Kun i denne fane')
    assert calls == [endpoint, endpoint, endpoint]
    p.evaluate("""() => {
        localStorage.removeItem('ss-auto-headlines-v1')
        window.dispatchEvent(new StorageEvent('storage', {key:'ss-auto-headlines-v1'}))
    }""")
    expect(toggle).not_to_be_checked()
    expect(entry).not_to_contain_text('Kun i denne fane')
    p.close()
    print('PASS local automatic headlines, restricted storage, reload and opt-out', flush=True)



def run():
    expect.set_options(timeout=TIMEOUT)
    with serve() as url, sync_playwright() as pw:
        config = {'executable_path':os.getenv('QA_CHROMIUM')}
        if ONLINE and os.getenv('HTTPS_PROXY'):
            config['proxy']={'server':os.environ['HTTPS_PROXY'],'bypass':'localhost,127.0.0.1'}
        browser = pw.chromium.launch(**config)
        local_auto_reader(browser, url)
        for width, height in [(1440,1000),(390,844),(320,770),(768,1024)]:
            p = page(browser,url,width,height)
            load(p,url)
            check_axe(p, 'home '+str(width))
            if width==1440:
                locations(p)
                filters(p)
                bookmarks(p)
                forms(p)
                cases(p)
                failures(p)
                atlas_controls(p)
                press_view(p)
            if width in (320,390):
                mobile(p)
            p.close()
        browser.close()
    assert not errors, errors
    if os.getenv('QA_STRICT_AXE')=='1':
        assert not violations, violations
    print('Browser checks complete. Automated accessibility findings:',len(violations))


if __name__ == '__main__':
    run()
