import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import {
  Bookmark,
  MapPin,
  BookOpen,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  SlidersHorizontal,
  X,
  Menu,
  Clock3,
  Plus,
  Check,
  Share2,
  Map as MapIcon,
  CircleHelp,
  Newspaper,
  ChevronLeft,
} from 'lucide-react'
import { normalizeReader } from '../app/lib/feed'
import { TOPICS } from '../app/lib/news-types'
import {
  CASE_READER_KEY,
  caseNewUpdates,
  normalizeCaseReader,
  parseCasesResponse,
} from '../app/lib/case-reader'
import { Feedback, Membership } from '../app/news-membership'
import {
  areaKey,
  asBookmark,
  canDisplay,
  dktime,
  filterStories,
  getEdition,
  getManifest,
  getProfile,
  getStored,
  jsonFile,
  profileKey,
  savedStory,
  stale,
  toAreas,
  types,
  urlFor,
  localMedia,
  activeMedia,
  type Edition,
  type Place,
  type Story,
} from './edition'
import Denmark, { home, type Camera } from './Denmark'
import Directory, { Credit, Out } from './Directory'
import '../app/cases.css'
import './atlas.css'

const CaseApp = lazy(() => import('../app/case-app'))
type Screen = 'home' | 'cases' | 'saved'
type Dialog =
  'menu' | 'about' | 'sources' | 'membership' | 'feedback' | 'filters' | 'settings' | 'story' | 'share'
const labels = {
  menu: 'Menu',
  about: 'Sådan fungerer det',
  sources: 'Kilder og dækning',
  membership: 'Venteliste og afmelding',
  feedback: 'Giv feedback',
  filters: 'Filtrér nyheder',
  settings: 'Mine valg og data',
  story: 'Historien og kilderne',
  share: 'Del kommunen',
}
const route = () => {
  const p = new URLSearchParams(location.search)
  return {
    screen: (p.has('sag') || p.has('sager') ? 'cases' : p.has('gemt') ? 'saved' : 'home') as Screen,
    area: p.get('kommune') || '',
    article: p.get('artikel') || '',
  }
}
const timeOptions = [
  [0, 'Siden sidst'],
  [1, '24 timer'],
  [7, '7 dage'],
  [30, '30 dage'],
] as const
const blank = { days: 30, kind: '', term: '', source: '', unread: false, topic: '' }
const label = (s: Story, places: Place[]) =>
  s.places
    .map((id) => places.find((p) => p.id === id)?.name)
    .filter(Boolean)
    .join(' · ')
