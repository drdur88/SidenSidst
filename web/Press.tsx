import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import { dktime, norm, types, type Place, type pressIndex } from './edition'
import { endpoint, readPublisher } from './reader'

type Props = {
  groups: ReturnType<typeof pressIndex>
  places: Place[]
  selected?: Place
  highlight: (areas: string[]) => void
}

type Reading = { labels: Map<string, string>; file: boolean }
type EntryProps = {
  group: Props['groups'][number]
  highlight: Props['highlight']
  reading?: Reading
  update: (reading?: Reading) => void
}

function PressEntry({group: {m, items, cached}, highlight, reading, update}: EntryProps) {
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [])
  const direct = endpoint(m)
  const found = items.filter(item => reading?.labels.has(item.url)).length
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
    <article className="press-entry" onPointerEnter={() => highlight(m.areas)}
      onPointerLeave={() => highlight([])} onFocus={() => highlight(m.areas)} onBlur={() => highlight([])}>
      <div className="press-type">{types[m.type]}{!mixed && ' · ' + credit}{cached && ' · Senest gemte links'}</div>
      <h2>{m.name}</h2>
      <div className="press-headlines">
        {items.map((item, index) => {
          const label = reading?.labels.get(item.url)
          const line = label || item.title || item.topic || item.category
          return (
            <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer">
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
      {m.linkFeed && (
        <div className="press-reader">
          {found > 0 ? (
            <button type="button" className="press-load" onClick={() => {update(); setNotice('')}}>Skjul overskrifter</button>
          ) : (
            <>
              {direct && <button type="button" className="press-load" disabled={busy} onClick={() => load()}
                aria-label={'Hent overskrifter fra ' + m.name}>{busy ? 'Henter…' : 'Hent overskrifter'}</button>}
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
          <div role="status">{notice || (found ? found + ' af ' + items.length + ' vist' : '')}</div>
        </div>
      )}
    </article>
  )
}

export default function Press({ groups, places, selected, highlight }: Props) {
  const [query, search] = useState('')
  const [kind, filter] = useState('')
  const [originals, setOriginals] = useState(false)
  const [readings, setReadings] = useState(new Map<string, Reading>())
  const [limit, setLimit] = useState(12)
  const names = new Map(places.map(p => [p.id, p.name]))
  const needle = norm(query.trim())
  const filtered = groups.filter(({ m, items }) =>
    (!kind || (kind === 'local' ? m.type === 'local' || m.type === 'regional' : m.type === kind)) &&
    (!needle || norm([m.name, m.publisher, ...m.areas.map(id => names.get(id)),
      ...items.flatMap(item => [item.topic, item.category, item.title, readings.get(m.id)?.labels.get(item.url)])]
      .join(' ')).includes(needle)),
  )
  const available = filtered.filter(({m}) => !m.linkFeed || endpoint(m))
  const rows = originals ? available : filtered
  return (
    <section className="press-index" aria-label="Nye artikler hos medierne">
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
      <p className="press-explain">
        Vælg “Hent overskrifter” for at læse direkte fra mediet. Emneordene er vores egne.
        Nogle artikler kræver abonnement.
      </p>
      <label className="press-only"><input type="checkbox" checked={originals}
        onChange={e => {setOriginals(e.target.checked); setLimit(12)}} />
        Kun medier med direkte overskrifter ({available.length})</label>
      <div className="press-count" role="status">{rows.length} {rows.length === 1 ? 'medie' : 'medier'} · Nyeste først</div>
      {rows.slice(0, limit).map(group => (
        <PressEntry key={group.m.id} group={group} highlight={highlight} reading={readings.get(group.m.id)}
          update={reading => setReadings(prev => {
            const next = new Map(prev)
            if (reading) next.set(group.m.id, reading)
            else next.delete(group.m.id)
            return next
          })} />
      ))}
      {!rows.length && <p className="press-explain">{query || kind || originals
        ? 'Ingen aktuelle links matcher dit valg. Prøv en anden søgning eller fjern et filter.'
        : 'Ingen aktuelle artikellinks her. Du kan stadig besøge medierne i kildelisten.'}</p>}
      {rows.length > limit && <button className="primary" onClick={() => setLimit(limit + 12)}>Vis flere medier</button>}
    </section>
  )
}
