import { safeUrl, normalizeReader } from '../app/lib/feed'
import { DEFAULT_READER, type NewsReader, type NewsArticle, type TopicId } from '../app/lib/news-types'

export type Place = { id: string; name: string; d: string; x: number; y: number; towns: string[] }
type SourceFeed = {
  url: string
  rights: { display: boolean; links: boolean; storageHours: number; machine: boolean }
}
export type DatedLink = { url: string; publishedAt: string; title?: string; author?: string; topic?: string; category?: string }
export type Media = {
  linkFeed?: string
  recent?: DatedLink[]
  id: string
  name: string
  type: string
  publisher: string
  url: string
  areas: string[]
  evidence: string
  checked: string
  reason: string
  feeds?: SourceFeed[]
}
export type Link = {
  url: string
  title: string
  sourceId: string
  publishedAt: string
  dateOnly?: boolean
  author?: string
  expiresAt?: string
  feedUrl?: string
}
export type Story = {
  id: string
  title: string
  places: string[]
  publishedAt: string
  firstSeenAt: string
  links: Link[]
  dateOnly?: boolean
  until?: string
}
export type Feed = {
  mode?: 'links'
  sourceId: string
  url: string
  status: 'ok' | 'cached' | 'error' | 'blocked'
  checkedAt: string
  lastSuccessAt: string | null
  reason: string
  count: number
  expiresAt?: string | null
}
export type Manifest = {
  version: string
  checkedAt: string
  lastSuccessAt: string | null
  startsAt: string
  count: number
  feeds: Feed[]
  regions?: Record<string, number>
}
export type Edition = { manifest: Manifest; stories: Story[]; media: Media[] }
export const types: Record<string, string> = {
  local: 'Lokalt medie',
  regional: 'Regionalt medie',
  national: 'Landsmedie',
  authority: 'Myndighed',
  international: 'Udland',
  special: 'Fagmedie',
}
export const profileKey = 'siden-sidst-feed-v1',
  areaKey = 'siden-sidst-kommuner-v1'
export const day = 86400000
export const norm = (s: string) =>
  s
    .toLocaleLowerCase('da-DK')
    .normalize('NFC')
    .trim()
    .replace(/aa/g, 'å')
    .replace(/ae/g, 'æ')
    .replace(/oe/g, 'ø')

const formats = [false, true].map(
  (dateOnly) =>
    new Intl.DateTimeFormat('da-DK', {
      timeZone: 'Europe/Copenhagen',
      day: 'numeric',
      month: 'short',
      ...(dateOnly ? {} : { hour: '2-digit', minute: '2-digit' }),
    }),
)
export const dktime = (s: string, dateOnly = false) =>
  Number.isFinite(Date.parse(s)) ? formats[dateOnly ? 1 : 0].format(new Date(s)) : 'Ukendt tidspunkt'
export function getStored<T>(key: string, fn: (v: unknown) => T, fallback: T) {
  try {
    return fn(JSON.parse(localStorage.getItem(key) || 'null'))
  } catch {
    return fallback
  }
}
export const getProfile = () => getStored(profileKey, (raw) => normalizeReader(raw, 5000), DEFAULT_READER)
export const toAreas = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v.filter((x) => typeof x === 'string' && /^0\d{3}$/.test(x)))].slice(0, 98)
    : []
export function urlFor(slug: string) {
  const url = new URL(location.pathname, location.origin)
  if (slug) url.searchParams.set('kommune', slug)
  return url
}

export function lookup(places: Place[], query: string) {
  // Match each qualifier in the same municipality. "2770 Kastrup" and
  // "Kastrup, Tårnby" work without assuming that all town names are unique.
  const key = norm(query)
    .replace(/\s+kommune$/, '')
    .replace(/\s+/g, ' ')
  const parts = key.split(/\s*,\s*|(?<=\d{4})\s+|\s+(?=\d{4}$)/).filter(Boolean)
  const score = (m: Place) => {
    if (!parts.length) return 0
    const name = norm(m.name)
    const aliases = m.towns.map(norm)
    return Math.max(
      ...parts.map((q) => {
        if (name === q || m.id === q) return 0
        if (aliases.includes(q)) return 1
        if (name.startsWith(q)) return 2
        if (aliases.some((t) => t.startsWith(q))) return 3
        return name.includes(q) ? 4 : 5
      }),
    )
  }
  return places
    .map((m) => ({ m, s: score(m) }))
    .filter((a) => a.s < 5)
    .sort((a, b) => a.s - b.s || a.m.name.localeCompare(b.m.name, 'da'))
    .map((a) => a.m)
}

