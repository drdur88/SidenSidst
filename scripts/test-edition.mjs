// Offline checks against the actual Pages modules, with no external requests.
// --snapshot additionally verifies a local run of scripts/atlas.py.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(path.join(project, 'package.json'))
const { build } = require('esbuild')
const compiled = await build({
  stdin: {
    contents: "export * from './web/edition.ts'; export * from './web/reader.ts'; export * from './web/automatic.ts'; export * from './app/lib/feed.ts';",
    resolveDir: project,
    sourcefile: 'edition-test-entry.ts',
    loader: 'ts',
  },
  define: { 'import.meta.env.BASE_URL': '"/SidenSidst/"' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  write: false,
  logLevel: 'silent',
})
const api = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
)
const file = (name) => JSON.parse(readFileSync(path.join(project, 'public', name), 'utf8'))
const places = file('dk.json')
const now = Date.parse('2026-12-29T12:00:00Z')
const stamp = (minutes = 0) => new Date(now + minutes * 60000).toISOString()
const source = (i) => {
  const url = 'https://source-' + i + '.example/'
  return {
    id: 'source-' + i,
    name: 'Avis ' + i,
    publisher: 'Forlaget',
    url,
    type: i === 49 ? 'local' : 'national',
    areas: i === 49 ? ['0185'] : [],
    reason: 'Test',
    evidence: url + 'terms',
    checked: '2026-12-29',
    feeds: [{ url: url + 'rss', rights: { display: true, links: true, machine: true, storageHours: 1 } }],
  }
}
function link(i, n = 0) {
  const m = source(i)
  return {
    sourceId: m.id,
    feedUrl: m.feeds[0].url,
    url: m.url + 'a/' + n,
    title: 'Nyhed ' + n,
    publishedAt: stamp(-30),
    expiresAt: stamp(60),
  }
}
function edition() {
  const media = Array.from({ length: 50 }, (_, i) => source(i))
  const stories = Array.from({ length: 260 }, (_, i) => {
    const outlet = i === 230 ? 49 : i % 49
    const l = link(outlet, i)
    return {
      id: String(i),
      title: l.title,
      links: [l],
      publishedAt: l.publishedAt,
      firstSeenAt: stamp(-20),
      places: outlet === 49 ? ['0185'] : [],
    }
  })
  const feeds = media.map((m) => ({
    sourceId: m.id,
    url: m.feeds[0].url,
    status: 'ok',
    checkedAt: stamp(),
    lastSuccessAt: stamp(),
    count: stories.filter((s) => s.links[0].sourceId === m.id).length,
    reason: '',
    expiresAt: stamp(60),
  }))
  const manifest = {
    count: stories.length,
    version: 'v1',
    checkedAt: stamp(),
    lastSuccessAt: stamp(),
    startsAt: stamp(-30),
    feeds,
  }
  return { manifest, stories, media }
}
function select(e, options = {}) {
  return api.filterStories(e, {
    days: 1,
    since: null,
    kind: '',
    unread: false,
    term: '',
    now,
    profile: api.normalizeReader(null),
    topic: '',
    source: '',
    ...options,
  })
}
async function load(e) {
  const before = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    const pathname = new URL(url, 'https://reader.example').pathname
    assert.equal(options.credentials, 'omit')
    assert.match(pathname, /^\/SidenSidst\/atlas\/(manifest|index|media)\.json$/)
    return Response.json(
      pathname.endsWith('manifest.json') ? e.manifest : pathname.endsWith('index.json') ? e.stories : e.media,
    )
  }
  try {
    return await api.getEdition(await api.getManifest())
  } finally {
    globalThis.fetch = before
  }
}

