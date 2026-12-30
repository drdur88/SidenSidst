import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import { dktime, norm, types, type Place, type pressIndex } from './edition'
import { endpoint, readPublisher, readerCount } from './reader'
import { currentResult, type AutoResult } from './automatic'
import type { useHeadlines } from './useHeadlines'

type Props = {
  groups: ReturnType<typeof pressIndex>
  headlines: ReturnType<typeof useHeadlines>
  places: Place[]
  selected?: Place
  highlight: (areas: string[]) => void
}

type Reading = { labels: Map<string, string>; file: boolean }
type EntryProps = {
  group: Props['groups'][number]
  highlight: Props['highlight']
  reading?: Reading
  automatic?: AutoResult | 'pending'
  hidden: boolean
  restore: () => void
  update: (reading?: Reading) => void
}

function PressEntry({group: {m, items, cached}, highlight, reading, automatic, hidden, restore, update}: EntryProps) {
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [])
  const direct = endpoint(m)
  const waiting = automatic === 'pending'
  const failed = automatic && !waiting && automatic.status !== 'ok'
  const fallback = !waiting && automatic && !hidden && !reading
    ? automatic.status === 'error' ? 'Midlertidigt utilgængelig.' : automatic.status === 'empty' ? 'Ingen aktuelle match.' : ''
    : ''
  const found = items.filter(item => reading?.labels.has(item.url)).length
  const compact = !!automatic && !reading?.file && (found > 0 || hidden)
  const source = reading?.file ? 'Fra din fil' : 'Mediets overskrifter'
  const topics = items.filter(item => item.topic || item.category).length
  const mixed = (found > 0 && found < items.length) || (!found && topics > 0 && topics < items.length)
  const credit = !m.linkFeed || found === items.length ? source : topics ? 'Emner fra Siden sidst' : 'Artikellinks'

  async function load(file?: File) {
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setNotice('')
    const timer = window.setTimeout(() => controller.abort(), 10000)
    try {
      const labels = await readPublisher(m, items, controller.signal, file)
      if (request.current !== controller) return
      if (labels.size) update({labels, file: !!file})
      else setNotice('Ingen overskrifter matcher de viste links lige nu.')
    } catch {
      if (request.current === controller) setNotice(file
        ? 'Filen kunne ikke læses. Vælg mediets XML-fil på højst 2 MB.'
        : 'Mediet kunne ikke levere overskrifter lige nu. Du kan stadig åbne artiklerne.')
    } finally {
      clearTimeout(timer)
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return (
    <article className="press-entry" data-source={m.id} onPointerEnter={() => highlight(m.areas)}
      onPointerLeave={() => highlight([])} onFocus={() => highlight(m.areas)} onBlur={() => highlight([])}>
      <div className="press-byline">
        <div className="press-type">{types[m.type]}{!mixed && ' · ' + credit}{cached && ' · Senest gemte links'}</div>
        {compact && <button className="press-load" type="button"
          aria-label={(hidden ? 'Vis overskrifter fra ' : 'Skjul overskrifter fra ') + m.name}
          onClick={() => hidden ? restore() : update()}>{hidden ? 'Vis' : 'Skjul'}</button>}
      </div>
      <h2>{m.name}</h2>
      <div className="press-headlines">
        {items.map((item, index) => {
          const label = reading?.labels.get(item.url)
          const line = label || item.title || item.topic || item.category
          return (
            <a key={item.url} href={item.url}
              data-origin={label ? (reading?.file ? 'file' : 'publisher') : item.title ? 'publisher' : line ? 'topic' : 'link'} target="_blank" rel="noopener noreferrer">
              <span>
                {mixed && <small className="press-credit">{label ? source : item.topic || item.category ? 'Emne fra Siden sidst' : 'Artikellink'}</small>}
                {!label && item.category && <small>Kategori · </small>}
                {line || ('Artikel ' + (index + 1) + ' hos ' + m.name)}
                {item.author && <small> · {item.author}</small>}
              </span>
              <time dateTime={item.publishedAt}>{dktime(item.publishedAt)}</time>
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          )
        })}
      </div>
      {m.linkFeed && !compact && (
        <div className="press-reader">
          {found > 0 ? (
            <button type="button" className="press-load" onClick={() => {update(); setNotice('')}}>Skjul overskrifter</button>
          ) : waiting ? <span>Henter overskrifter…</span> : (
            <>
              {direct && <button type="button" className="press-load" disabled={busy} onClick={() => load()}
                aria-label={(failed ? 'Prøv igen hos ' : 'Hent overskrifter fra ') + m.name}>
                {busy ? 'Henter…' : failed ? 'Prøv igen' : 'Hent overskrifter'}
              </button>}
              <details>
                <summary>Læs overskrifter fra fil</summary>
                <p>Gem filen fra mediet og vælg den her for at se overskrifter, der matcher artiklerne.
                  Filen læses kun i denne fane.</p>
                <a href={m.linkFeed} target="_blank" rel="noopener noreferrer">Hent XML hos {m.name} <ArrowUpRight size={14} /></a>
                <input type="file" accept=".xml,.rss,.atom,text/xml,application/xml,application/rss+xml,application/atom+xml"
                  disabled={busy} aria-label={'Vælg XML-fil fra ' + m.name} onChange={e => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void load(file)
                  }} />
              </details>
            </>
          )}
          <div role="status" aria-live={automatic ? 'off' : 'polite'}>
            {notice || fallback || (found && (!automatic || mixed) ? found + ' af ' + items.length + ' vist' : '')}
          </div>
        </div>
      )}
    </article>
  )
}

