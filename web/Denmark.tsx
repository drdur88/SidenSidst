import { useState, useRef, useMemo, useEffect, useLayoutEffect } from 'react'
import {
  Plus,
  Minus,
  Maximize2,
  Minimize2,
  Crosshair,
  Scan,
  Layers3,
  Search,
  X,
  ChevronDown,
  List,
  ArrowLeft,
  Check,
  Info,
  MapPin,
  LoaderCircle,
} from 'lucide-react'
import {
  aggregate,
  counts,
  lookup,
  norm,
  localMedia,
  activeMedia,
  type Edition,
  type Story,
  type Place,
} from './edition'
import { locate } from './geography'
import './map.css'

export type Camera = { x: number; y: number; k: number }
export const home: Camera = { x: 320, y: 330, k: 1 }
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
  followed?: string[]
  highlight?: string[]
}

const layers = {
  count: ['Historier', 'Antal unikke historier. Zoom ind for at dele en gruppe.'],
  heat: ['Fordeling', 'Antal pr. kommune i dit udvalg. Flere kilder kan give flere historier.'],
  following: ['Mine kommuner', 'Kun de kommuner, du følger, er fremhævet.'],
  media: ['Mediedækning', 'Lokale og regionale medier med aktuelle artikellinks eller overskrifter. Forsidelinks tæller ikke.'],
}
type Layer = keyof typeof layers
const levels = ['1', '2–4', '5–9', '10+']
const anchors = [
  'København',
  'Aarhus',
  'Aalborg',
  'Odense',
  'Bornholm',
  'Esbjerg',
  'Herning',
  'Sønderborg',
  'Frederikshavn',
  'Næstved',
  'Viborg',
  'Thisted',
  'Vejle',
  'Helsingør',
  'Svendborg',
  'Randers',
  'Holstebro',
  'Roskilde',
  'Kolding',
  'Silkeborg',
  'Hjørring',
]
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
function bound({ x, y, k }: Camera): Camera {
  return k <= 1 ? home : { x: clamp(x, 0, 640), y: clamp(y, 0, 660), k: Math.min(k, 24) }
}
type Point = { x: number; y: number }
type Rect = Point & { w: number; h: number }
type Marks = ReturnType<typeof aggregate>
const markSize = (n: number, compact: boolean) =>
  (compact ? 10 : 12) + Math.min(Math.sqrt(n) * (compact ? 1.3 : 1.8), compact ? 6 : 10)

// Collisions depend on the actual marker size, not the geographical area of the
// municipality. Combine nearest neighbours first. Union handles multi-area news.
function cluster(marks: Marks, scale: number, compact: boolean) {
  const out: Marks = []
  for (const mark of marks) {
    let m = mark
    for (;;) {
      let partner = -1,
        nearest = Infinity
      const gap = compact ? 10 : 24
      for (let i = 0; i < out.length; i++) {
        const b = out[i]
        // Bornholm occupies a separate, artificial inset on the map.
        if (m.ids[0] === '0400' || b.ids[0] === '0400') continue
        const distance = Math.hypot(m.x - b.x, m.y - b.y) * scale
        const min = markSize(m.items.size, compact) + markSize(b.items.size, compact) + gap
        if (distance < min && distance < nearest) {
          partner = i
          nearest = distance
        }
      }
      if (partner < 0) break
      const b = out.splice(partner, 1)[0]
      const t = b.ids.length / (m.ids.length + b.ids.length)
      m = {
        x: m.x + (b.x - m.x) * t,
        y: m.y + (b.y - m.y) * t,
        ids: [...m.ids, ...b.ids],
        items: new Set([...m.items, ...b.items]),
      }
    }
    out.push(m)
  }
  return out
}