const frame = (p?: Place) => (p ? { k: p.id === '0400' ? 4 : p.x > 470 ? 5 : 3.1, x: p.x, y: p.y } : home)
const toBrief = (iso: string, dateOnly = false) => {
  const s = dktime(iso, dateOnly)
  return dateOnly ? s : s.replace(' kl. ', ' · ')
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
function Modal({ type, close, children }: { type: Dialog; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = before
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="paper-dialog"
      aria-label={labels[type]}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-inside">
        <header>
          <h2>{labels[type]}</h2>
          <button aria-label="Luk" onClick={close}>
            <X size={21} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export default function Atlas({ apiOrigin, basePath }: { apiOrigin: string; basePath: string }) {
  const [nav, setNav] = useState(route),
    [places, setPlaces] = useState<Place[]>([]),
    [edition, setEdition] = useState<Edition>(),
    [issue, setIssue] = useState(''),
    [now, setNow] = useState(Date.now)
  const [profile, setProfile] = useState(getProfile),
    [areas, setAreas] = useState(() => {
      const legacy: Record<string, string> = {
        aarhus: '0751',
        aalborg: '0851',
        odense: '0461',
        koebenhavn: '0101',
      }
      const fallback = getProfile()
        .preferences.regions.filter((r) => r in legacy)
        .map((r) => legacy[r])
      return getStored(
        areaKey,
        (v) =>
          v === null &&
          profile.lastVisit &&
          profile.preferences.regions.join(',') !== 'koebenhavn,danmark,europa,verden'
            ? fallback
            : toAreas(v),
        [],
      )
    })
  const [since] = useState(profile.lastVisit),
    [filters, setFilters] = useState<typeof blank>(
      () =>
        history.state?.filters || {
          ...blank,
          days: profile.preferences.period === 'week' ? 7 : profile.preferences.period === 'day' ? 1 : 30,
        },
    )
  const [cam, setCam] = useState<Camera>(() => history.state?.cam || home),
    [full, setFull] = useState(false),
    [drawer, setDrawer] = useState(false),
    [layer, setLayer] = useState<boolean>(!!history.state?.layer)
  const [modal, open] = useState<Dialog>(),
    [article, setArticle] = useState<Story>(),
    [page, setPage] = useState<number>(history.state?.page || 0),
    [pending, setPending] = useState(false),
    [toast, tell] = useState(''),
    [blocked, setBlocked] = useState(false),
    [refresh, setRefresh] = useState(0)
  const [unreadCases, setUnreadCases] = useState(0),
    [hideId, setHideId] = useState(''),
    [mute, setMute] = useState(''),
    [busy, setBusy] = useState(false)
  const last = useRef<{ id: string; cam: Camera } | undefined>(undefined),
    visited = useRef(false),
    linkHandled = useRef(''),
    touch = useRef<number>(0)
  const prevMap = useRef<Camera>(home)
  const selected = places.find((p) => p.id === nav.area)
  const follow = areas.includes(nav.area),
    saved = nav.screen === 'saved'
  const media = useMemo(() => new Map(edition?.media.map((m) => [m.id, m])), [edition])
  const active =
    edition?.media.filter(
      (m) => localMedia(m) && activeMedia(m, edition.manifest) && canDisplay(m, edition.manifest, now),
    ) || []
  const localSources = selected ? active.filter((m) => m.areas.includes(selected.id)) : active
  const localCount = localSources.filter((m) => m.type === 'local').length
  const regionalCount = localSources.length - localCount
  const localTitles = selected
    ? (edition?.media.filter((m) => m.type === 'local' && m.areas.includes(selected.id)) ?? [])
    : []
  const view = useMemo(
    () => (edition ? filterStories(edition, { ...filters, now, profile, since }) : []),
    [edition, filters, now, profile, since],
  )
  const all = useMemo(
    () =>
      saved
        ? profile.saved.map(
            (b) =>
              edition?.stories.find(
                (s) =>
                  s.id === b.id &&
                  s.links.every((l) => canDisplay(media.get(l.sourceId)!, edition.manifest, now)),
              ) || savedStory(b),
          )
        : selected
          ? view.filter((s) => s.places.includes(selected.id))
          : view,
    [saved, profile.saved, edition, view, selected, media, now],
  )
  const displayKind = selected ? 'i kommunen' : 'i Danmark'
  const mapCount = view.filter((s) => s.places.length > 0).length
  const planOnly =
    mapCount > 0 && view.every((s) => !s.places.length || s.links.every((l) => l.sourceId === 'plandata'))
  const start = page * 9
  const shown = all.slice(start, start + 9)
  const filtered = !!(filters.kind || filters.term || filters.topic || filters.unread || filters.source)

  const old = !!edition && stale(edition.manifest, now)
  const title = saved ? 'Gemt' : selected ? selected.name : 'Seneste nyt'
  const details = (s: Story) => {
    setArticle(s)
    open('story')
    const url = new URL(location.href)
    url.searchParams.set('artikel', s.id)
    history.replaceState(history.state, '', url)
    linkHandled.current = s.id
    setNav(route())
  }
  function close() {
    open(undefined)
    if (nav.article) {
      const url = new URL(location.href)
      url.searchParams.delete('artikel')
      history.replaceState(history.state, '', url)
      setNav(route())
    }
  }
  function go(screen: Screen, p?: Place, discover = false) {
    const next = screen === 'home' ? p : selected
    const url = urlFor(screen === 'cases' ? '' : next?.id || '')
    if (screen === 'cases') url.searchParams.set('sager', '1')
    if (screen === 'saved') url.searchParams.set('gemt', '1')
    if (discover) url.hash = 'opdag'
    history.replaceState({ ...history.state, cam, filters, layer, page }, '', location.href)
    let newCam = cam
    if (screen === 'home' && next?.id !== selected?.id) {
      if (selected) last.current = { id: selected.id, cam }
      else prevMap.current = cam
      newCam = next ? (last.current?.id === next.id ? last.current.cam : frame(next)) : prevMap.current
    }
    history.pushState({ cam: newCam, filters, layer, page: 0 }, '', url)
    setNav({ ...route(), area: next?.id || '' })
    setCam(newCam)
    open(undefined)
    setPage(0)
    if (!full || screen !== 'home') window.scrollTo({ top: 0, behavior: 'instant' })
    if (screen !== 'home') setFull(false)
  }
  function bookmark(s: Story) {
    const has = profile.saved.some((b) => b.id === s.id)
    if (!has && profile.saved.length >= 100) {
      tell('Der er plads til 100 gemte artikler. Fjern en, før du gemmer flere.')
      return
    }
    setProfile({
      ...profile,
      saved: has
        ? profile.saved.filter((b) => b.id !== s.id)
        : [asBookmark(s, media.get(s.links[0].sourceId)), ...profile.saved],
    })
    tell(has ? 'Fjernet fra Gemt' : 'Artiklen er gemt')
  }
  function hide(s: Story) {
    setProfile({ ...profile, hidden: [s.id, ...profile.hidden] })
    setHideId(s.id)
    tell('Historien er skjult')
    close()
  }
  function share() {
    const url = urlFor(nav.area).href
    if (navigator.clipboard)
      navigator.clipboard
        .writeText(url)
        .then(() => tell('Link til kommunen kopieret'))
        .catch(() => open('share'))
    else open('share')
  }
  function exportProfile() {
    const a = document.createElement('a')
    const file = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ product: 'Siden sidst', ...profile, areas, exportedAt: new Date().toISOString() })],
        { type: 'application/json' },
      ),
    )
    a.href = file
    a.download = 'siden-sidst-nyheder.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(file), 2000)
  }
  async function importProfile(f?: File) {
    if (!f) return
    try {
      if (f.size > 1000000) throw Error()
      const v = JSON.parse(await f.text())
      if (v.product !== 'Siden sidst' || v.version !== 1 || !v.preferences) throw Error()
      setProfile(normalizeReader(v, 5000))
      if (v.areas) setAreas(toAreas(v.areas))
      close()
      tell('Dine valg er importeret')
    } catch {
      tell('Filen kunne ikke læses som nyhedsprofil.')
    }
  }
  useEffect(() => {
    const ctrl = new AbortController()
    jsonFile<Place[]>('dk.json', ctrl.signal)
      .then((p) => {
        if (p.length !== 98) throw Error()
        setPlaces(p)
        setCam(history.state?.cam || frame(p.find((m) => m.id === route().area)))
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setIssue('Kunne ikke hente kommunekortet. Genindlæs siden.')
      })
    return () => ctrl.abort()
  }, [])
  useEffect(() => {
    const ctrl = new AbortController()
    setBusy(true)
    getManifest(ctrl.signal)
      .then((m) => getEdition(m, ctrl.signal))
      .then((v) => {
        setEdition(v)
        setPending(false)
        setIssue('')
        setNow(Date.now())
        if (!visited.current || refresh > 0) {
          visited.current = true
          setProfile((p) => ({ ...p, lastVisit: v.manifest.checkedAt }))
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setIssue('Udgaven kunne ikke opdateres. Prøv igen om lidt.')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBusy(false)
      })
    return () => ctrl.abort()
  }, [refresh])
  useEffect(() => {
    function check() {
      if (document.visibilityState !== 'visible') return
      setNow(Date.now())
      getManifest()
        .then((m) => {
          if (!edition) {
            setRefresh((r) => r + 1)
            return
          }
          const removed = edition.manifest.feeds.some(
            (f) => !m.feeds.some((n) => n.url === f.url && n.status !== 'blocked' && n.status !== 'error'),
          )
          if (m.version !== edition.manifest.version && !removed) {
            setPending(true)
            return
          }
          if (m.checkedAt !== edition.manifest.checkedAt)
            return getEdition(m).then((v) => {
              setEdition(v)
              setPending(false)
              setIssue('')
            })
        })
        .catch(() => setIssue('Automatisk kontrol er afbrudt.'))
    }
    const tick = setInterval(check, 180000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', check)
    }
  }, [edition])
  useEffect(() => {
    if (nav.screen === 'cases') return
    const c = getStored(CASE_READER_KEY, normalizeCaseReader, { version: 1, cases: {} })
    if (!Object.keys(c.cases).length) {
      setUnreadCases(0)
      return
    }
    const ctrl = new AbortController()
    fetch(apiOrigin + '/api/cases', { credentials: 'omit', signal: ctrl.signal })
      .then((r) => r.json())
      .then(parseCasesResponse)
      .then((v) =>
        setUnreadCases(v?.cases.filter((s) => caseNewUpdates(s, c.cases[s.id]).length).length || 0),
      )
      .catch(() => {})
    return () => ctrl.abort()
  }, [nav.screen, apiOrigin])
  useEffect(() => {
    if (!nav.article) {
      linkHandled.current = ''
      return
    }
    if (!edition || linkHandled.current === nav.article) return
    linkHandled.current = nav.article
    const b = profile.saved.find((s) => s.id === nav.article)
    const item = view.find((s) => s.id === nav.article) || (b ? savedStory(b) : undefined)
    if (item) details(item)
    else tell('Artiklen er ikke længere i den aktuelle udgave.')
  }, [edition, nav.article, view, profile.saved])
  useEffect(() => {
    if (!store(profileKey, profile) || !store(areaKey, areas)) setBlocked(true)
  }, [profile, areas])
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => {
        tell('')
        setHideId('')
      }, 4800)
      return () => clearTimeout(t)
    }
  }, [toast])
  useEffect(() => {
    if (page && start >= all.length) setPage(0)
  }, [all.length, page, start])
  useEffect(() => {
    const pop = () => {
      setNav(route())
      setPage(history.state?.page || 0)
      setCam(history.state?.cam || frame(places.find((m) => m.id === route().area)))
      if (history.state?.filters) setFilters(history.state.filters)
      setLayer(!!history.state?.layer)
      open(undefined)
      setFull(false)
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [places])
  useEffect(() => {
    if (places.length)
      history.replaceState({ ...history.state, cam, filters, page, layer }, '', location.href)
  }, [cam, filters, page, layer, places])
  useEffect(() => {
    if (!full) return
    const esc = (e: KeyboardEvent) => {
      if (!modal && e.key === 'Escape') setFull(false)
    }
    document.body.classList.add('has-full-map')
    window.addEventListener('keydown', esc)
    return () => {
      document.body.classList.remove('has-full-map')
      window.removeEventListener('keydown', esc)
    }
  }, [full, modal])
  const setF = (v: Partial<typeof filters>) => {
    setFilters({ ...filters, ...v })
    setPage(0)
  }
  const mark = (s: Story) =>
    setProfile({ ...profile, read: [s.id, ...profile.read.filter((id) => id !== s.id)].slice(0, 500) })
  const savedById = (id: string) => profile.saved.find((b) => b.id === id)
  const changePage = (i: number) => {
    setPage(i)
    document.querySelector('.edition-head')?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  const links = (s: Story) =>
    s.links.map((l) => (
      <div key={l.url} className="story-source">
        <small>
          {media.get(l.sourceId)?.name || savedById(s.id)?.sourceName} ·{' '}
          {toBrief(l.publishedAt, l.dateOnly ?? s.dateOnly)} {l.author && ' · ' + l.author}
        </small>
        <Out href={l.url}>{l.title || s.title}</Out>
      </div>
    ))
  const errorLine =
    issue ||
    (blocked && 'Browseren tillader ikke lokal lagring.') ||
    (old && 'Forsinket opdatering. Nogle kilder kan være udløbet.')
  return (
    <div className={'ss' + (full ? ' fullscreen' : '') + (drawer ? ' with-list' : '')}>
      <a className="n-skip" href="#nyheder">
        Gå til nyheder
      </a>
      <header className="mast">
        <div className="content">
          <button className="logotype" aria-label="Siden sidst, forside" onClick={() => go('home')}>
            <svg width="33" height="32" viewBox="0 0 33 32" fill="currentColor" aria-hidden="true">
              <path d="M1 3h31v5H1zM1 13h20v5H1zM1 23h26v5H1z" />
              <circle cx="29" cy="15.5" r="3" fill="#14866b" />
            </svg>
            Siden sidst<span>.</span>
          </button>
          <nav aria-label="Hovedmenu">
            {(
              [
                ['home', 'Danmark', MapIcon],
                ['cases', 'Mine sager', BookOpen],
                ['saved', 'Gemt', Bookmark],
              ] as const
            ).map(([v, n, Icon]) => (
              <button
                key={v}
                aria-current={nav.screen === v ? 'page' : undefined}
                onClick={() => go(v, selected)}
              >
                <Icon size={17} />
                {n}
                {v === 'cases' && unreadCases > 0 && <b>{unreadCases}</b>}
              </button>
            ))}
          </nav>
          <div className="mast-side">
            <button className="how" onClick={() => open('about')}>
              <CircleHelp size={17} />
              Sådan fungerer det
            </button>
            <button aria-label="Åbn menu" className="menu" onClick={() => open('menu')}>
              <Menu size={23} />
            </button>
          </div>
        </div>
      </header>
      {nav.screen === 'cases' ? (
        <div className="case-frame" id="nyheder">
          <Suspense fallback={<p>Henter dine sager…</p>}>
            <CaseApp embedded apiOrigin={apiOrigin} basePath={basePath} onNewsFeed={() => go('saved')} />
          </Suspense>
        </div>
      ) : (
        <main className="content paper">
          <div className="daybar">
            <div>
              <span className="dateline">
                {new Intl.DateTimeFormat('da-DK', {
                  timeZone: 'Europe/Copenhagen',
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }).format(now)}
              </span>
              <span className="short-name">Danmark</span>
              <button className={'stamp' + (old || issue ? ' warning' : '')} onClick={() => open('sources')}>
                <i />
                {edition?.manifest.lastSuccessAt
                  ? 'Tjekket ' + dktime(edition.manifest.lastSuccessAt).split(' ').pop()
                  : busy
                    ? 'Henter nyheder'
                    : 'Afventer kontrol'}
              </button>
            </div>
            <button onClick={() => open('sources')}>
              <Newspaper size={15} /> Kilder og dækning <ChevronRight size={14} />
            </button>
          </div>
          {errorLine && (
            <div role="status" className="notice">
              {errorLine} <button onClick={() => setRefresh((r) => r + 1)}>Prøv igen</button>
            </div>
          )}
          <div className="split">
            <Denmark
              places={places}
              items={view}
              edition={edition}
              selected={selected}
              choose={(p) => go('home', p)}
              camera={cam}
              setCamera={setCam}
              onSources={() => open('sources')}
              full={full}
              setFull={setFull}
              drawer={drawer}
              setDrawer={setDrawer}
              mediaLayer={layer}
              setMediaLayer={setLayer}
            />
            <section className="stories" id="nyheder" aria-label="Nyheder">
              {full && (
                <button
                  className="drawer-pull"
                  onClick={() => setDrawer(false)}
                  onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
                  onTouchEnd={(e) => {
                    if (e.changedTouches[0].clientY - touch.current > 25) setDrawer(false)
                  }}
                >
                  Vis kort <ChevronDown size={18} />
                </button>
              )}
              <div className="edition-head">
                {(selected || saved) && (
                  <button className="back" onClick={() => go('home')}>
                    <ArrowLeft size={15} /> Hele Danmark
                  </button>
                )}
                <div className="headline">
                  <h1>{title}</h1>
                  {!saved && (
                    <button className={'filters' + (filtered ? ' on' : '')} onClick={() => open('filters')}>
                      <SlidersHorizontal size={16} />
                      Filtre{filtered ? ' •' : ''}
                    </button>
                  )}
                  {saved && <Bookmark size={23} />}
                </div>
                {!saved && (
                  <div className="period">
                    {timeOptions.map(([v, n]) => (
                      <button
                        key={v}
                        disabled={!v && !since}
                        title={!v && !since ? 'Tilgængelig fra næste besøg' : undefined}
                        aria-pressed={filters.days === v}
                        onClick={() => setF({ days: v })}
                      >
                        {v === 0 && <Clock3 size={15} />}
                        {n}
                      </button>
                    ))}
                    <button
                      aria-label="Opdatér nyheder"
                      className="reload"
                      onClick={() => setRefresh((r) => r + 1)}
                      disabled={busy}
                    >
                      <RefreshCw size={16} className={busy ? 'n-spin' : ''} />
                    </button>
                  </div>
                )}
                {!saved && !busy && edition && (
                  <div className="breakdown">
                    <span>
                      {all.length} {all.length === 1 ? 'historie' : 'historier'} {displayKind}
                    </span>
                    {!selected && (
                      <button onClick={() => open('about')}>
                        {planOnly
                          ? mapCount + (mapCount === 1 ? ' lokalplan på kortet' : ' lokalplaner på kortet')
                          : mapCount + ' på kortet'}{' '}
                        <CircleHelp size={13} />
                      </button>
                    )}
                  </div>
                )}
                {selected && !saved && (
                  <div className="place-options">
                    <button
                      className="primary"
                      aria-pressed={follow}
                      onClick={() =>
                        setAreas(follow ? areas.filter((x) => x !== nav.area) : [...areas, nav.area])
                      }
                    >
                      {follow ? <Check size={16} /> : <Plus size={16} />}
                      {follow ? 'Følger kommune' : 'Følg kommune'}
                    </button>
                    <button onClick={share}>
                      <Share2 size={15} />
                      Del
                    </button>
                    <button onClick={() => open('sources')}>
                      Aktive medier · Lokale ({localCount}) · Regionale ({regionalCount})
                    </button>
                  </div>
                )}
                {!selected && !saved && areas.length > 0 && (
                  <div className="followed">
                    {areas.map((id) => (
                      <button
                        onClick={() =>
                          go(
                            'home',
                            places.find((p) => p.id === id),
                          )
                        }
                        key={id}
                      >
                        <MapPin size={14} />
                        {places.find((p) => p.id === id)?.name}
                      </button>
                    ))}
                  </div>
                )}
                {pending && (
                  <button
                    className="update"
                    onClick={() => {
                      setPage(0)
                      setRefresh((r) => r + 1)
                    }}
                  >
                    Ny udgave klar · Vis nu <ArrowRight size={16} />
                  </button>
                )}
                {filtered && !saved && (
                  <button className="back" onClick={() => setF({ ...blank, days: filters.days })}>
                    Ryd filtre <X size={15} />
                  </button>
                )}
                {selected && !localSources.length && !saved && (
                  <p className="notice">
                    {edition?.manifest.feeds.some(
                      (f) => media.get(f.sourceId)?.areas.includes(nav.area) && f.status !== 'ok',
                    )
                      ? 'Midlertidig fejl i en lokal kilde.'
                      : 'Vi mangler et aktivt lokalt eller regionalt medie her.'}{' '}
                    <button onClick={() => open('sources')}>Se kilder</button>
                  </p>
                )}
              </div>
              <div className={'rows' + (profile.preferences.compact ? ' compact' : '')}>
                {shown.map((s) => {
                  const link = s.links[0],
                    source = media.get(link.sourceId),
                    name = source?.name || savedById(s.id)?.sourceName,
                    locationName = label(s, places)
                  return (
                    <article className={'news-row' + (profile.read.includes(s.id) ? ' read' : '')} key={s.id}>
                      <button className="article-open" onClick={() => details(s)}>
                        <span className="by">
                          <b>{locationName || types[source?.type || ''] || 'Artikel'}</b>
                          <span>·</span>
                          <time dateTime={s.publishedAt}>{toBrief(s.publishedAt, s.dateOnly)}</time>
                        </span>
                        <h2>{s.title}</h2>
                        <span className="publisher">
                          {name}
                          {source?.type === 'authority' && ' · Myndighed'}
                          {s.links.length > 1 && ' + ' + (s.links.length - 1) + ' flere'}
                          <ArrowUpRight size={13} />
                        </span>
                      </button>
                      <button
                        className="save"
                        aria-pressed={!!savedById(s.id)}
                        aria-label={(savedById(s.id) ? 'Fjern fra Gemt · ' : 'Gem · ') + s.title}
                        onClick={() => bookmark(s)}
                      >
                        <Bookmark size={20} fill={savedById(s.id) ? 'currentColor' : 'none'} />
                      </button>
                    </article>
                  )
                })}
                {!shown.length && (
                  <div className="empty">
                    <h2>
                      {busy && !saved
                        ? 'Henter nyheder…'
                        : saved
                          ? 'Du har ingen gemte artikler.'
                          : !edition
                            ? 'Udgaven er ikke tilgængelig.'
                            : filters.days === 0
                              ? 'Ingen nye historier i det valgte udsnit.'
                              : 'Ingen historier i denne periode.'}
                    </h2>
                    {saved ? (
                      <p>Brug bogmærket ved en historie for at gemme den her.</p>
                    ) : (
                      !busy && (
                        <>
                          <p>
                            {selected
                              ? 'Se også kommunens medier i kataloget.'
                              : 'Prøv et andet tidsrum eller kontrollér dækningen.'}
                          </p>
                          <button
                            className="back"
                            onClick={() => {
                              setF(blank)
                              go('home')
                            }}
                          >
                            Vis hele landet <ArrowRight size={16} />
                          </button>
                        </>
                      )
                    )}
                  </div>
                )}
              </div>
              {!!all.length && (
                <div className="pages">
                  <button aria-label="Forrige side" onClick={() => changePage(page - 1)} disabled={!page}>
                    <ChevronLeft size={17} />
                  </button>
                  <span>
                    {start + 1} til {Math.min(start + 9, all.length)} af {all.length}
                  </span>
                  <button
                    aria-label="Næste side"
                    onClick={() => changePage(page + 1)}
                    disabled={start + 9 >= all.length}
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>
              )}
              {selected && !saved && localTitles.length > 0 && (
                <section className="area-news">
                  <h2>Læs lokalt i {selected.name}</h2>
                  <p>Gå direkte til lokalmediernes forsider.</p>
                  {localTitles.map((m) => (
                    <Out key={m.id} href={m.url}>
                      {m.name}
                    </Out>
                  ))}
                </section>
              )}
              <button className="case-entry" onClick={() => go('cases', undefined, !unreadCases)}>
                <BookOpen size={22} />
                <span>
                  <b>{unreadCases ? unreadCases + ' sager med ændringer' : 'Opdag sager'}</b>Følg udviklingen
                  fra start til slut.
                </span>
                <ArrowRight size={20} />
              </button>
              <Credit />
            </section>
          </div>
          <footer className="foot">
            <b>Siden sidst.</b>
            <button onClick={() => open('about')}>Sådan fungerer det</button>
            <button onClick={() => open('settings')}>Mine valg og data</button>
            <button onClick={() => open('sources')}>Kilder og dækning</button>
            <button onClick={() => open('feedback')}>Feedback</button>
          </footer>
        </main>
      )}

      {modal && (
        <Modal key={modal} type={modal} close={close}>
          {modal === 'menu' && (
            <div className="menu-list">
              {(['about', 'sources', 'settings', 'membership', 'feedback'] as const).map((v) => (
                <button key={v} onClick={() => open(v)}>
                  {labels[v]}
                  <ChevronRight size={17} />
                </button>
              ))}
              <button onClick={() => go('cases', undefined, true)}>
                Opdag sager
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          {modal === 'sources' &&
            (edition ? (
              <Directory edition={edition} places={places} selected={selected} />
            ) : (
              <p>Kildestatus kan ikke hentes.</p>
            ))}
          {modal === 'about' && (
            <div className="text-block">
              <h3>Nyheder, der husker for dig.</h3>
              <p>
                Find en by på kortet og følg kommunen. “Siden sidst” viser de historier, vi først har set
                efter dit seneste besøg. Nye læsere ser op til 30 dage. Dækningen afhænger af kildernes
                udgivelser og adgang.
              </p>
              <h3>Hvad viser tallene?</h3>
              <p>
                En cirkel tæller forskellige historier i én eller flere kommuner i perioden. Zoom for at dele
                en gruppe. En historie i flere kommuner tæller én gang i landslisten. Historier uden sikkert
                sted vises kun i listen. På medielaget tæller vi aktive lokale og regionale titler.
              </p>
              <p>
                Prikker i et lyst område viser manglende lokal dækning. Lysegrønt uden tal betyder ingen nye
                historier hos en aktiv kilde. Striber viser kildefejl. Antallet er ikke et mål for risiko.
              </p>
              <h3>Artikler og sager</h3>
              <p>
                Vi linker til kilderne og markerer myndighedsdata særskilt. En ny artikel bliver ikke
                automatisk til en ændring i en sag. Under Mine sager kan du se dokumenterede ændringer, kilder
                og rettelser. At åbne en sag er ikke det samme som at markere den som læst.
              </p>
              <p>
                Vi planlægger en kontrol hvert kvarter. Nyhedsfeeds hentes normalt hver halve time og
                lokalplaner hver tredje time. Forsinkelser forekommer. Dine valg og gemte artikler ligger i
                denne browsers profil.
              </p>
              <button className="primary" onClick={() => open('sources')}>
                Se kilder og dækning <ArrowRight size={16} />
              </button>
            </div>
          )}
          {modal === 'filters' && (
            <div className="fields">
              <label>
                Søg i overskrifter og medier
                <input type="search" value={filters.term} onChange={(e) => setF({ term: e.target.value })} />
              </label>
              <label>
                Vis
                <select value={filters.kind} onChange={(e) => setF({ kind: e.target.value })}>
                  <option value="">Alle kilder</option>
                  <option value="press">Kun journalistik</option>
                  <option value="local">Lokal- og regionalmedier</option>
                  <option value="authority">Kun myndigheder</option>
                </select>
              </label>
              <label>
                Medie eller myndighed
                <select value={filters.source} onChange={(e) => setF({ source: e.target.value })}>
                  <option value="">Alle afsendere</option>
                  {edition?.media
                    .filter((m) => m.feeds?.length)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Emne
                <select value={filters.topic} onChange={(e) => setF({ topic: e.target.value })}>
                  <option value="">Alle emner</option>
                  {TOPICS.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={filters.unread}
                  onChange={(e) => setF({ unread: e.target.checked })}
                />{' '}
                Kun ulæste historier
              </label>
              <div className="act">
                <button className="primary" onClick={close}>
                  Vis {all.length} historier
                </button>
                <button onClick={() => setF(blank)}>Nulstil filtre</button>
                <button onClick={() => open('settings')}>Mine fravalg</button>
              </div>
            </div>
          )}
          {modal === 'settings' && (
            <div className="fields">
              <p>
                Valg og gemte artikler følger denne browser. Eksport af sagshistorik findes under Mine sager.
              </p>
              <h3>Kommuner du følger</h3>
              <div className="act">
                {!areas.length && 'Ingen endnu.'}
                {areas.map((id) => (
                  <button key={id} onClick={() => setAreas(areas.filter((a) => a !== id))}>
                    {places.find((p) => p.id === id)?.name}
                    <X size={14} />
                  </button>
                ))}
              </div>
              <h3>Emner og medier</h3>
              {TOPICS.map((t) => (
                <label key={t.id}>
                  <input
                    type="checkbox"
                    checked={profile.preferences.topics.includes(t.id)}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferences: {
                          ...profile.preferences,
                          topics: e.target.checked
                            ? [...profile.preferences.topics, t.id]
                            : profile.preferences.topics.filter((x) => x !== t.id),
                        },
                      })
                    }
                  />
                  {t.label}
                </label>
              ))}
              {edition?.media
                .filter((m) => m.feeds?.length)
                .map((m) => (
                  <label key={m.id}>
                    <input
                      type="checkbox"
                      checked={!profile.preferences.hiddenSources.includes(m.id)}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          preferences: {
                            ...profile.preferences,
                            hiddenSources: e.target.checked
                              ? profile.preferences.hiddenSources.filter((x) => x !== m.id)
                              : [...profile.preferences.hiddenSources, m.id],
                          },
                        })
                      }
                    />
                    {m.name}
                  </label>
                ))}
              <label>
                Skjul ord eller sætninger
                <input value={mute} onChange={(e) => setMute(e.target.value)} placeholder="Skriv et ord" />
              </label>
              <button
                disabled={!mute.trim() || profile.preferences.mutedWords.length >= 20}
                onClick={() => {
                  setProfile({
                    ...profile,
                    preferences: {
                      ...profile.preferences,
                      mutedWords: [
                        ...new Set([...profile.preferences.mutedWords, mute.toLowerCase().trim()]),
                      ],
                    },
                  })
                  setMute('')
                }}
              >
                Tilføj til fravalg
              </button>
              <div className="act">
                {profile.preferences.mutedWords.map((w) => (
                  <button
                    key={w}
                    onClick={() =>
                      setProfile({
                        ...profile,
                        preferences: {
                          ...profile.preferences,
                          mutedWords: profile.preferences.mutedWords.filter((v) => v !== w),
                        },
                      })
                    }
                  >
                    {w}
                    <X size={14} />
                  </button>
                ))}
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={profile.preferences.compact}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      preferences: { ...profile.preferences, compact: e.target.checked },
                    })
                  }
                />
                Kompakt visning
              </label>
              <div className="act">
                <button className="primary" onClick={exportProfile}>
                  Eksportér nyhedsprofil
                </button>
                <button onClick={() => setProfile({ ...profile, hidden: [] })}>
                  Vis skjulte historier igen
                </button>
              </div>
              <label>
                Importér nyhedsprofil
                <input type="file" accept=".json" onChange={(e) => void importProfile(e.target.files?.[0])} />
              </label>
            </div>
          )}
          {modal === 'story' && article && (
            <div className="text-block">
              <h3>{article.title}</h3>
              <p>
                {label(article, places)}{' '}
                {article.until && ' · Høringsfrist ' + dktime(article.until + 'T12:00:00Z', true)}
              </p>
              {!saved && article.firstSeenAt && <p>Først set her {dktime(article.firstSeenAt)}</p>}
              {links(article)}
              {article.links.some((l) => l.sourceId === 'plandata') && <Credit />}
              <div className="act">
                <button
                  className="primary"
                  onClick={() => {
                    mark(article)
                    close()
                  }}
                >
                  <Check size={16} />
                  Markér som læst
                </button>
                <button
                  onClick={() => {
                    bookmark(article)
                    close()
                  }}
                >
                  {savedById(article.id) ? 'Fjern fra Gemt' : 'Gem artikel'}
                </button>
                {!saved && <button onClick={() => hide(article)}>Skjul historie</button>}
              </div>
            </div>
          )}
          {modal === 'share' && (
            <div className="fields">
              <label>
                Link til området
                <input value={urlFor(nav.area).href} readOnly onFocus={(e) => e.target.select()} />
              </label>
            </div>
          )}
          {modal === 'membership' && <Membership apiOrigin={apiOrigin} notify={tell} />}
          {modal === 'feedback' && <Feedback apiOrigin={apiOrigin} notify={tell} />}
          {toast && <p role="status">{toast}</p>}
        </Modal>
      )}
      {toast && !modal && (
        <div className="tip" role="status">
          {toast}
          {hideId && (
            <button
              onClick={() => {
                setProfile({ ...profile, hidden: profile.hidden.filter((x) => x !== hideId) })
                setHideId('')
                tell('')
              }}
            >
              Fortryd
            </button>
          )}
        </div>
      )}
    </div>
  )
}
