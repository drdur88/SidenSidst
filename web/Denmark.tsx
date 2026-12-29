import { useState, useRef, useMemo, useEffect } from 'react'
import {
  Plus,
  Minus,
  Maximize2,
  Minimize2,
  LocateFixed,
  Layers3,
  Search,
  X,
  ChevronDown,
  List,
  ArrowLeft,
} from 'lucide-react'
import {
  aggregate,
  counts,
  lookup,
  norm,
  radius,
  localMedia,
  activeMedia,
  type Edition,
  type Story,
  type Place,
} from './edition'

export type Camera = { x: number; y: number; k: number }
export const home: Camera = { x: 320, y: 330, k: 1 }
const cities: Record<string, [number, number]> = {
  Aalborg: [25, -7],
  Aarhus: [22, 8],
  Herning: [-18, -20],
  Odense: [0, 30],
  København: [13, -31],
  Esbjerg: [-14, 31],
  Bornholm: [0, 47],
  Hjørring: [-52, -5],
  Næstved: [0, 28],
  Vejle: [-4, -26],
  Sønderborg: [4, 33],
  Viborg: [9, -26],
}
type Props = {
  places: Place[]
  items: Story[]
  edition?: Edition
  selected?: Place
  choose: (p?: Place) => void
  camera: Camera
  setCamera: (v: Camera) => void
  onSources: () => void
  full: boolean
  setFull: (value: boolean) => void
  drawer: boolean
  setDrawer: (v: boolean) => void
  mediaLayer: boolean
  setMediaLayer: (v: boolean) => void
}
export default function Denmark({
  places,
  items,
  edition,
  selected,
  choose,
  camera,
  setCamera,
  onSources,
  full,
  setFull,
  drawer,
  setDrawer,
  mediaLayer,
  setMediaLayer,
}: Props) {
  const [query, setQuery] = useState(''),
    [search, setSearch] = useState(false),
    [hover, setHover] = useState(''),
    [focused, setFocused] = useState(0)
  const box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; orig: Camera; move: boolean } | null>(null)
  const matches = useMemo(() => lookup(places, query), [places, query])
  const byId = new Map(places.map((p) => [p.id, p]))
  const active = edition?.media.filter((m) => localMedia(m) && activeMedia(m, edition.manifest)) || []
  const localCount = (id: string) => active.filter((m) => m.areas.includes(id)).length
  const bad = new Set(
    edition?.media
      .filter(
        (m) => localMedia(m) && edition.manifest.feeds.some((f) => f.sourceId === m.id && f.status !== 'ok'),
      )
      .flatMap((m) => m.areas),
  )
  const total = counts(items)
  const value = (p: Place) => (mediaLayer ? localCount(p.id) : total[p.id] || 0)
  const describe = (p: Place) => {
    const n = value(p)
    return n
      ? mediaLayer
        ? n + (n === 1 ? ' aktivt medie' : ' aktive medier')
        : n + (n === 1 ? ' historie' : ' historier')
      : bad.has(p.id)
        ? 'Midlertidig fejl'
        : localCount(p.id)
          ? 'Ingen nye historier'
          : 'Mangler lokal dækning'
  }
  const { k, x, y } = camera
  const narrow = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches
  const factor = narrow && !full ? 1.58 : 1
  const bubbles = aggregate(places, items, k / factor, mediaLayer ? active : undefined)
  const hot = byId.get(hover)
  const planLayer =
    items.some((s) => s.places.length) &&
    items.every((s) => !s.places.length || s.links.every((l) => l.sourceId === 'plandata'))
  const title = mediaLayer ? 'Aktive medier' : planLayer ? 'Lokalplaner' : 'Historier'
  function change(next: Camera) {
    const k = Math.max(1, Math.min(15, next.k))
    setCamera(
      k === 1 ? home : { k, x: Math.max(0, Math.min(640, next.x)), y: Math.max(0, Math.min(660, next.y)) },
    )
  }
  function pick(p?: Place) {
    setSearch(false)
    setQuery('')
    setHover('')
    choose(p)
    if (full) setDrawer(true)
  }
  function focusResult(i: number) {
    setFocused(i)
    document.getElementById('opt' + i)?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setSearch(false)
    }
    window.addEventListener('pointerdown', off)
    return () => window.removeEventListener('pointerdown', off)
  }, [])
  function key(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setSearch(false)
      e.stopPropagation()
    }
    if (e.key === 'Enter' && matches[focused]) {
      e.preventDefault()
      pick(matches[focused])
      input.current?.blur()
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      setSearch(true)
      focusResult(Math.max(0, Math.min(matches.length - 1, focused + (e.key === 'ArrowDown' ? 1 : -1))))
    }
  }
  const at = (p: Place) => !drag.current?.move && pick(p)
  return (
    <section className={'atlas-map' + (full ? ' is-full' : '')} aria-label="Danmarkskort">
      <div className="map-tools">
        <div
          ref={box}
          className="town-box"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setSearch(false)
          }}
        >
          <div className="town-input">
            <Search size={19} />
            <input
              ref={input}
              role="combobox"
              aria-label="Søg efter by eller kommune"
              autoComplete="off"
              placeholder={selected ? selected.name + ' Kommune' : 'Søg by eller kommune'}
              value={query}
              aria-expanded={search}
              aria-controls="town-options"
              aria-activedescendant={search && matches[focused] ? 'opt' + focused : undefined}
              onFocus={() => setSearch(true)}
              onClick={() => setSearch(true)}
              onKeyDown={key}
              onChange={(e) => {
                setQuery(e.target.value)
                setFocused(0)
                setSearch(true)
              }}
            />
            {query || selected ? (
              <button aria-label="Vis hele Danmark" onClick={() => pick()}>
                <X size={18} />
              </button>
            ) : (
              <button
                aria-label="Kommuneliste"
                title="Kommuneliste"
                onClick={() => {
                  if (!search) input.current?.focus()
                  setSearch(!search)
                }}
              >
                <List size={19} />
              </button>
            )}
          </div>
          {search && (
            <div className="town-scroll" role="listbox" id="town-options" aria-label="Kommuner">
              {matches.length === 0 && <p>Ingen match. Prøv et kommunenavn.</p>}
              {matches.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  id={'opt' + i}
                  aria-selected={focused === i}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(p)}
                >
                  <b>
                    {p.name}
                    {query && norm(p.name) !== norm(query) && p.towns.some((t) => norm(t) === norm(query))
                      ? ' · ' + p.towns.find((t) => norm(t) === norm(query))
                      : ''}
                  </b>
                  <small>{describe(p)}</small>
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className="map-icon"
          aria-label={full ? 'Luk fuld skærm' : 'Vis kort i fuld skærm'}
          onClick={() => {
            setFull(!full)
            setDrawer(false)
          }}
        >
          {full ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
        </button>
      </div>
      <div className="canvas">
        <svg
          viewBox="-20 -15 680 690"
          ref={svg}
          aria-label="Kommuner og geografisk placerede historier. Brug søgefeltets liste for tastaturbetjening."
          role="img"
          className={'geography' + (k > 1 ? ' zoomed' : '')}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY, orig: camera, move: false }
          }}
          onPointerMove={(e) => {
            const d = drag.current,
              unit = svg.current?.getScreenCTM()?.a || 1
            if (!d || !e.buttons || d.orig.k <= 1) return
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
              d.move = true
              e.currentTarget.setPointerCapture(e.pointerId)
              change({
                k,
                x: d.orig.x - (e.clientX - d.x) / (unit * k),
                y: d.orig.y - (e.clientY - d.y) / (unit * k),
              })
            }
          }}
          onPointerUp={() => {
            window.setTimeout(() => {
              drag.current = null
            }, 90)
          }}
          onPointerLeave={() => setHover('')}
        >
          <defs>
            <pattern id="gaps" x="0" y="0" width="7" height="7" patternUnits="userSpaceOnUse">
              <rect width="7" height="7" fill="#fcfbf2" />
              <circle cx="2" cy="2" r=".65" fill="#d0d5c9" />
            </pattern>
            <pattern
              id="outage"
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="5" height="5" fill="#faf7ea" />
              <path stroke="#b28558" d="M0 0V5" />
            </pattern>
          </defs>
          <g transform={`translate(320,330) scale(${k}) translate(${-x},${-y})`}>
            <g className="sea-txt">
              <text x="390" y="214">
                Kattegat
              </text>
              <text x="-10" y="363" transform="rotate(-77 -10 363)">
                Nordsøen
              </text>
              <text x="560" y="514">
                Østersøen
              </text>
            </g>
            <rect
              x="536"
              y="542"
              width="94"
              height="108"
              rx="4"
              fill="none"
              stroke="#90b5b6"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="4 3"
            />
            {places.map((p) => (
              <path
                key={p.id}
                data-id={p.id}
                className={'zone' + (selected?.id === p.id ? ' chosen' : '')}
                fill={
                  value(p)
                    ? '#b1d5bc'
                    : bad.has(p.id)
                      ? 'url(#outage)'
                      : localCount(p.id)
                        ? '#e5ecdc'
                        : 'url(#gaps)'
                }
                d={p.d}
                vectorEffect="non-scaling-stroke"
                fillRule="evenodd"
                onPointerEnter={() => setHover(p.id)}
                onPointerLeave={() => setHover('')}
                onClick={() => at(p)}
              >
                <title>
                  {p.name} · {describe(p)}
                </title>
              </path>
            ))}
            {places.map((p) => {
              const pos = cities[p.name],
                active = p.id === selected?.id
              if (
                (!pos && !active && k < 4) ||
                (narrow &&
                  !full &&
                  k === 1 &&
                  !['København', 'Aalborg', 'Odense', 'Aarhus', 'Bornholm', 'Esbjerg'].includes(p.name))
              )
                return null
              const [dx, dy] = k > 1 || !pos ? [0, 23] : pos
              const size = (narrow && !full ? 22 : 14) / k
              const marker = bubbles.find((b) => b.ids.includes(p.id)),
                space = marker ? radius(marker.items.size) * factor : 0
              const yy =
                k === 1 && p.id === '0101'
                  ? 359
                  : k === 1 && p.id === '0400'
                    ? 638
                    : p.y + (dy > 0 ? Math.max(dy, space + size * k + 4) : Math.min(dy, -space - 6)) / k
              const xx = p.id === '0101' && k === 1 ? 555 : p.x + dx / k
              // Avoid partial labels at the edge of a zoomed viewport.
              if (
                !active &&
                k > 1 &&
                (Math.abs(xx - x) * k + p.name.length * size * k * 0.31 > 324 || Math.abs(yy - y) * k > 312)
              )
                return null
              if (
                !active &&
                p.id !== '0101' &&
                p.id !== '0400' &&
                bubbles.some(
                  (b) =>
                    Math.abs(b.x - xx) * k <
                      radius(b.items.size) * factor + p.name.length * size * k * 0.27 &&
                    Math.abs(b.y - yy + size * 0.35) * k < radius(b.items.size) * factor + size * k * 0.55,
                )
              )
                return null
              return (
                <g className="place-label" key={p.id} style={{ fontSize: size }}>
                  {!marker && (
                    <circle cx={p.x} cy={p.y} r={3.5 / k} fill="#265846" stroke="white" strokeWidth={1 / k} />
                  )}
                  <text x={xx} y={yy} strokeWidth={4 / k}>
                    {p.name}
                  </text>
                </g>
              )
            })}
            {bubbles.map((b) => {
              const n = b.items.size,
                unit = factor / k,
                p = byId.get(b.ids[0])!,
                r = radius(n)
              return (
                <g
                  key={b.ids.join('-')}
                  className="map-bubble"
                  transform={`translate(${b.x},${b.y}) scale(${unit})`}
                  onPointerEnter={() => setHover(b.ids.length === 1 ? p.id : '')}
                  onPointerLeave={() => setHover('')}
                  onClick={() => {
                    if (drag.current?.move) return
                    if (b.ids.length === 1) pick(p)
                    else if (k < 15) change({ x: b.x, y: b.y, k: k * 2.35 })
                    else {
                      setQuery('')
                      input.current?.focus()
                    }
                  }}
                >
                  <title>
                    {b.ids.map((id) => byId.get(id)?.name).join(', ')} · {n}{' '}
                    {n !== 1
                      ? title.toLowerCase()
                      : mediaLayer
                        ? 'aktivt medie'
                        : planLayer
                          ? 'lokalplan'
                          : 'historie'}
                  </title>
                  <circle r={r + 4} className="halo" />
                  <circle r={r} className="core" />
                  <text dominantBaseline="central" textAnchor="middle" fontSize={n === 1 ? 12 : 14}>
                    {n}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
      </div>
      {hot && (
        <div className="map-hover">
          {hot.name} · {describe(hot)}
        </div>
      )}
      <div className="zoom">
        <button aria-label="Zoom ind" onClick={() => change({ x, y, k: k * 1.6 })} disabled={k === 15}>
          <Plus size={19} />
        </button>
        <button aria-label="Zoom ud" onClick={() => change({ x, y, k: k / 1.6 })} disabled={k === 1}>
          <Minus size={19} />
        </button>
        <button aria-label="Nulstil kortudsnit" onClick={() => setCamera(home)}>
          <LocateFixed size={18} />
        </button>
      </div>
      <div className="map-key">
        <button
          className="layer-switch"
          aria-label={mediaLayer ? 'Lokale medier, skift kortlag' : 'Nyheder, skift kortlag'}
          aria-pressed={mediaLayer}
          onClick={() => setMediaLayer(!mediaLayer)}
        >
          <Layers3 size={16} /> {mediaLayer ? 'Lokale medier' : 'Nyheder'} <ChevronDown size={15} />
        </button>
        <button className="key-explain" onClick={onSources}>
          <span className="key-dot" />
          {mediaLayer ? 'Aktive medier' : planLayer ? 'Lokalplaner' : 'Unikke historier'}{' '}
          <span className="key-hatch" />
          Manglende dækning
        </button>
      </div>
      <div className="credit">
        <a
          href="https://github.com/drdur88/SidenSidst/blob/main/docs/map.md"
          target="_blank"
          rel="noreferrer"
        >
          DAGI 2014 · tilpasset
        </a>{' '}
        ·{' '}
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>
      </div>
      {full && !drawer && (
        <button className="reveal" onClick={() => setDrawer(true)}>
          <ArrowLeft size={17} /> Vis nyheder
        </button>
      )}
    </section>
  )
}