export default function Press({ groups, places, selected, highlight, headlines }: Props) {
  const [query, search] = useState('')
  const [kind, filter] = useState('')
  const {enabled, results, toggle, temporary} = headlines
  const [originals, setOriginals] = useState(enabled)
  const [readings, setReadings] = useState(new Map<string, Reading | null>())
  const [limit, setLimit] = useState(12)
  useEffect(() => {
    setOriginals(enabled)
    setLimit(12)
    setReadings(prev => new Map([...prev].filter(([,v]) => v?.file)))
  }, [enabled])

  const names = new Map(places.map(p => [p.id, p.name]))
  const needle = norm(query.trim())
  const entries = groups.map(group => {
    const { m } = group
    const direct = !!endpoint(m)
    const result = enabled && direct ? currentResult(group, results) : undefined
    const automatic = enabled && direct ? result ?? ('pending' as const) : undefined
    const hidden = readings.get(m.id) === null && !!result?.labels.size
    const reading = readings.get(m.id) || (!hidden && result?.labels.size
      ? {labels: result.labels, file: false} : undefined)
    return {group, direct, automatic, reading, hidden}
  })
  const total = entries.filter(row => row.direct || !row.group.m.linkFeed).length
  const pending = entries.filter(row => row.automatic === 'pending').length
  const ready = entries.filter(({group, direct, reading}) => !group.m.linkFeed ||
    (direct && !reading?.file && group.items.some(item => reading?.labels.has(item.url)))).length
  const filtered = entries.filter(({ group: {m, items}, reading }) =>
    (!kind || (kind === 'local' ? m.type === 'local' || m.type === 'regional' : m.type === kind)) &&
    (!needle || norm([m.name, m.publisher, ...m.areas.map(id => names.get(id)),
      ...items.flatMap(item => [item.topic, item.category, item.title, reading?.labels.get(item.url)])]
      .join(' ')).includes(needle)),
  )
  const available = filtered.filter(({group, direct}) => !group.m.linkFeed || direct)
  const rows = originals && total ? available : filtered
  const showAll = originals && enabled && total > 0
  function save(id: string, value?: Reading | null) {
    setReadings(prev => {
      const next = new Map(prev)
      if (value === undefined) next.delete(id)
      else next.set(id, value)
      return next
    })
  }
  return (
    <section className="press-index" aria-label="Nye artikler hos medierne" data-pending={pending}>
      <div className="press-search">
        <label><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Find avis eller kommune eller søg i emner og overskrifter" placeholder="Emne, avis, by"
            value={query} onChange={e => {search(e.target.value); setLimit(12)}} />
        </label>
        {!selected && (
          <select aria-label="Vælg medietype" value={kind} onChange={e => {filter(e.target.value); setLimit(12)}}>
            <option value="">Alle medier</option>
            <option value="local">Lokale og regionale</option>
            <option value="national">Landsmedier</option>
            <option value="special">Fagmedier</option>
          </select>
        )}
      </div>
      <div className="press-automation">
        <label className="press-auto">
          <input type="checkbox" role="switch" checked={enabled} aria-describedby="press-privacy"
            onChange={e => toggle(e.target.checked)} />
          Vis overskrifter automatisk
        </label>
        {enabled && (
          <div className="press-progress" aria-live="polite" aria-busy={pending > 0}>
            {pending > 0 && <progress max={total} value={total-pending} aria-label="Medier tjekket" />}
            {pending > 0 ? 'Henter · ' + (total-pending) + ' af ' + total + ' medier tjekket'
              : total ? 'Overskrifter fra ' + ready + ' af ' + total + (total === 1 ? ' medie' : ' medier')
              : 'Ingen direkte overskrifter i området lige nu.'}
          </div>
        )}
        <p id="press-privacy">
          {enabled ? 'Valget gælder i denne browser.' : 'Slå til én gang i denne browser.'}
          {' '}Op til {readerCount} medier kontaktes direkte uden cookies og kan se din IP-adresse.
        </p>
        {temporary && <span role="alert">Browseren kunne ikke gemme valget. Det gælder indtil siden genindlæses.</span>}
      </div>
      {total > 0 && <label className="press-only"><input type="checkbox" checked={originals}
        onChange={e => {setOriginals(e.target.checked); setLimit(12)}} />
        Kun medier med direkte overskrifter ({available.length})</label>}
      <div className="press-count" role="status">{rows.length} {rows.length === 1 ? 'medie' : 'medier'} · Nyeste først</div>
      {(showAll ? rows : rows.slice(0, limit)).map(({group, automatic, hidden, reading}) => (
        <PressEntry key={group.m.id + ':' + enabled} group={group} highlight={highlight} reading={reading}
          automatic={automatic} hidden={hidden} restore={() => save(group.m.id)}
          update={value => save(group.m.id, !value && automatic && automatic !== 'pending' &&
            automatic.labels.size ? null : value)} />
      ))}
      {!rows.length && <p className="press-explain">{query || kind || originals
        ? 'Ingen aktuelle links matcher dit valg. Prøv en anden søgning eller fjern et filter.'
        : 'Ingen aktuelle artikellinks her. Du kan stadig besøge medierne i kildelisten.'}</p>}
      {rows.length > 0 && <p className="press-explain">Nogle artikler kræver abonnement. Emner og kategorier er fra Siden sidst.</p>}
      {!showAll && rows.length > limit && <button className="primary" onClick={() => setLimit(limit + 12)}>Vis flere medier</button>}
    </section>
  )
}