test('98 municipalities, Danish spellings, postal codes and ambiguous town names', () => {
  const ids = (query) => api.lookup(places, query).map((p) => p.id)
  assert.equal(new Set(ids('')).size, 98)
  for (const key of ['Kastrup', '2770', '2770 Kastrup', 'Kastrup, Tårnby', 'Tårnby Kommune', 'Taarnby'])
    assert.equal(ids(key)[0], '0185', key)
  assert.deepEqual(ids('2770 Hvidovre'), [])
  assert.equal(ids('Hvidovre')[0], '0167')
  assert.equal(ids('Aarhus')[0], '0751')
  assert.equal(ids('Århus')[0], '0751')
  assert.equal(ids('Rønne')[0], '0400')
  assert.deepEqual(new Set(ids('Nykøbing')), new Set(['0306', '0376', '0773']))
  assert.deepEqual(new Set(ids('Amager')), new Set(['0101', '0155', '0185']))
  assert.deepEqual(api.toAreas(['0185', '0185', 185, 'x', '2770', '0167']), ['0185', '0167'])
})
test('50 titles and 260 stories retain a small paper after 230 national stories', async () => {
  const e = await load(edition())
  assert.equal(select(e).length, 260)
  assert.equal(select(e, { kind: 'local' })[0].id, '230')
  assert.equal(select(e, { source: 'source-49' }).length, 1)
  assert.equal(api.counts(select(e))['0185'], 1)
  const hiddenSources = e.media.slice(0, 49).map((m) => m.id)
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const persisted = JSON.stringify({ version: 1, preferences: { hiddenSources }, lastVisit: stamp(-20) })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => (key === api.profileKey ? persisted : null) },
  })
  try {
    const profile = api.getProfile()
    assert.equal(profile.lastVisit, stamp(-20))
    assert.deepEqual(
      select(e, { profile }).map((s) => s.id),
      ['230'],
    )
    profile.read = ['230']
    assert.equal(select(e, { profile, unread: true }).length, 0)
    profile.hidden = ['230']
    assert.equal(select(e, { profile }).length, 0)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  }
})
test('one story across sources and municipalities stays one in a combined marker', () => {
  const e = edition()
  const s = e.stories[0]
  s.places = ['0185', '0167', '0185']
  s.links.push({ ...link(1), title: 'Ny vinkling', publishedAt: stamp(-2) }, link(2))
  e.stories = [s]
  const profile = api.normalizeReader({ preferences: { hiddenSources: ['source-0'] } })
  const stories = select(e, { profile })
  assert.equal(stories.length, 1)
  assert.equal(stories[0].links.length, 2)
  assert.equal(stories[0].title, 'Ny vinkling')
  assert.equal(stories[0].publishedAt, stamp(-2))
  assert.equal(s.title, 'Nyhed 0')
  assert.equal(select(e, { since: stamp(-20), days: 0 }).length, 0)
  assert.equal(select(e, { since: stamp(-21), days: 0 }).length, 1)
  assert.deepEqual(api.counts(stories), { '0185': 1, '0167': 1 })
  assert.deepEqual(
    api.aggregate(places, stories, 1).map((b) => b.items.size),
    [1],
  )
  assert.equal(api.aggregate(places, stories, 15).length, 2)
  assert.equal(api.aggregate(places, stories, 1, []).length, 0)
})
test('cached links can remain temporarily visible while active coverage stops', () => {
  const e = edition()
  const m = e.media[49],
    feed = e.manifest.feeds[49]
  const old = Date.now
  try {
    Date.now = () => now
    assert.equal(api.activeMedia(m, e.manifest), true)
    feed.status = 'cached'
    assert.equal(api.activeMedia(m, e.manifest), false)
    assert.equal(select(e, { kind: 'local' }).length, 1)
    assert.equal(api.canDisplay(m, e.manifest, now + 3600000), false)
    assert.equal(select(e, { kind: 'local', now: now + 3600000 }).length, 0)
    feed.status = 'blocked'
    assert.equal(select(e, { kind: 'local' }).length, 0)
    feed.status = 'ok'
    m.feeds[0].rights.links = false
    assert.equal(api.activeMedia(m, e.manifest), false)
    assert.equal(select(e, { kind: 'local' }).length, 0)
    m.feeds.push({ url: m.url + 'rss2', rights: source(49).feeds[0].rights })
    e.manifest.feeds.push({ ...feed, url: m.url + 'rss2' })
    assert.equal(api.activeMedia(m, e.manifest), true)
    assert.equal(select(e, { kind: 'local' }).length, 0, 'A second feed must not re-enable a blocked link')
  } finally {
    Date.now = old
  }
})
test('open hearings include older plans, in deadline order, until Danish midnight', async () => {
  const m = { ...source(0), id: 'plandata', type: 'authority' }
  const feed = m.feeds[0]
  feed.url = 'https://geoserver.plandata.dk/geoserver/wfs?typeNames=pdk:theme_pdk_lokalplan_forslag'
  feed.rights.storageHours = 24
  const expiresAt = stamp(24 * 60)
  const hearing = (id, age, until) => {
    const publishedAt = stamp(-age * 24 * 60)
    const item = {
      ...link(0),
      sourceId: m.id,
      url: 'https://dokument.plandata.dk/20_' + id + '_1.pdf',
      feedUrl: feed.url,
      publishedAt,
      expiresAt,
    }
    return { id, title: item.title, firstSeenAt: publishedAt, publishedAt, places: ['0185'], links: [item], until }
  }
  const stories = [
    hearing('1', 1, '2027-01-03'),
    hearing('2', 75, '2026-12-29'),
    hearing('3', 10, '2026-12-28'),
    hearing('4', 10, undefined),
    hearing('5', -1, '2027-01-05'),
  ]
  const manifest = edition().manifest
  manifest.feeds = [{ ...manifest.feeds[0], url: feed.url, sourceId: m.id, expiresAt, count: stories.length }]
  manifest.count = stories.length
  const e = await load({ media: [m], stories, manifest })
  const hearings = (options = {}) => select(e, { days: 'hearings', since: stamp(-1), ...options })
  assert.deepEqual(hearings().map((s) => s.id), ['2', '1'])
  assert.equal(api.counts(hearings())['0185'], 2)
  assert.equal(select(e, { days: 30 }).some((s) => s.id === '2'), false)
  assert.equal(hearings({ now: Date.parse('2026-12-29T22:59:59Z') }).length, 2)
  assert.equal(hearings({ now: Date.parse('2026-12-29T23:00:00Z') }).length, 1)
  assert.equal(hearings({ now: Date.parse(expiresAt) }).length, 0)
  assert.equal(hearings({ kind: 'press' }).length, 0)
  assert.equal(hearings({ profile: api.normalizeReader({ preferences: { hiddenSources: [m.id] } }) }).length, 0)
})
test('delays, missing successes, bad dates and clock skew are visible', () => {
  const m = edition().manifest
  assert.equal(api.stale(m, now), false)
  for (const changes of [
    { checkedAt: stamp(-61) },
    { lastSuccessAt: stamp(-91) },
    { lastSuccessAt: null },
    { lastSuccessAt: 'bad' },
    { checkedAt: stamp(4) },
  ]) {
    assert.equal(api.stale({ ...m, ...changes }, now), true)
  }
  assert.equal(api.dktime('bad'), 'Ukendt tidspunkt')
  assert.equal(api.dktime('2026-12-28T23:00:00Z', true), api.dktime('2026-12-29T12:00:00Z', true))
})
test('invalid or inconsistent editions fail before replacing data', async () => {
  const bad = [
    (e) => e.manifest.count++,
    (e) => {
      e.manifest.count = 0
      e.stories = []
    },
    (e) => (e.manifest.regions = { '0185': 0 }),
    (e) => (e.manifest.feeds[0].expiresAt = stamp(90)),
    (e) => (e.manifest.lastSuccessAt = 'bad'),
    (e) => (e.media[0].url = 'javascript:alert(1)'),
    (e) => (e.media[0].id = e.media[1].id),
    (e) => (e.stories[0].id = e.stories[1].id),
    (e) => (e.stories[0].firstSeenAt = 'bad'),
    (e) => (e.stories[0].links[0].url = 'https://external.example/other'),
    (e) => (e.stories[0].links[0].publishedAt = '2026-02-31T12:00:00Z'),
    (e) => (e.stories[0].links[0].title = {}),
    (e) => delete e.stories[0].links[0].expiresAt,
  ]
  for (const damage of bad) {
    const e = edition()
    damage(e)
    await assert.rejects(load(e), /Ugyldig|Inkonsekvent/)
  }
})
function publisherEdition() {
  const e = edition()
  const url = 'https://reader.example/'
  const m = { ...source(52), id: 'publisher', url, linkFeed: url + 'feed',
    recent: [{ url: url + 'one', publishedAt: stamp(-10) }] }
  delete m.feeds
  e.media.push(m)
  e.manifest.feeds.push({ sourceId: m.id, url: m.linkFeed, mode: 'links', status: 'ok',
    checkedAt: stamp(), lastSuccessAt: stamp(), expiresAt: stamp(360), count: 1, reason: '' })
  return e
}