export async function jsonFile<T>(name: string, signal?: AbortSignal): Promise<T> {
  // The initial batch uses the same validation below as a manual refresh.
  // Never reuse a previous manifest for a subsequent status check.
  if (typeof window !== 'undefined') {
    const start = (window as Window & { sidenSidstStart?: Map<string, Promise<unknown>> }).sidenSidstStart
    const pending = start?.get(name)
    if (pending) {
      start!.delete(name)
      const value = await pending
      signal?.throwIfAborted()
      if (value !== null) return value as T
    }
  }
  const res = await fetch(import.meta.env.BASE_URL + name, { signal, credentials: 'omit', cache: 'no-cache' })
  if (!res.ok) throw Error('Mangler data')
  return res.json()
}

function validDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 19) === value.slice(0, 19)
  )
}
const validDay = (v: string) => typeof v === 'string' && validDate(v + 'T00:00:00Z')
const text = (v: unknown) => typeof v === 'string' && !!v.trim()
const validCodes = (a: string[]) =>
  Array.isArray(a) && a.every((id) => typeof id === 'string' && /^0\d{3}$/.test(id))
const nonnegative = (n: number) => Number.isSafeInteger(n) && n >= 0
const unique = (ids: string[]) => new Set(ids).size === ids.length
const optionalDateOnly = (flag: unknown) => flag === undefined || typeof flag === 'boolean'

function validateManifest(m: Manifest) {
  if (
    !m ||
    !text(m.version) ||
    !validDate(m.checkedAt) ||
    !validDate(m.startsAt) ||
    !(m.lastSuccessAt === null || validDate(m.lastSuccessAt)) ||
    !nonnegative(m.count) ||
    m.count === 0 ||
    !Array.isArray(m.feeds) ||
    !m.feeds.every(
      (f) =>
        f &&
        text(f.sourceId) &&
        safeUrl(f.url) &&
        ['ok', 'cached', 'blocked', 'error'].includes(f.status) &&
        nonnegative(f.count) &&
        validDate(f.checkedAt) &&
        (f.lastSuccessAt === null || validDate(f.lastSuccessAt)) &&
        (f.expiresAt === null || validDate(f.expiresAt)) &&
        typeof f.reason === 'string',
    ) ||
    !unique(m.feeds.map((f) => f.sourceId + ' ' + f.url))
  )
    throw Error('Ugyldig statusfil')
}

export async function getManifest(signal?: AbortSignal) {
  const manifest = await jsonFile<Manifest>('atlas/manifest.json', signal)
  validateManifest(manifest)
  return manifest
}

function validMedia(m: Media) {
  return (
    m &&
    text(m.id) &&
    text(m.name) &&
    text(m.type) &&
    typeof m.publisher === 'string' &&
    typeof m.reason === 'string' &&
    typeof m.checked === 'string' &&
    safeUrl(m.url) &&
    safeUrl(m.evidence) &&
    validCodes(m.areas) &&
    (m.linkFeed === undefined
      ? m.recent === undefined
      : !m.feeds && safeUrl(m.linkFeed) && new URL(m.linkFeed).origin === new URL(m.url).origin &&
        Array.isArray(m.recent) && m.recent.length <= 3 &&
        m.recent.every((item) => item && validDate(item.publishedAt) && safeUrl(item.url) &&
          new URL(item.url).origin === new URL(m.url).origin && new URL(item.url).pathname.length > 1 &&
          !new URL(item.url).search && !new URL(item.url).hash && item.url !== m.linkFeed &&
          !(item.topic && item.category) &&
          [item.topic, item.category].every(t => t === undefined ||
            (typeof t === 'string' && t.trim().length >= 3 && t.length <= 100 && !/[<>\r\n]/.test(t))) &&
          Object.keys(item).every(k => ['url', 'publishedAt', 'topic', 'category'].includes(k)))) &&
    (m.feeds === undefined ||
      (Array.isArray(m.feeds) &&
        m.feeds.every(
          (f) =>
            f &&
            safeUrl(f.url) &&
            typeof f.rights?.display === 'boolean' &&
            typeof f.rights.links === 'boolean' &&
            typeof f.rights.machine === 'boolean' &&
            Number.isFinite(f.rights.storageHours) &&
            f.rights.storageHours >= 0,
        ) &&
        unique(m.feeds.map((f) => f.url))))
  )
}