// Declutter in screen pixels so text stays readable at any zoom. Never label the
// centre of a cluster with a city name. The anchor belongs to the municipality.
function labelsFor(
  places: Place[],
  marks: Marks,
  cam: Camera,
  width: number,
  height: number,
  scale: number,
  compact: boolean,
  selected?: Place,
) {
  const pos = (p: Point) => ({
    x: (p.x - cam.x) * scale + width / 2,
    y: (p.y - cam.y) * scale + height / 2,
  })
  const occupied: Rect[] = marks.map((m) => {
    const r = markSize(m.items.size, compact) + 2
    return { ...pos(m), w: r, h: r }
  })
  occupied.push({ x: width - 32, y: 83, w: 29, h: 95 })
  occupied.push({ x: compact ? 59 : 140, y: height - 3, w: compact ? 59 : 140, h: 28 })
  const ordered = places
    .map((p) => ({
      p,
      priority: p.id === selected?.id ? -1 : anchors.includes(p.name) ? anchors.indexOf(p.name) : 99,
    }))
    .sort((a, b) => a.priority - b.priority)
  const result = []
  for (const { p, priority } of ordered) {
    if (priority >= (cam.k >= 2.5 ? 100 : cam.k >= 1.4 ? 21 : compact ? 6 : 13)) break
    const a = pos(p)
    if (a.x < 0 || a.x > width || a.y < 0 || a.y > height) continue
    const major = priority < 6
    const font = (compact ? 11 : 12) + (major ? (compact ? 1 : 2) : 0)
    const w = p.name.length * font * 0.31 + 4
    const h = font * 0.58 + 2
    const mark = marks.find(
      (m) =>
        m.ids.includes(p.id) &&
        Math.hypot(m.x - p.x, m.y - p.y) * scale < markSize(m.items.size, compact) + 5,
    )
    const dx = (mark ? markSize(mark.items.size, compact) : 3) + 7 + w
    const dy = (mark ? markSize(mark.items.size, compact) : 3) + 7 + h
    const side = ['Aarhus', 'Aalborg', 'København', 'Frederikshavn'].includes(p.name)
      ? 1
      : a.x < width / 2
        ? -1
        : 1
    const candidates = [
      [dx * side, 0],
      [-dx * side, 0],
      [0, dy],
      [0, -dy],
      [0.8 * dx * side, dy],
      [0.8 * dx * side, -dy],
      [-0.8 * dx * side, dy],
      [-0.8 * dx * side, -dy],
    ]
    if (p.id === '0400' && cam.k < 1.3) candidates.unshift([0, Math.max(dy, 48 * scale)])
    if (p.name === 'Frederikshavn') candidates.unshift([dx, -dy])
    const offset = candidates.find(([u, v]) => {
      const x = a.x + u,
        y = a.y + v
      return (
        x - w > 2 &&
        x + w < width - 2 &&
        y - h > 0 &&
        y + h < height &&
        occupied.every((b) => Math.abs(x - b.x) > w + b.w || Math.abs(y - b.y) > h + b.h)
      )
    })
    if (!offset) continue
    const [u, v] = offset
    occupied.push({ x: a.x + u, y: a.y + v, w, h })
    result.push({ p, u, v, font, major, point: !mark })
  }
  return result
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
  followed = [],
  highlight = [],
}: Props) {
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState(false)
  const [focused, setFocused] = useState(0)
  const [options, setOptions] = useState(false)
  const [other, setOther] = useState<Exclude<Layer, 'media'>>('count')
  const [hover, setHover] = useState<{ ids: string[]; n?: number; x: number; y: number }>()
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState('')
  const [size, setSize] = useState({ width: 650, height: 660 })
  const [gesture, setGesture] = useState<Camera>()
  const section = useRef<HTMLElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const keyBox = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const layerButton = useRef<HTMLButtonElement>(null)
  const delayed = useRef<number | undefined>(undefined)
  const geoRequest = useRef(0)
  const layer = mediaLayer ? 'media' : other
  const { width, height } = size
  const compact = width < 520 || height < 430
  const fit = Math.min(width / 653, height / 660)
  const frame = gesture ?? camera
  const { k, x, y } = frame
  const scale = fit * k
  const matches = useMemo(() => lookup(places, query), [places, query])
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places])
  const active = useMemo(
    () => edition?.media.filter((m) => localMedia(m) && activeMedia(m, edition.manifest)) || [],
    [edition, items],
  )
  const bad = useMemo(
    () =>
      new Set(
        edition?.media
          .filter(
            (m) =>
              localMedia(m) && edition.manifest.feeds.some((f) => f.sourceId === m.id && f.status !== 'ok'),
          )
          .flatMap((m) => m.areas),
      ),
    [edition],
  )
  const localCount = (id: string) => active.filter((m) => m.areas.includes(id)).length
  const total = useMemo(() => counts(items), [items])
  // At infinite resolution aggregate() returns one unique set per municipality.
  const marks = useMemo(
    () =>
      layer === 'heat'
        ? []
        : cluster(
            aggregate(
              layer === 'following' ? places.filter((p) => followed.includes(p.id)) : places,
              items,
              Infinity,
              mediaLayer ? active : undefined,
            ),
            scale,
            compact,
          ),
    [layer, places, followed, items, scale, mediaLayer, active],
  )
  const labels = useMemo(
    () => labelsFor(places, marks, frame, width, height, scale, compact, selected),
    [places, marks, frame, width, height, scale, compact, selected],
  )
  const plans =
    items.some((s) => s.places.length) &&
    items.every((s) => !s.places.length || s.links.every((l) => l.sourceId === 'plandata'))
  const unit = (n: number) =>
    mediaLayer
      ? n === 1
        ? 'aktivt medie'
        : 'aktive medier'
      : plans
        ? n === 1
          ? 'lokalplan'
          : 'lokalplaner'
        : n === 1
          ? 'historie'
          : 'historier'
  const value = (p: Place) => (mediaLayer ? localCount(p.id) : total[p.id] || 0)
  function describe(p: Place) {
    const n = value(p)
    if (!edition) return 'Afventer kilder'
    if (n) return n + ' ' + unit(n)
    if (bad.has(p.id)) return 'Kilde midlertidigt utilgængelig'
    return localCount(p.id) ? 'Ingen match' : 'Ingen aktiv lokal kilde'
  }
  function fill(p: Place) {
    const n = value(p)
    if (layer === 'following') return followed.includes(p.id) ? 'var(--follow)' : 'var(--land)'
    if (layer === 'heat' && n) return 'var(--density-' + (n < 2 ? 0 : n < 5 ? 1 : n < 10 ? 2 : 3) + ')'
    if (n) return 'var(--mapped)'
    if (bad.has(p.id)) return 'url(#outage)'
    if (layer === 'media' && !localCount(p.id)) return 'url(#gaps)'
    return 'var(--land)'
  }
  function pick(p?: Place) {
    geoRequest.current++
    setLocating(false)
    setNotice('')
    setSearch(false)
    setQuery('')
    setFocused(0)
    setHover(undefined)
    setOptions(false)
    choose(p)
    if (full) setDrawer(true)
  }
  function findMe() {
    if (!navigator.geolocation) {
      setNotice('Placering er ikke tilgængelig. Søg efter en by.')
      return
    }
    const token = ++geoRequest.current
    setLocating(true)
    setNotice('Finder din kommune på enheden …')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (token !== geoRequest.current) return
        setLocating(false)
        const area = locate(places, coords.latitude, coords.longitude)
        if (area) pick(area)
        else setNotice('Ingen kommune fundet her. Prøv i stedet at søge.')
      },
      () => {
        if (token !== geoRequest.current) return
        setLocating(false)
        setNotice('Placering kunne ikke hentes. Søg efter by eller postnummer.')
      },
      { timeout: 9000, maximumAge: 60000 },
    )
  }
  useLayoutEffect(() => {
    const canvas = svg.current!
    const resize = () => setSize({ width: canvas.clientWidth || 1, height: canvas.clientHeight || 1 })
    resize()
    const obs = new ResizeObserver(resize)
    obs.observe(canvas)
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setSearch(false)
      if (!keyBox.current?.contains(e.target as Node)) setOptions(false)
    }
    window.addEventListener('pointerdown', off)
    return () => {
      window.removeEventListener('pointerdown', off)
      clearTimeout(delayed.current)
      geoRequest.current++
    }
  }, [])
  function key(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setSearch(false)
      e.stopPropagation()
    }
    if (e.key === 'Enter' && matches[focused] && !e.nativeEvent.isComposing) {
      e.preventDefault()
      pick(matches[focused])
      input.current?.blur()
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setSearch(true)
      const i = clamp(focused + (e.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, matches.length - 1))
      setFocused(i)
      document.getElementById('opt' + i)?.scrollIntoView({ block: 'nearest' })
    }
  }
  // Gesture updates stay local. Persisting a camera to history on every pointermove
  // would exceed browser history limits during long pinches or trackpad gestures.
  const pointers = useRef(new Map<number, Point>())
  const start = useRef<{ cam: Camera; at: Point; span: number } | undefined>(undefined)
  const moving = useRef(false)
  const pending = useRef<Camera | undefined>(undefined)
  const raf = useRef(0)
  const wheelTimer = useRef<number | undefined>(undefined)
  const lastTap = useRef<{ point: Point; time: number } | undefined>(undefined)
  function preview(c: Camera) {
    pending.current = bound(c)
    if (!raf.current)
      raf.current = requestAnimationFrame(() => {
        raf.current = 0
        setGesture(pending.current)
      })
  }
  function finish() {
    clearTimeout(wheelTimer.current)
    cancelAnimationFrame(raf.current)
    raf.current = 0
    const c = pending.current
    pending.current = undefined
    if (c) {
      setCamera(c)
      setGesture(undefined)
    }
  }
  function client(e: { clientX: number; clientY: number }) {
    const rect = svg.current!.getBoundingClientRect()
    return { x: e.clientX - rect.x - rect.width / 2, y: e.clientY - rect.y - rect.height / 2 }
  }
  function zoom(c: Camera, point: Point, amount: number) {
    const next = clamp(c.k * amount, 1, 24)
    const delta = (1 / c.k - 1 / next) / fit
    return bound({ x: c.x + point.x * delta, y: c.y + point.y * delta, k: next })
  }
  useEffect(() => {
    const target = svg.current!
    const onWheel = (e: WheelEvent) => {
      if (pointers.current.size || !e.deltaY || e.metaKey || e.altKey || search || options) return
      const c = pending.current || camera
      if (!full && !e.ctrlKey && ((e.deltaY > 0 && c.k <= 1) || (e.deltaY < 0 && c.k >= 24))) return
      e.preventDefault()
      setHover(undefined)
      const speed = e.ctrlKey ? 0.009 : e.deltaMode === 1 ? 0.09 : 0.002
      preview(zoom(c, client(e), Math.exp(-clamp(e.deltaY * speed, -0.65, 0.65))))
      clearTimeout(wheelTimer.current)
      wheelTimer.current = window.setTimeout(finish, 125)
    }
    target.addEventListener('wheel', onWheel, { passive: false })
    return () => target.removeEventListener('wheel', onWheel)
  }, [camera, fit, full, search, options])
  useEffect(
    () => () => {
      clearTimeout(wheelTimer.current)
      cancelAnimationFrame(raf.current)
    },
    [],
  )
  function gestureInfo() {
    const [a, b] = Array.from(pointers.current.values())
    return {
      span: b ? Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1) : 0,
      at: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a,
    }
  }
  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (e.button || pointers.current.size >= 2) return
    clearTimeout(wheelTimer.current)
    clearTimeout(delayed.current)
    pointers.current.set(e.pointerId, client(e))
    start.current = { ...gestureInfo(), cam: pending.current ?? frame }
    moving.current = pointers.current.size === 2
    if (moving.current) {
      setHover(undefined)
      lastTap.current = undefined
      pointers.current.forEach((_, id) => e.currentTarget.setPointerCapture(id))
    }
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const origin = start.current
    if (!origin || !pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, client(e))
    const { at, span } = gestureInfo()
    if (!moving.current && Math.hypot(at.x - origin.at.x, at.y - origin.at.y) < 5) return
    if (!moving.current) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setHover(undefined)
      moving.current = true
    }
    const next = zoom(origin.cam, origin.at, span && origin.span ? span / origin.span : 1)
    preview({
      k: next.k,
      x: next.x - (at.x - origin.at.x) / (fit * next.k),
      y: next.y - (at.y - origin.at.y) / (fit * next.k),
    })
  }
  function up(e: React.PointerEvent<SVGSVGElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    if (pointers.current.size) {
      start.current = { ...gestureInfo(), cam: pending.current ?? frame }
      return
    }
    start.current = undefined
    if (e.type === 'pointerup' && !moving.current) {
      const point = client(e),
        t = performance.now(),
        prev = lastTap.current
      if (prev && t - prev.time < 315 && Math.hypot(point.x - prev.point.x, point.y - prev.point.y) < 24) {
        setCamera(zoom(frame, point, 2))
        moving.current = true
        lastTap.current = undefined
        setHover(undefined)
      } else lastTap.current = { point, time: t }
    } else lastTap.current = undefined
    finish()
  }
  function tap(p: Place, m?: Marks[number]) {
    if (moving.current) return
    clearTimeout(delayed.current)
    delayed.current = window.setTimeout(() => {
      if (m && m.ids.length > 1) {
        setHover(undefined)
        if (k < 24) setCamera(bound({ x: m.x, y: m.y, k: k * 2.45 }))
        else {
          setQuery('')
          setFocused(0)
          input.current?.focus()
        }
      } else pick(p)
    }, 255)
  }
  function pointerTip(e: React.PointerEvent<SVGElement>, ids: string[], n?: number) {
    if (e.pointerType === 'touch' || pointers.current.size || search || options || gesture) return
    if (hover?.ids[0] === ids[0] && hover.ids.length === ids.length) return
    const rect = section.current!.getBoundingClientRect()
    setHover({ ids, n, x: clamp(e.clientX - rect.x, 106, rect.width - 106), y: e.clientY - rect.y })
  }
  function keyboard(e: React.KeyboardEvent<SVGSVGElement>) {
    const step = 65 / scale
    const commands: Record<string, Camera> = {
      '+': { x, y, k: k * 1.6 },
      '=': { x, y, k: k * 1.6 },
      '-': { x, y, k: k / 1.6 },
      Home: home,
      ArrowUp: { x, y: y - step, k },
      ArrowDown: { x, y: y + step, k },
      ArrowLeft: { x: x - step, y, k },
      ArrowRight: { x: x + step, y, k },
    }
    if (!Object.hasOwn(commands, e.key) || e.altKey || e.ctrlKey || e.metaKey) return
    if (k <= 1 && e.key.startsWith('Arrow')) return
    e.preventDefault()
    setCamera(bound(commands[e.key]))
  }
  const shortLegend = layer === 'media' ? 'Aktive medier' : plans ? 'Lokalplaner' : 'Historier'
  const hot = hover && byId.get(hover.ids[0])
  const noStories = !items.some((s) => s.places.length)
  return (
    <section ref={section} className={'atlas-map' + (full ? ' is-full' : '')} aria-label="Danmarkskort">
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
              spellCheck={false}
              aria-autocomplete="list"
              placeholder={
                selected
                  ? selected.name + ' Kommune'
                  : compact
                    ? 'Søg by eller kommune'
                    : 'Søg by, postnummer eller kommune'
              }
              value={query}
              aria-expanded={search}
              aria-controls={search ? 'town-options' : undefined}
              aria-activedescendant={search && matches[focused] ? 'opt' + focused : undefined}
              onFocus={() => {
                setSearch(true)
                setOptions(false)
                setNotice('')
              }}
              onClick={() => setSearch(true)}
              onKeyDown={key}
              onChange={(e) => {
                setQuery(e.target.value)
                setFocused(0)
                setSearch(true)
              }}
            />
            {query ? (
              <button
                aria-label="Ryd søgning"
                onClick={() => {
                  setQuery('')
                  setFocused(0)
                  input.current?.focus()
                }}
              >
                <X size={18} />
              </button>
            ) : selected ? (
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
              {matches.length === 0 && (
                <div role="option" aria-selected="false" aria-disabled="true">
                  Ingen match. Prøv et kommunenavn.
                </div>
              )}
              {matches.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  tabIndex={-1}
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
          title={full ? 'Luk fuld skærm' : 'Fuld skærm'}
          onClick={() => {
            setFull(!full)
            setDrawer(false)
            setSearch(false)
          }}
        >
          {full ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
        </button>
      </div>
      <div className="canvas">
        <svg
          ref={svg}
          aria-label="Danmarkskort. Søg i kommunelisten, eller brug plus, minus og piletaster. Home nulstiller."
          role="img"
          tabIndex={0}
          className={'geography' + (k > 1 ? ' zoomed' : '') + (gesture ? ' moving' : '')}
          onKeyDown={keyboard}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={(e) => {
            if (
              e.pointerType === 'mouse' &&
              pointers.current.has(e.pointerId) &&
              !e.currentTarget.hasPointerCapture(e.pointerId)
            )
              up(e)
            setHover(undefined)
          }}
        >
          <defs>
            <pattern
              id="gaps"
              x="0"
              y="0"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform={'scale(' + 1 / scale + ')'}
            >
              <rect width="7" height="7" fill="var(--land)" />
              <circle cx="2" cy="2" r=".9" fill="var(--coast)" />
            </pattern>
            <pattern
              id="outage"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform={'scale(' + 1 / scale + ') rotate(45)'}
            >
              <rect width="6" height="6" fill="var(--land)" />
              <path stroke="var(--signal)" d="M0 0V6" />
            </pattern>
          </defs>
          <g
            className="map-projection"
            transform={`translate(${width / 2},${height / 2}) scale(${scale}) translate(${-x},${-y})`}
          >
            {scale >= 0.63 && !compact && k <= 1.15 && (
              <g className="sea-txt" fontSize={15 / scale}>
                <text x="400" y="220">
                  Kattegat
                </text>
                {(x + 8) * scale + 28 < width / 2 && (
                  <text x="-8" y="345" transform="rotate(-78 -8 345)">
                    Nordsøen
                  </text>
                )}
                <text x="583" y="516">
                  Østersøen
                </text>
              </g>
            )}
            <rect
              x="536"
              y="542"
              width="94"
              height="108"
              rx="6"
              fill="none"
              stroke="var(--coast)"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="4 3"
              pointerEvents="none"
            />
            {places.map((p) => (
              <path
                key={p.id}
                data-id={p.id}
                className={'zone' + (selected?.id === p.id ? ' chosen' : '')}
                fill={fill(p)}
                d={p.d}
                vectorEffect="non-scaling-stroke"
                fillRule="evenodd"
                onPointerMove={(e) => pointerTip(e, [p.id])}
                onPointerLeave={() => setHover(undefined)}
                onClick={() => tap(p)}
              />
            ))}
            {places
              .filter(
                (p) =>
                  selected?.id === p.id ||
                  highlight.includes(p.id) ||
                  (layer === 'following' && followed.includes(p.id)),
              )
              .map((p) => (
                <path
                  key={p.id}
                  d={p.d}
                  fillRule="evenodd"
                  vectorEffect="non-scaling-stroke"
                  className={'map-outline' + (highlight.includes(p.id) ? ' story-highlight' : '')}
                />
              ))}
            {labels.map(({ p, u, v, font, major, point }) => (
              <g
                key={p.id}
                className={'place-label' + (major ? ' major' : '')}
                transform={`translate(${p.x},${p.y}) scale(${1 / scale})`}
              >
                {point && <circle r={major ? 3.2 : 2.4} />}
                <text x={u} y={v} fontSize={font} dominantBaseline="central">
                  {p.name}
                </text>
              </g>
            ))}
            {marks.map((m) => {
              const n = m.items.size,
                r = markSize(n, compact)
              const isSelected = !!selected && m.ids.includes(selected.id)
              const isHot = m.ids.some((id) => highlight.includes(id))
              return (
                <g
                  key={m.ids.join('-')}
                  className={
                    'map-bubble' +
                    (m.ids.length > 1 ? ' group' : '') +
                    (isSelected ? ' current' : '') +
                    (isHot ? ' linked' : '')
                  }
                  transform={`translate(${m.x},${m.y}) scale(${1 / scale})`}
                  onPointerMove={(e) => pointerTip(e, m.ids, n)}
                  onPointerLeave={() => setHover(undefined)}
                  onClick={() => tap(byId.get(m.ids[0])!, m)}
                >
                  <title>
                    {m.ids.map((id) => byId.get(id)?.name).join(', ')} · {n} {unit(n)}
                  </title>
                  <circle r={Math.max(r + 3, 15)} className="halo" />
                  <circle r={r} className="core" />
                  <text dominantBaseline="central" textAnchor="middle" fontSize={compact ? 12 : 13}>
                    {n}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
      </div>
      {hot && hover && !search && !options && (
        <div
          className={'map-hover' + (hover.y < 138 ? ' below' : '')}
          role="tooltip"
          style={{ left: hover.x, top: hover.y }}
        >
          <b>{hover.ids.length === 1 ? hot.name : hover.ids.length + ' kommuner'}</b>
          <span>
            {hover.ids.length === 1 ? describe(hot) : hover.n + ' ' + unit(hover.n!) + ' · Zoom ind'}
          </span>
        </div>
      )}
      <div className="zoom">
        <button
          aria-label="Zoom ind"
          title="Zoom ind"
          onClick={() => setCamera(bound({ x, y, k: k * 1.6 }))}
          disabled={k >= 24}
        >
          <Plus size={19} />
        </button>
        <button
          aria-label="Zoom ud"
          title="Zoom ud"
          onClick={() => setCamera(bound({ x, y, k: k / 1.6 }))}
          disabled={k <= 1}
        >
          <Minus size={19} />
        </button>
        <button aria-label="Nulstil kortudsnit" title="Nulstil kortudsnit" onClick={() => setCamera(home)}>
          <Scan size={18} />
        </button>
        <button
          aria-label="Find min kommune med min placering"
          title="Find min kommune. Placeringen behandles kun på din enhed."
          disabled={!places.length || locating}
          onClick={findMe}
        >
          {locating ? <LoaderCircle size={18} /> : <Crosshair size={18} />}
        </button>
      </div>
      {notice && (
        <div className="map-notice" role="status">
          <MapPin size={16} />
          {notice}
          <button
            aria-label="Luk besked"
            onClick={() => {
              geoRequest.current++
              setLocating(false)
              setNotice('')
            }}
          >
            <X size={17} />
          </button>
        </div>
      )}
      <div
        className={'map-key layer-' + layer}
        ref={keyBox}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOptions(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && options) {
            e.stopPropagation()
            setOptions(false)
            layerButton.current?.focus()
          }
        }}
      >
        <button
          ref={layerButton}
          className="layer-switch"
          aria-label={layers[layer][0] + ', skift kortlag'}
          aria-expanded={options}
          aria-controls={options ? 'layer-options' : undefined}
          onClick={() => {
            setOptions(!options)
            setSearch(false)
            setNotice('')
            setHover(undefined)
          }}
        >
          <Layers3 size={17} /> {compact && layer === 'count' ? 'Kortlag' : layers[layer][0]}{' '}
          <ChevronDown size={15} />
        </button>
        {options && (
          <div className="layer-options" id="layer-options" role="group" aria-label="Kortlag">
            {(Object.keys(layers) as Layer[]).map((id) => (
              <button
                key={id}
                aria-pressed={layer === id}
                onClick={() => {
                  if (id !== 'media') setOther(id)
                  setMediaLayer(id === 'media')
                  setOptions(false)
                  layerButton.current?.focus()
                }}
              >
                <span>
                  <b>{layers[id][0]}</b>
                  <small>{layers[id][1]}</small>
                </span>
                {layer === id && <Check size={18} />}
              </button>
            ))}
            <button onClick={onSources}>
              <Info size={16} /> Kilder og dækning
            </button>
          </div>
        )}
        <button className="key-explain" onClick={onSources} title="Se kilder og dækning">
          {!edition ? (
            'Henter data …'
          ) : layer === 'heat' ? (
            <>
              {levels.map((text, i) => (
                <span key={text}>
                  <i style={{ background: 'var(--density-' + i + ')' }} />
                  {text}
                </span>
              ))}
            </>
          ) : layer === 'following' && followed.length === 0 ? (
            'Følg en kommune først'
          ) : mediaLayer && !marks.length ? (
            'Ingen aktive lokale kilder'
          ) : !mediaLayer && noStories ? (
            'Ingen steder i udvalget'
          ) : (
            <>
              <i className="key-dot" />
              {shortLegend}
            </>
          )}
          <Info size={14} />
        </button>
      </div>
      <div className="credit">
        <a
          href="https://github.com/drdur88/SidenSidst/blob/main/docs/map.md"
          target="_blank"
          rel="noreferrer"
        >
          DAGI 2026 · tilpasset
        </a>
        {' · '}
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