test('link-only publishers are searchable separately and never turn into attributed headlines', async () => {
  const e = await load(publisherEdition())
  const m = e.media.at(-1), f = e.manifest.feeds.at(-1)
  assert.equal(api.activeMedia(m, e.manifest, now), true)
  assert.equal(api.canDisplay(m, e.manifest, now), false)
  assert.equal(api.pressIndex(e, now)[0].m.id, m.id)
  assert.equal(api.pressIndex(e, now)[0].items[0].title, undefined)
  assert.ok(!api.pressIndex(e, now, [m.id]).some(g => g.m.id === m.id))
  assert.ok(!select(e).some(s => s.links.some(l => l.sourceId === m.id)))
  f.status = 'cached'
  assert.equal(api.activeMedia(m, e.manifest, now), false)
  assert.equal(api.datedLinks(m, e.manifest, now).length, 1)
  assert.equal(api.datedLinks(m, e.manifest, now+360*60000).length, 0)
  f.status = 'blocked'
  assert.deepEqual(api.datedLinks(m, e.manifest, now), [])
})

test('links must match the source, format, clock and report in the same edition', async () => {
  for (const bad of [
    (m) => m.recent[0].url = 'https://offsite.example/post',
    (m) => m.recent[0].title = 'Not a licensed headline',
    (m) => m.recent[0].topic = '<a>something</a>',
    (m) => m.recent[0].category = 'x'.repeat(101),
    (m) => Object.assign(m.recent[0], {topic:'One', category:'Two'}),
    (m) => m.recent[0].publishedAt = stamp(40),
    (m) => m.recent = [],
    (m) => m.recent[0].url += '?key=value',
    (m) => m.linkFeed = 'https://different.example/feed',
  ]) {
    const e = publisherEdition()
    bad(e.media.at(-1))
    await assert.rejects(load(e), /Ugyldig|Inkonsekvent/)
  }
})