function matchingFeed(m: Media, link: Link) {
  if (!safeUrl(link.url)) return undefined
  const article = new URL(link.url)
  const feed = link.feedUrl
    ? m.feeds?.find((f) => f.url === link.feedUrl)
    : m.feeds?.length === 1
      ? m.feeds[0]
      : undefined
  if (!feed || !safeUrl(feed.url) || !article.pathname.slice(1)) return undefined
  const origin = new URL(feed.url).origin
  if (origin === 'https://geoserver.plandata.dk') {
    return m.id === 'plandata' && /^https:\/\/dokument\.plandata\.dk\/20_\d+_\d+\.pdf$/.test(link.url)
      ? feed
      : undefined
  }
  return article.origin === origin ? feed : undefined
}

export async function getEdition(manifest: Manifest, signal?: AbortSignal): Promise<Edition> {
  validateManifest(manifest)
  const suffix =
    '?v=' + encodeURIComponent(manifest.version) + '&checked=' + encodeURIComponent(manifest.checkedAt)
  const [stories, media] = await Promise.all([
    jsonFile<Story[]>('atlas/index.json' + suffix, signal),
    jsonFile<Media[]>('atlas/media.json' + suffix, signal),
  ])
  if (
    !Array.isArray(media) ||
    !Array.isArray(stories) ||
    manifest.count !== stories.length ||
    !media.every(validMedia) ||
    !unique(media.map((m) => m.id))
  )
    throw Error('Inkonsekvent udgave')
  const byId = new Map(media.map((m) => [m.id, m]))
  const reports = new Map(manifest.feeds.map((feed) => [feed.url, feed]))
  for (const m of media) {
    if (!m.linkFeed) continue
    const f = reports.get(m.linkFeed)
    if (!f || f.sourceId !== m.id || f.mode !== 'links' || f.count !== m.recent?.length ||
        m.recent.some(link => !f.lastSuccessAt || Date.parse(link.publishedAt) > Date.parse(f.lastSuccessAt)))
      throw Error('Inkonsekvent medieindeks')
  }
  const validLink = (link: Link) => {
    const m = link && byId.get(link.sourceId)
    const source = m && matchingFeed(m, link)
    const report = source && reports.get(source.url)
    // Reject mixed CDN generations even if the total story count is unchanged.
    return (
      report &&
      report.sourceId === link.sourceId &&
      report.expiresAt === link.expiresAt &&
      text(link.title) &&
      validDate(link.publishedAt) &&
      validDate(link.expiresAt) &&
      (link.author === undefined || text(link.author)) &&
      optionalDateOnly(link.dateOnly)
    )
  }
  if (
    !stories.every(
      (s) =>
        s &&
        text(s.id) &&
        text(s.title) &&
        validCodes(s.places) &&
        validDate(s.firstSeenAt) &&
        validDate(s.publishedAt) &&
        optionalDateOnly(s.dateOnly) &&
        (s.until === undefined || validDay(s.until)) &&
        Array.isArray(s.links) &&
        s.links.length &&
        s.links.every(validLink),
    ) ||
    !unique(stories.map((s) => s.id))
  )
    throw Error('Ugyldig udgave')
  if (manifest.regions) {
    const totals = counts(stories)
    const areas = Object.keys(manifest.regions)
    if (
      areas.length !== 98 ||
      !validCodes(areas) ||
      Object.keys(totals).some((id) => !areas.includes(id)) ||
      areas.some((id) => manifest.regions![id] !== (totals[id] || 0)) ||
      media.some((m) => m.areas.some((id) => !areas.includes(id)))
    )
      throw Error('Inkonsekvent kommunekort')
  }
  return { manifest, stories, media }
}

