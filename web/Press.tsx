import { useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import { dktime, norm, types, type Place, type pressIndex } from './edition'

type Props = {
  groups: ReturnType<typeof pressIndex>
  places: Place[]
  selected?: Place
  highlight: (areas: string[]) => void
}

export default function Press({ groups, places, selected, highlight }: Props) {
  const [query, search] = useState('')
  const [kind, filter] = useState('')
  const [limit, setLimit] = useState(12)
  const names = new Map(places.map(p => [p.id, p.name]))
  const needle = norm(query.trim())
  const rows = groups.filter(({ m }) =>
    (!kind || (kind === 'local' ? m.type === 'local' || m.type === 'regional' : m.type === kind)) &&
    (!needle || norm([m.name, m.publisher, ...m.areas.map(id => names.get(id))].join(' ')).includes(needle)),
  )
  return (
    <section className="press-index" aria-label="Nye artikler hos medierne">
      <div className="press-search">
        <label><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Find avis eller kommune" placeholder="Avis eller by"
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
        Vælg et tidspunkt eller en overskrift for at læse hos mediet. Nogle artikler kræver abonnement.
      </p>
      <div className="press-count" role="status">{rows.length} {rows.length === 1 ? 'medie' : 'medier'} · Nyeste først</div>
      {rows.slice(0, limit).map(({m, items, cached}) => (
        <article className="press-entry" key={m.id} onPointerEnter={() => highlight(m.areas)}
          onPointerLeave={() => highlight([])} onFocus={() => highlight(m.areas)} onBlur={() => highlight([])}>
          <div className="press-type">{types[m.type]}{cached && ' · Senest gemte links'}</div>
          <h2>{m.name}</h2>
          <div className={m.linkFeed ? 'press-times' : 'press-headlines'}>
            {items.map((item, index) => (
              <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer"
                aria-label={item.title ? undefined : dktime(item.publishedAt) + ' · ' + m.name + ' · Artikel ' + (index + 1)}>
                {item.title && <span>{item.title}{item.author && <small> · {item.author}</small>}</span>}
                <time dateTime={item.publishedAt}>{dktime(item.publishedAt)}</time>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            ))}
          </div>
        </article>
      ))}
      {!rows.length && <p className="press-explain">{query || kind
        ? 'Ingen aktuelle links matcher dit valg. Prøv en anden søgning.'
        : 'Ingen aktuelle artikellinks her. Du kan stadig besøge medierne i kildelisten.'}</p>}
      {rows.length > limit && <button className="primary" onClick={() => setLimit(limit + 12)}>Vis flere medier</button>}
    </section>
  )
}
