import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { safeUrl } from '../app/lib/feed'
import { activeMedia, dktime, types, norm, type Edition, type Place, type Media } from './edition'

export function Out({ href, children }: { href: string; children: React.ReactNode }) {
  return safeUrl(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={14} />
    </a>
  ) : (
    <span>{children}</span>
  )
}
export function Credit() {
  return (
    <p className="source-note">
      Lokalplaner fra Plan- og Landdistriktsstyrelsen,{' '}
      <Out href="https://www.plandata.dk/webservices">Plandata.dk</Out>. Udvalgte felter og bearbejdede
      overskrifter under <Out href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>.
    </p>
  )
}
export default function Directory({
  edition,
  places,
  selected,
}: {
  edition: Edition
  places: Place[]
  selected?: Place
}) {
  const { media, manifest } = edition
  const [release, setRelease] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    setRelease('')
    fetch(import.meta.env.BASE_URL + 'release.json', {
      credentials: 'omit',
      cache: 'no-cache',
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((v) => {
        if (
          !ctrl.signal.aborted &&
          v?.version === manifest.version &&
          typeof v.builtAt === 'string' &&
          Date.parse(v.builtAt) >= Date.parse(manifest.checkedAt)
        )
          setRelease(dktime(v.builtAt))
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [manifest.version, manifest.checkedAt])
  const [q, setQ] = useState(''),
    [type, setType] = useState(''),
    [area, setArea] = useState(selected?.id || ''),
    [state, setState] = useState(''),
    [limit, setLimit] = useState(25)
  const integrated = media.filter((m) => m.linkFeed || m.feeds?.some((f) => f.rights.display && f.rights.links))
  const good = (m: Media) => activeMedia(m, manifest)
  const issues = (m: Media) =>
    manifest.feeds.some((f) => f.sourceId === m.id && f.status !== 'ok') ||
    (integrated.includes(m) && !good(m))
  const live = media.filter(good),
    covered = new Set(live.filter((m) => m.type === 'local').flatMap((m) => m.areas))
  const rows = media
    .filter(
      (m) =>
        (!type || m.type === type) &&
        (!area || m.areas.includes(area)) &&
        (!q || norm(m.name + ' ' + m.publisher).includes(norm(q))) &&
        (!state || (state === 'active' ? good(m) : state === 'error' ? issues(m) : !integrated.includes(m))),
    )
    .sort((a, b) => Number(good(b)) - Number(good(a)) || a.name.localeCompare(b.name, 'da'))
  const names = new Map(places.map((p) => [p.id, p.name]))
  return (
    <div className="directory">
      <div className="metrics">
        {[
          [media.length, 'Titler og kilder'],
          [integrated.length, 'Tilsluttet'],
          [live.length, 'I drift'],
          [media.filter(issues).length, 'Med fejl'],
          [covered.size + '/98', 'Lokaludgaver'],
        ].map(([n, label]) => (
          <div key={label}>
            <b>{n}</b>
            {label}
          </div>
        ))}
      </div>
      <p>
        {live.filter(m => m.type === 'local').length} lokale titler eller udgaver leverer aktuelle data.
        Flere udgaver kan have samme redaktion. Et automatisk opdateret artikellink tæller med her.
        Et fast link til en forside tæller kun i kataloget.
      </p>
      <p>
        Seneste datakørsel {dktime(manifest.checkedAt)}.
        {release && ' Klargjort til udgivelse ' + release + '.'}{' '}
        <Out href="https://github.com/drdur88/SidenSidst/blob/main/docs/sources.md">Grundlag og mangler</Out>{' '}
        ·{' '}
        <Out href={new URL(import.meta.env.BASE_URL + 'atlas/health.json', location.origin).href}>
          Driftsstatus
        </Out>
      </p>
      <Credit />
      <details>
        <summary>Kommunernes dækning</summary>
        {places.map((p) => {
          const titles = media.filter((m) => m.areas.includes(p.id) && m.type === 'local')
          return (
            <button
              key={p.id}
              onClick={(e) => {
                setArea(p.id)
                setType('')
                setQ('')
                setState('')
                e.currentTarget.closest('details')?.removeAttribute('open')
              }}
            >
              {p.name} · {titles.filter(good).length} aktive af {titles.length} lokale{' '}
              <ChevronRight size={14} />
            </button>
          )
        })}
      </details>
      <div className="directory-filters">
        <input
          aria-label="Søg medie"
          value={q}
          placeholder="Søg medie eller udgiver"
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Mediets dækningsområde" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">Alle områder</option>
          {[...places]
            .sort((a, b) => a.name.localeCompare(b.name, 'da'))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
        <select aria-label="Kildetype" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Alle kildetyper</option>
          {Object.entries(types).map(([v, n]) => (
            <option key={v} value={v}>
              {n} ({media.filter((m) => m.type === v).length})
            </option>
          ))}
        </select>
        <select aria-label="Kildestatus" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">Alle statusser</option>
          <option value="active">I drift</option>
          <option value="error">Med fejl</option>
          <option value="catalog">Kun i kataloget</option>
        </select>
      </div>
      <p role="status">
        {rows.length} resultater {area ? ' · Uden landsdækkende kilder' : ''}
      </p>
      {rows.slice(0, limit).map((m) => (
        <details key={m.id}>
          <summary>
            <span className={'src-state' + (good(m) ? ' ok' : '')}>
              {good(m) ? 'I drift' : issues(m) ? 'Midlertidig fejl' : 'Katalog'}
            </span>
            {m.name}
          </summary>
          <p>
            {types[m.type] || m.type} · {m.publisher} · {m.checked}
          </p>
          <p>
            {m.areas
              .map((id) => names.get(id))
              .filter(Boolean)
              .join(', ')}
          </p>
          <p>{m.reason}</p>
          <p>
            <Out href={m.url}>Besøg mediet</Out> · <Out href={m.evidence}>Grundlag</Out>
          </p>
          {manifest.feeds
            .filter((f) => f.sourceId === m.id)
            .map((f, i) => (
              <p key={i}>
                {f.mode === 'links' ? 'Artikelindeks' : 'Feed ' + (i + 1)} · {f.count} {f.mode === 'links' ? 'links' : 'indlæg'} ·{' '}
                {f.status === 'ok' ? 'Kontrolleret' : f.status === 'cached' ? 'Gemt kopi' : 'Utilgængeligt'}{' '}
                {f.checkedAt && dktime(f.checkedAt)} {f.reason}{' '}
                {f.lastSuccessAt && ' · Senest hentet ' + dktime(f.lastSuccessAt)}
              </p>
            ))}
        </details>
      ))}
      {rows.length > limit && (
        <button className="more" onClick={() => setLimit(limit + 25)}>
          Vis flere medier
        </button>
      )}
    </div>
  )
}