// A cached feed may still be displayed during a temporary failure. It must
// never count as a functioning newsroom. Recheck both the grant and the clock.
function usableFeed(m: Media, source: SourceFeed, manifest: Manifest, now: number, onlyHealthy = false) {
  const rights = source.rights
  if (
    rights?.display !== true ||
    rights.links !== true ||
    !Number.isFinite(rights.storageHours) ||
    rights.storageHours <= 0
  )
    return false
  const f = manifest.feeds.find((row) => row.sourceId === m.id && row.url === source.url)
  if (
    !f ||
    (f.status !== 'ok' && (onlyHealthy || f.status !== 'cached')) ||
    !validDate(f.lastSuccessAt) ||
    !validDate(f.expiresAt)
  )
    return false
  const last = Date.parse(f.lastSuccessAt)
  return last <= now + 120000 && now < Math.min(Date.parse(f.expiresAt), last + rights.storageHours * 3600000)
}
export function canDisplay(m: Media, manifest: Manifest, now: number) {
  return !!m.feeds?.some((feed) => usableFeed(m, feed, manifest, now))
}
export function datedLinks(m: Media, manifest: Manifest, now: number, onlyHealthy = false) {
  if (!m.linkFeed || !m.recent?.length) return []
  const f = manifest.feeds.find(row => row.mode === 'links' && row.sourceId === m.id && row.url === m.linkFeed)
  if (!f || (f.status !== 'ok' && (onlyHealthy || f.status !== 'cached')) ||
      !validDate(f.lastSuccessAt) || !validDate(f.expiresAt)) return []
  const last = Date.parse(f.lastSuccessAt)
  if (last > now + 120000 || now >= Math.min(last + 6 * 3600000, Date.parse(f.expiresAt))) return []
  return m.recent.filter(item => Date.parse(item.publishedAt) <= now && Date.parse(item.publishedAt) > now - 30 * day)
}

export function pressIndex(edition: Edition, now: number, hidden: string[] = []) {
  const full = new Map<string, DatedLink[]>()
  const byId = new Map(edition.media.map(m => [m.id, m]))
  for (const story of edition.stories) for (const link of story.links) {
    const m = byId.get(link.sourceId)
    if (!m || m.type === 'authority' || !validDate(link.expiresAt) || Date.parse(link.expiresAt) <= now ||
        Date.parse(link.publishedAt) > now || Date.parse(link.publishedAt) <= now - 30 * day) continue
    const grant = matchingFeed(m, link)
    if (!grant || !usableFeed(m, grant, edition.manifest, now)) continue
    const rows = full.get(m.id) || []
    rows.push(link)
    full.set(m.id, rows)
  }
  return edition.media.filter(m => !hidden.includes(m.id)).map(m => ({
    m, items: (full.get(m.id) || datedLinks(m, edition.manifest, now))
      .sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0,3),
    cached: edition.manifest.feeds.some(f => f.sourceId === m.id && f.status === 'cached'),
  })).filter(group => group.items.length > 0)
    .sort((a,b) => Date.parse(b.items[0].publishedAt) - Date.parse(a.items[0].publishedAt) ||
      a.m.name.localeCompare(b.m.name, 'da'))
}

export function activeMedia(m: Media, manifest: Manifest, now = Date.now()) {
  if (m.linkFeed) return datedLinks(m, manifest, now, true).length > 0
  return canDisplay(m, manifest, now) && !!m.feeds?.some((feed) => usableFeed(m, feed, manifest, now, true))
}
export function localMedia(m: Media) {
  return m.type === 'local' || m.type === 'regional'
}
export function stale(m: Manifest, now: number) {
  if (!validDate(m.lastSuccessAt) || !validDate(m.checkedAt)) return true
  const check = now - Date.parse(m.checkedAt),
    success = now - Date.parse(m.lastSuccessAt)
  return (
    !Number.isFinite(now) ||
    check < -120000 ||
    success < -120000 ||
    check > 60 * 60000 ||
    success > 90 * 60000
  )
}

