import { useEffect, useRef, useState } from 'react'
import {
  Moon,
  Sun,
  Monitor,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  Newspaper,
  Landmark,
  Globe2,
  RadioTower,
  Building2,
  Leaf,
  BriefcaseBusiness,
  MonitorPlay,
  type LucideIcon,
} from 'lucide-react'
import { getStored, category, day, type Story, type Media, type Place } from './edition'
import { TOPICS } from '../app/lib/news-types'

type Theme = 'auto' | 'light' | 'dark'
export function ThemeSwitch() {
  const [mode, setMode] = useState<Theme>(() =>
    getStored('ss-theme', (v) => (v === 'light' || v === 'dark' ? v : 'auto'), 'auto'),
  )
  const labels = { auto: 'System', light: 'Lys', dark: 'Mørk' }
  const next: Theme = mode === 'auto' ? 'light' : mode === 'light' ? 'dark' : 'auto'
  const Icon = mode === 'auto' ? Monitor : mode === 'dark' ? Moon : Sun
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = mode === 'auto' ? media.matches : mode === 'dark'
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#101e2b' : '#ffffff')
    }
    apply()
    try {
      localStorage.setItem('ss-theme', JSON.stringify(mode))
    } catch {}
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [mode])
  const hint = 'Tema · ' + labels[mode] + '. Skift til ' + labels[next].toLowerCase()
  return (
    <button className="theme" onClick={() => setMode(next)} aria-label={hint} title={hint}>
      <Icon size={20} />
    </button>
  )
}

export function Resizer() {
  const [width, setWidth] = useState(() =>
    getStored('ss-map-size', (v) => (typeof v === 'number' && v >= 42 && v <= 69 ? v : 59), 59),
  )
  const ref = useRef<HTMLButtonElement>(null)
  function change(n: number) {
    setWidth(Math.min(69, Math.max(42, Math.round(n))))
  }
  useEffect(() => {
    ref.current?.parentElement?.style.setProperty('--map-width', width + '%')
    const t = setTimeout(() => {
      try {
        localStorage.setItem('ss-map-size', JSON.stringify(width))
      } catch {}
    }, 250)
    return () => clearTimeout(t)
  }, [width])
  return (
    <button
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label="Tilpas kortets bredde"
      aria-valuenow={width}
      aria-valuemin={42}
      aria-valuemax={69}
      aria-valuetext={width + ' procent'}
      title="Træk for at ændre bredde · dobbeltklik for at nulstille"
      className="resize"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) change((e.clientX / innerWidth) * 100)
      }}
      onDoubleClick={() => change(59)}
      onKeyDown={(e) => {
        const values: Record<string, number> = {
          ArrowLeft: width - 2,
          ArrowRight: width + 2,
          Home: 42,
          End: 69,
          Enter: 59,
        }
        if (e.key in values) {
          e.preventDefault()
          change(values[e.key])
        }
      }}
    >
      <GripVertical size={17} />
    </button>
  )
}

const danishDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Copenhagen',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export const dateKey = (iso: string | number) => danishDay.format(new Date(iso))
const concise = new Intl.DateTimeFormat('da-DK', {
  timeZone: 'Europe/Copenhagen',
  day: 'numeric',
  month: 'short',
})
export function Timeline({
  items,
  value,
  now,
  change,
}: {
  items: Story[]
  value: string
  now: number
  change: (day: string) => void
}) {
  const today = Date.parse(dateKey(now) + 'T12:00Z')
  const days = Array.from({ length: 30 }, (_, i) => today - (29 - i) * day)
  const tally = new Map<string, number>()
  for (const s of items) {
    const k = dateKey(s.publishedAt)
    tally.set(k, (tally.get(k) || 0) + 1)
  }
  const max = Math.max(...tally.values(), 1)
  const index = days.findIndex((d) => dateKey(d) === value)
  const i = index === -1 ? 29 : index
  const show = (j: number) => change(dateKey(days[j]))
  const desc = concise.format(days[i]) + ' · ' + (tally.get(dateKey(days[i])) || 0) + ' opslag'
  return (
    <div className="time-strip">
      <div>
        <button aria-label="Dagen før" disabled={i === 0} onClick={() => show(i - 1)}>
          <ChevronLeft size={17} />
        </button>
        <output aria-live="polite">{value ? desc : 'Vælg en udgivelsesdag'}</output>
        <button aria-label="Dagen efter" disabled={i === 29} onClick={() => show(i + 1)}>
          <ChevronRight size={17} />
        </button>
        <button className="all-dates" onClick={() => change('')}>
          Alle dage
        </button>
      </div>
      <label>
        <span className="bars" aria-hidden>
          {days.map((d, j) => (
            <i
              key={d}
              className={j === index ? 'bar-focus' : ''}
              style={{ height: Math.max(4, (100 * (tally.get(dateKey(d)) || 0)) / max) + '%' }}
            />
          ))}
        </span>
        <input
          aria-label="Udgivelsesdag"
          type="range"
          min={0}
          max={29}
          step={1}
          value={i}
          aria-valuetext={desc}
          onChange={(e) => show(Number(e.target.value))}
          onClick={(e) => show(Number(e.currentTarget.value))}
        />
      </label>
      <small>
        <span>{concise.format(days[0])}</span>Udgivet pr. dag<span>I dag</span>
      </small>
    </div>
  )
}

export function subject(s: Story, m?: Media): [string, LucideIcon] {
  const cat = category(s, m)
  if (m?.id === 'plandata') return ['Lokalplan', Landmark]
  if (cat === 'teknologi') return ['Teknologi', MonitorPlay]
  if (cat === 'klima') return ['Klima', Leaf]
  if (cat === 'erhverv') return ['Økonomi', BriefcaseBusiness]
  if (m?.id === 'beredskabsinfo') return ['Beredskab', RadioTower]
  if (m?.type === 'regional') return ['Regionalt', Globe2]
  if (m?.type === 'authority') return ['Myndighed', Building2]
  return [TOPICS.find((t) => t.id === cat)?.label || 'Nyheder', Newspaper]
}
export const planTopics = [
  ['bolig', 'Boliger og byudvikling', /bolig|bydel|byudvikling|byomdannelse|bycenter|bebyggelse|rækkehus/i],
  [
    'trafik',
    'Trafik og infrastruktur',
    /jernbane|cykelsti|motorvej|letbane|tankstation|trafik|parkering|vejanlæg|ladepark/i,
  ],
  ['kultur', 'Kultur og sport', /idræt|sport|kultur|museum|svømmehal|fodbold|stadion/i],
  ['klima', 'Klima og miljø', /klima|vindmølle|solcelle|natur|energi|skov|regnvand/i],
  ['erhverv', 'Erhverv og økonomi', /erhverv|industri|butik|detailhandel|virksomhed/i],
] as const
export function matchesLayer(s: Story, k: string) {
  if (!k) return true
  if (k === 'mapped') return !!s.places.length
  if (k === 'plans') return s.links[0].sourceId === 'plandata'
  if (k === 'beredskab') return s.links[0].sourceId === 'beredskabsinfo'
  return s.links[0].sourceId === 'plandata' && !!planTopics.find(([key]) => key === k)?.[2].test(s.title)
}
export function localList(places: Place[], ids: string[]) {
  const set = new Set(ids)
  return places.filter((p) => set.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'da'))
}