if (process.argv.includes('--snapshot')) {
  test('locally generated manifest, feed grants, national index and municipal files agree', async () => {
    const e = await load({
      manifest: file('atlas/manifest.json'),
      media: file('atlas/media.json'),
      stories: file('atlas/index.json'),
    })
    const visible = select(e, { days: 0, now: Date.parse(e.manifest.checkedAt) })
    assert.equal(visible.length, e.stories.length)
    const groups = api.pressIndex(e, Date.parse(e.manifest.checkedAt))
    for (const {m,items} of groups) {
      assert(items.length > 0 && items.length <= 3)
      if (m.linkFeed) {
        assert(items.every(row => ['publishedAt,url', 'publishedAt,topic,url', 'category,publishedAt,url'].includes(Object.keys(row).sort().join())))
        assert(items.every(row => new URL(row.url).origin === new URL(m.url).origin))
      }
    }
    const counts = api.counts(visible)
    for (const { id } of places) {
      assert.equal(counts[id] || 0, e.manifest.regions[id], id)
      assert.deepEqual(
        file('atlas/' + id + '.json'),
        e.stories.filter((s) => s.places.includes(id)),
      )
    }
  })
}

test('topics and categories are navigational labels, never attributed headlines', async () => {
  for (const key of ['topic', 'category']) {
    const e = publisherEdition()
    e.media.at(-1).recent[0][key] = 'Lokal idræt'
    const loaded = await load(e)
    const item = api.pressIndex(loaded, now)[0].items[0]
    assert.equal(item[key], 'Lokal idræt')
    assert.equal(item.title, undefined)
  }
})