export function category(s: Story, m: Media | undefined): TopicId {
  if (!m || !matchingFeed(m, s.links[0])?.rights.machine)
    return m?.id === 'digitalt-tv' ? 'teknologi' : 'samfund'
  return /klima|vindmølle|solcelle|natur/i.test(s.title)
    ? 'klima'
    : /erhverv|industri|butik/i.test(s.title)
      ? 'erhverv'
      : 'samfund'
}
export function asBookmark(s: Story, m: Media | undefined): NewsArticle {
  const link = s.links[0]
  return {
    id: s.id,
    title: s.title,
    description: '',
    url: link.url,
    sourceName: m?.name || link.sourceId,
    sourceId: link.sourceId,
    topics: [category(s, m)],
    publishedAt: s.publishedAt,
    region: 'danmark',
    scope: s.places.length ? 'local' : 'national',
    imageKey: 'city',
  }
}
export const savedStory = (b: NewsArticle): Story => ({
  id: b.id,
  title: b.title,
  links: [b],
  places: [],
  publishedAt: b.publishedAt,
  firstSeenAt: b.publishedAt,
})
const danishDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Copenhagen',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export type Selection = {
  days: number | 'hearings'
  since: string | null
  kind: string
  unread: boolean
  term: string
  now: number
  profile: NewsReader
  topic: string
  source: string
}
export function filterStories(edition: Edition, f: Selection) {
  const r = f.profile,
    pref = r.preferences
  const hidden = new Set(r.hidden),
    read = new Set(r.read),
    muted = new Set(pref.hiddenSources)
  const term = norm(f.term),
    blockedWords = pref.mutedWords.map(norm).filter(Boolean)
  const byId = new Map(
    edition.media
      .filter((m) => {
        if (muted.has(m.id) || (f.source && f.source !== m.id)) return false
        if (
          (f.kind === 'authority' && m.type !== 'authority') ||
          (f.kind === 'press' && m.type === 'authority') ||
          (f.kind === 'local' && !localMedia(m))
        )
          return false
        return canDisplay(m, edition.manifest, f.now)
      })
      .map((m) => [m.id, m]),
  )
  const since = f.since ? Date.parse(f.since) : null
  // Plandata provides a calendar date, with no hour. Include the last Danish day.
  const hearingDay = f.days === 'hearings' ? danishDay.format(f.now) : null
  const cutoff = typeof f.days === 'number' && f.days > 0 ? f.now - f.days * day : null
  const result: Story[] = []
  for (const s of edition.stories) {
    if (hidden.has(s.id) || (f.unread && read.has(s.id))) continue
    if (hearingDay && (!s.until || !validDay(s.until) || s.until < hearingDay)) continue
    // A second source may add a link, but must never restart the "since" clock.
    if (!f.days && since !== null && Date.parse(s.firstSeenAt) <= since) continue
    const links = s.links.filter((link) => {
      if (hearingDay && link.sourceId !== 'plandata') return false
      const m = byId.get(link.sourceId)
      if (!m || !validDate(link.expiresAt) || Date.parse(link.expiresAt) <= f.now) return false
      const feed = matchingFeed(m, link)
      if (!feed || !usableFeed(m, feed, edition.manifest, f.now)) return false
      const published = Date.parse(link.publishedAt)
      if (published > f.now || (cutoff !== null && published < cutoff)) return false
      if (!term && !blockedWords.length) return true
      const haystack = norm(link.title + ' ' + m.name)
      return (!term || haystack.includes(term)) && !blockedWords.some((word) => haystack.includes(word))
    })
    if (!links.length) continue
    // A hidden or expired lead source cannot supply the visible headline or time.
    const { title, publishedAt, dateOnly } = links[0]
    const item = { ...s, links, title, publishedAt, dateOnly }
    const topic = category(item, byId.get(links[0].sourceId))
    if ((!f.topic || topic === f.topic) && pref.topics.includes(topic)) result.push(item)
  }
  return result.sort((a, b) => {
    if (hearingDay && a.until && b.until && a.until !== b.until) return a.until < b.until ? -1 : 1
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  })
}
export function counts(stories: Story[]) {
  const counts: Record<string, number> = {}
  for (const s of stories) for (const id of new Set(s.places)) counts[id] = (counts[id] || 0) + 1
  return counts
}
export function aggregate(places: Place[], stories: Story[], zoom: number, active?: Media[]) {
  const buckets: { x: number; y: number; ids: string[]; items: Set<string> }[] = []
  const per = new Map<string, Set<string>>()
  for (const s of active ?? stories) {
    for (const id of 'areas' in s ? s.areas : s.places) {
      if (!per.has(id)) per.set(id, new Set())
      per.get(id)!.add(s.id)
    }
  }
  for (const p of places) {
    const items = per.get(p.id)
    if (!items?.size) continue
    const next = { x: p.x, y: p.y, ids: [p.id], items }
    for (let i = 0; i < buckets.length;) {
      const b = buckets[i]
      if (
        Math.hypot(next.x - b.x, next.y - b.y) * zoom <
        radius(next.items.size) + radius(b.items.size) + 6
      ) {
        const n = next.ids.length,
          j = b.ids.length
        next.x = (next.x * n + b.x * j) / (n + j)
        next.y = (next.y * n + b.y * j) / (n + j)
        next.ids.push(...b.ids)
        for (const k of b.items) next.items.add(k)
        buckets.splice(i, 1)
        i = 0
      } else i++
    }
    buckets.push(next)
  }
  return buckets
}
export const radius = (n: number) => Math.min(34, 8.5 * Math.sqrt(n))
