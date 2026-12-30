import endpoints from '../data/private-reader.json'
import type { DatedLink, Media } from './edition'

export const readerCount = Object.keys(endpoints).length

// The reader needs a single publisher choice or a saved opt-in. Never
// follow links from a response or send the list of articles to a publisher.
export function endpoint(m: Media): string | undefined {
  if (!m.linkFeed || !Object.hasOwn(endpoints, m.id)) return
  const url = new URL(endpoints[m.id as keyof typeof endpoints])
  if (url.protocol === 'https:' && !url.username && !url.password &&
      url.origin === new URL(m.linkFeed).origin && url.origin === new URL(m.url).origin) return url.href
}

const maxSize = 2 * 1024 * 1024
const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–',
  rdquo: '”', ldquo: '“', rsquo: '’', lsquo: '‘', aelig: 'æ', oslash: 'ø', aring: 'å',
  AElig: 'Æ', Oslash: 'Ø', Aring: 'Å',
}
function plainTitle(value: string) {
  if (value.length > 1500) return ''
  // WordPress may return emphasis and styling wrappers. Discard these as
  // strings. Never interpret markup or set innerHTML, even for local files.
  const text = value.replace(/<\/?(?:strong|em|span)(?:\s[^<>]*)?>/gi, '').replace(/<br\s*\/?>/gi, ' ')
  const title = text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (s, key: string) => {
    if (!key.startsWith('#')) return Object.hasOwn(entities, key) ? entities[key] : s
    const code = Number(key.slice(1).replace(/^x/i, '0x'))
    return (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)) ? String.fromCodePoint(code) : ''
  }).replace(/\s+/g, ' ').trim()
  return /[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(title) || title.length > 280 ? '' : title
}

function identity(raw: string) {
  if (raw.length > 1000) return
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password) return
    for (const [k,v] of url.searchParams) {
      if (!/^(utm_.*|fbclid|gclid|pk_kwd|pk_campaign|pk_source|pk_medium)$/i.test(k) &&
          !(k.toLowerCase() === 'ref' && v.toLowerCase() === 'rss')) return
    }
    return url.origin + url.pathname.replace(/%[a-f0-9]{2}/gi, code => code.toUpperCase())
  } catch { return }
}

export function matchHeadlines(text: string, articles: DatedLink[]) {
  if (text.length > maxSize) throw Error('size')
  const known = new Map(articles.map(a => [identity(a.url), a.url]))
  const matches = new Map<string, string>()
  function add(raw: unknown, title: unknown) {
    if (typeof raw !== 'string' || typeof title !== 'string') return
    const key = identity(raw.trim())
    const url = key && known.get(key)
    const label = plainTitle(title)
    if (url && label && !matches.has(url)) matches.set(url, label)
  }
  if (text.trimStart().startsWith('[')) {
    const rows = JSON.parse(text)
    if (!Array.isArray(rows) || rows.length > 100) throw Error('posts')
    for (const post of rows) add(post?.link, post?.title?.rendered)
  } else {
    if (/<!\s*(doctype|entity)|<\?xml-stylesheet|\0/i.test(text)) throw Error('unsafe XML')
    const doc = new DOMParser().parseFromString(text, 'application/xml')
    const root = doc.documentElement.localName
    if (doc.getElementsByTagNameNS('*', 'parsererror').length || !['rss', 'feed', 'urlset'].includes(root))
      throw Error('XML')
    const kind = root === 'urlset' ? 'url' : root === 'feed' ? 'entry' : 'item'
    const nodes = doc.getElementsByTagNameNS('*', kind)
    if (nodes.length > 5000) throw Error('entries')
    for (const entry of nodes) {
      const fields = Array.from(entry.children)
      if (kind === 'url') {
        const news = fields.find(f => f.localName === 'news')
        add(fields.find(f => f.localName === 'loc')?.textContent,
          news?.getElementsByTagNameNS('*', 'title')[0]?.textContent)
      } else {
        const field = fields.find(f => f.localName === 'link' && (kind === 'item'
          ? !f.hasAttribute('href') : ['alternate', null].includes(f.getAttribute('rel'))))
        const title = fields.find(f => f.localName === 'title')
        if (!title?.childElementCount)
          add(kind === 'item' ? field?.textContent : field?.getAttribute('href'), title?.textContent)
      }
    }
  }
  return matches
}

export async function readPublisher(m: Media, items: DatedLink[], signal: AbortSignal, file?: File) {
  if (file) {
    if (file.size > maxSize) throw Error('size')
    return matchHeadlines(await file.text(), items)
  }
  const url = endpoint(m)
  if (!url) throw Error('unapproved')
  const response = await fetch(url, { signal, mode: 'cors', redirect: 'error', credentials: 'omit',
    referrerPolicy: 'no-referrer', cache: 'no-store' })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxSize)
    throw Error('response')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0, text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxSize) throw Error('size')
      text += decoder.decode(value, {stream:true})
    }
    return matchHeadlines(text + decoder.decode(), items)
  } finally { await reader.cancel() }
}
