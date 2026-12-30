import type { pressIndex } from './edition'
import { endpoint, readPublisher } from './reader'

export type Group = ReturnType<typeof pressIndex>[number]
export type AutoResult = {
  key: string
  completed: number
  status: 'ok' | 'empty' | 'error'
  labels: Map<string, string>
}

// A new article, publisher endpoint or publication date invalidates this outlet only.
export function articleKey({ m, items }: Group) {
  return JSON.stringify([m.id, endpoint(m), ...items.map(item => [item.url, item.publishedAt])])
}

export function currentResult(group: Group, results: Map<string, AutoResult>) {
  const value = results.get(group.m.id)
  return value && value.key === articleKey(group) ? value : undefined
}

export async function collectHeadlines(groups: Group[], results: Map<string, AutoResult>,
  signal: AbortSignal, publish: (id: string, value: AutoResult) => void,
  read = readPublisher) {
  const work: {group: Group; host: string}[] = []
  const seen = new Set<string>()
  for (const group of groups) {
    const url = endpoint(group.m)
    if (!url || seen.has(url) || !group.items.length) continue
    seen.add(url)
    const previous = currentResult(group, results)
    // The Pages manifest is checked regularly. Reuse matches for the same
    // articles and let temporary failures cool down before checking again.
    if (previous && Date.now() - previous.completed < (previous.status === 'ok' ? 3600000 : 900000)) continue
    work.push({ group, host: new URL(url).hostname })
  }
  const active = new Set<string>()
  async function worker() {
    while (!signal.aborted) {
      const index = work.findIndex(job => !active.has(job.host))
      if (index < 0) return
      const [{group, host}] = work.splice(index, 1)
      active.add(host)
      const controller = new AbortController()
      const abort = () => controller.abort()
      signal.addEventListener('abort', abort, { once: true })
      const timer = setTimeout(abort, 12000)
      let labels = new Map<string, string>()
      let status: AutoResult['status'] = 'error'
      try {
        labels = await read(group.m, group.items, controller.signal)
        status = labels.size ? 'ok' : 'empty'
      } catch {
        // The public topic and the direct article link remain available.
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        active.delete(host)
      }
      if (!signal.aborted) {
        publish(group.m.id, {key: articleKey(group), completed: Date.now(), status, labels})
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, work.length) }, worker))
}