test('the private reader accepts only the configured publisher and exact known URLs', () => {
  const root = 'https://hvidovrenyt.dk/'
  const outlet = {id:'hvidovrenyt', linkFeed:root + 'feed/', url:root}
  assert.equal(new URL(api.endpoint(outlet)).origin, new URL(root).origin)
  for (const change of [{id:'unknown'}, {id:'__proto__'}, {url:'https://example.dk/'},
    {linkFeed:'https://example.dk/feed'}, {linkFeed:undefined}]) {
    assert.equal(api.endpoint({...outlet, ...change}), undefined)
  }
  const stories = [{url: root + 'en'}, {url: root + 'to'}]
  const payload = (link, rendered) => ({link, title:{rendered}})
  const rows = [
    payload(root + 'to?utm_source=a#b', '<strong>By</strong> &amp; &#xF8;'),
    payload(root + 'en?other=1', 'Ugyldig'),
    payload('https://example.dk/en', 'Andet medie'),
    payload(root + 'en', '<img src="offsite">'),
    payload(root + 'en', 'En <span class="lead">&#230;rlig</span> titel'),
    payload(root + 'to', 'Duplicate'),
  ]
  assert.deepEqual([...api.matchHeadlines(JSON.stringify(rows),stories)],
    [[root + 'to', 'By & ø'],[root + 'en','En ærlig titel']])
  for (const invalid of ['<!DOCTYPE nope>', '<!ENTITY x SYSTEM "x">', 'x'.repeat(2097153)]) {
    assert.throws(() => api.matchHeadlines(invalid, stories), /unsafe XML|size/)
  }
})

const readerGroups = () => {
  const endpoints = file('../data/private-reader.json')
  const feeds = file('../data/link-feeds.json')
  return Object.entries(endpoints).map(([id, address]) => {
    const url = new URL(address).origin
    return {m: {id, url, linkFeed: feeds[id]}, items: [{url:url + '/' + id, publishedAt:stamp()}]}
  })
}

test('automatic reading covers the allowlist once, at most four requests, one per host', async () => {
  const groups = readerGroups()
  const controller = new AbortController()
  const active = new Set(), seen = [], completed = new Map()
  let max = 0, repeated = false
  async function read(m, items) {
    const host = new URL(m.url).host
    if (active.has(host)) repeated = true
    active.add(host)
    seen.push(m.id)
    max = Math.max(max, active.size)
    await new Promise(resolve => setTimeout(resolve, 3))
    active.delete(host)
    if (m === groups[0].m) throw Error('publisher failed')
    if (m === groups[1].m) return new Map()
    return new Map([[items[0].url, 'Blå himmel']])
  }
  const bad = {m: {...groups[0].m, id:'unknown'}, items: groups[0].items}
  const run = () => api.collectHeadlines([...groups, groups[0], bad], completed, controller.signal,
    (id,v) => completed.set(id, v), read)
  await run()
  assert.equal(repeated, false)
  assert.equal(max, 4)
  assert.deepEqual(seen.sort(), groups.map(g => g.m.id).sort())
  assert.equal(completed.get(groups[0].m.id).status, 'error')
  assert.equal(completed.get(groups[1].m.id).status, 'empty')
  assert.equal(completed.get(groups[2].m.id).status, 'ok')
  await run()
  assert.equal(seen.length, groups.length)
  groups[2].items[0].url += '/new'
  assert.equal(api.currentResult(groups[2], completed), undefined)
  await run()
  assert.equal(seen.length, groups.length + 1)
  assert.equal(seen.at(-1), groups[2].m.id)
  completed.get(groups[0].m.id).completed -= 901000
  await run()
  assert.equal(seen.length, groups.length + 2)
  assert.equal(seen.at(-1), groups[0].m.id)
})

test('turning automation off aborts the queue and discards late answers', async () => {
  const controller = new AbortController()
  const requests = [], writes = []
  const running = api.collectHeadlines(readerGroups(), new Map(), controller.signal, id => writes.push(id),
    (_m, _items, signal) => new Promise(resolve => {
      requests.push(signal)
      signal.addEventListener('abort', () => resolve(new Map([['test', 'late']])))
    }))
  controller.abort()
  await running
  assert.equal(requests.length, 4)
  assert(requests.every(signal => signal.aborted))
  assert.deepEqual(writes, [])
})
