"use client";
import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import {
  Activity,
  Plane,
  Ship,
  RadioTower,
  RefreshCw,
  Download,
  Info,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Layers3,
  ExternalLink,
  CalendarDays,
  Newspaper,
  Check,
  Share2,
  BookOpen,
  ChartNoAxesCombined,
  FileText,
} from "lucide-react";
import raw from "../data/baseline.json";
import {
  ALT,
  PRE,
  MIXED,
  POST,
  MND,
  EVENT_LINK,
  expand,
  clean,
  merge,
  parseCSV,
  parseReporter,
  reportUrl,
  series,
  summary,
  classify,
  csv,
  end,
} from "../core/analysis.mjs";
import ActivityPlot, { dateText, num, codes, periods, verdict, Spark } from "./ActivityPlot";

const frozen = raw.map(expand);
const definitions = {
  air: {
    name: "Militærflyvninger",
    short: "Flyvninger",
    Icon: Plane,
    unit: "flyvninger",
    helper: "Antal registrerede flyvninger. Det samme fly kan tælle flere gange.",
  },
  sea: {
    name: "Flådefartøjer",
    short: "Skibe",
    Icon: Ship,
    unit: "skibe",
    helper: "Kinesiske flådefartøjer pr. rapport. Samme skib kan indgå flere døgn.",
  },
  cross: {
    name: "Midterlinje eller ADIZ",
    short: "Midterlinje eller ADIZ",
    Icon: RadioTower,
    unit: "flyvninger",
    helper:
      "Delmængde af flyvningerne, der krydsede strædets midterlinje eller blev registreret i udvalgte dele af Taiwans luftforsvarsidentifikationszone. Dette er ikke ensbetydende med en krænkelse af territorialt luftrum.",
  },
};
const nav = { overblik: "Overblik", rapporter: "Døgnrapporter", metode: "Metode" };
const timeText = (ms) =>
  new Date(ms).toLocaleTimeString("da-DK", {
    timeZone: "Europe/Copenhagen",
    hour: "2-digit",
    minute: "2-digit",
  });
const dkDate = (ms) =>
  new Date(ms).toLocaleDateString("da-DK", {
    timeZone: "Europe/Copenhagen",
    day: "numeric",
    month: "short",
  });
const opts = [30, 90, 365];
const arr = Object.keys(definitions);
const cachedKey = "strait-daily-v1";
function readCached() {
  try {
    const record = JSON.parse(localStorage.getItem(cachedKey) || "{}");
    if (!Array.isArray(record.rows)) return [];
    return ["TSW", "TR"].flatMap((source) =>
      clean(
        record.rows.filter((r) => r?.source === source).map((r) => ({ ...r, url: reportUrl(r.ref) })),
        source,
      ),
    );
  } catch {
    return [];
  }
}
function Anchor({ href, children }) {
  return (
    <a className="external" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLink size={14} />
    </a>
  );
}
function Options({ label, choices, value, select }) {
  return (
    <div className="options" role="group" aria-label={label}>
      {choices.map(([v, name]) => (
        <button type="button" key={v} onClick={() => select(v)} aria-pressed={value === v}>
          {name}
        </button>
      ))}
    </div>
  );
}
function useStreams() {
  const [rows, setRows] = useState(frozen),
    [checked, setChecked] = useState(null),
    [busy, running] = useState(true),
    [error, setError] = useState(false),
    [outdated, setOutdated] = useState(false),
    [source, setSource] = useState("");
  const [news, setNews] = useState(null);
  const lock = useRef(false);
  const reload = useCallback(async () => {
    if (lock.current) return;
    lock.current = true;
    running(true);
    try {
      const feeds = await Promise.allSettled([
        fetch("/api/reports", { signal: AbortSignal.timeout(12000) }).then(async (r) => {
          if (!r.ok) throw Error();
          return parseCSV(await r.text());
        }),
        fetch(ALT, { signal: AbortSignal.timeout(10500) }).then(async (r) => {
          if (!r.ok) throw Error();
          return parseReporter(await r.json());
        }),
      ]);
      const results = feeds.flatMap((f) =>
        f.status === "fulfilled" && f.value.length >= 1000 && f.value.at(-1).date >= PRE
          ? [f.value]
          : [],
      );
      if (!results.length) throw Error();
      const merged = merge(frozen, readCached(), ...results);
      const latest = merged.at(-1);
      const fresh = results.some((v) => v.at(-1).date >= latest.date);
      const stale = Date.now() - end(latest.date) > 40 * 3600000;
      setRows(merged);
      setChecked(Date.now());
      setOutdated(stale);
      setError(!fresh);
      setSource(
        results
          .map((v) => (v[0].source === "TSW" ? "Taiwan Strait Watch" : "The Reporter"))
          .join(" + "),
      );
      if (merged.length > frozen.length)
        try {
          localStorage.setItem(cachedKey, JSON.stringify({ rows: merged.slice(frozen.length) }));
        } catch {}
    } catch {
      setError(true);
      setSource("");
    } finally {
      lock.current = false;
      running(false);
    }
  }, []);
  const headlines = useCallback(async () => {
    try {
      const res = await fetch("/api/news", { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw Error();
      const next = await res.json();
      if (!Array.isArray(next.items)) throw Error();
      setNews(next);
    } catch {
      setNews((old) => ({ ...old, offline: true }));
    }
  }, []);
  useEffect(() => {
    setRows(merge(frozen, readCached()));
    reload();
    headlines();
    const poll = () => {
      if (!document.hidden) {
        reload();
        headlines();
      }
    };
    const a = setInterval(() => {
      if (!document.hidden) reload();
    }, 600000);
    const b = setInterval(() => {
      if (!document.hidden) headlines();
    }, 300000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(a);
      clearInterval(b);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [headlines, reload]);
  return {
    rows,
    checked,
    busy,
    error,
    outdated,
    news,
    source,
    refresh: () => {
      reload();
      headlines();
    },
  };
}
function Reports({ rows }) {
  const [p, page] = useState(0),
    [filter, setFilter] = useState("all"),
    [date, setDate] = useState("");
  const display = [...rows]
    .reverse()
    .filter((r) => !date || date === r.date)
    .filter((r) => filter === "all" || (filter === "post" ? r.date >= POST : r.date <= PRE));
  const n = display.length;
  return (
    <section className="reports">
      <div className="eyebrow">
        <FileText size={17} />
        Rådata
      </div>
      <h1>Døgnrapporter</h1>
      <p className="copy">
        Taiwans forsvarsministerium opgør aktivitet fra kl. 06 til kl. 06 lokal tid. Rapportdatoen er
        den dag, optællingen slutter.
      </p>
      <div className="panel">
        <div className="row filters">
          <Options
            label="Filtrér rapporter"
            choices={[
              ["all", "Alle"],
              ["pre", "Før"],
              ["post", "Efter"],
            ]}
            value={filter}
            select={(v) => {
              page(0);
              setFilter(v);
            }}
          />
          <div className="date">
            <label htmlFor="day">Rapportdato</label>
            <input
              id="day"
              type="date"
              min={rows[0].date}
              max={rows.at(-1).date}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                page(0);
              }}
            />
            {date && (
              <button
                onClick={() => {
                  setDate("");
                  page(0);
                }}
              >
                Ryd
              </button>
            )}
          </div>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Rapportdato",
                  "Periode",
                  "Flyvninger",
                  "Flådefartøjer",
                  "Midterlinje / ADIZ",
                  "Kilde",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {display.slice(p * 12, p * 12 + 12).map((r) => (
                <tr key={r.date}>
                  <td>
                    {dateText(r.date)}
                    {r.review ? " *" : ""}
                  </td>
                  <td>{periods[r.date < MIXED ? "pre" : r.date === MIXED ? "mixed" : "post"]}</td>
                  <td>{num(r.air)}</td>
                  <td>{num(r.sea)}</td>
                  <td>{num(r.cross)}</td>
                  <td>
                    <Anchor href={reportUrl(r.ref)}>{r.ref ? "Rapport" : "Arkiv"}</Anchor>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!n && <div className="empty">Ingen rapporter for det valgte tidsrum.</div>}
        <div className="row pager">
          <p>
            {n ? p * 12 + 1 : 0} til {Math.min(p * 12 + 12, n)} af {num(n)} rapporter
          </p>
          <div>
            <button aria-label="Forrige side" onClick={() => page(p - 1)} disabled={p === 0}>
              <ChevronLeft />
            </button>
            <button aria-label="Næste side" onClick={() => page(p + 1)} disabled={(p + 1) * 12 >= n}>
              <ChevronRight />
            </button>
          </div>
        </div>
        <p className="muted footnote">
          En tankestreg betyder, at tallet mangler. * Rapporten afventer kontrol. CSV-filen omfatter
          alle tilgængelige rapporter.
        </p>
      </div>
    </section>
  );
}
function Method() {
  return (
    <section className="method">
      <div className="eyebrow">
        <BookOpen size={17} />
        Dokumentation
      </div>
      <h1>Metode og kilder</h1>
      <p className="copy">
        Målet er at se, om kinesisk militær aktivitet ved Taiwan ligger usædvanligt højt eller lavt i
        forhold til perioden før nyheden om angrebet på Cuba.
      </p>
      <article className="panel prose">
        <h2>Hvorfor er det første døgn udeladt?</h2>
        <p>
          Vi bruger tidspunktet for <Anchor href={EVENT_LINK}>Reuters’ melding om angrebet</Anchor> den
          28. december 2026 kl. 08.17 dansk tid (15.17 i Taiwan) som skillelinje. Det præcise tidspunkt
          for angrebet er usikkert. Datoer på kurven er taiwanske rapportdatoer.
        </p>
        <ul>
          <li>
            <b>28. december</b> er den sidste rapport, der alene omfatter tid før nyheden.
          </li>
          <li>
            <b>29. december</b> dækker tid på begge sider af skillelinjen. Den kan ses i rådata og på
            døgnkurven. Den indgår ikke i sammenligningen.
          </li>
          <li>
            <b>30. december</b> er første rapport med et helt døgn efter nyheden. De første syv hele
            rapportdøgn slutter den 5. januar 2027.
          </li>
        </ul>
        <h2>Hvordan defineres det normale niveau?</h2>
        <p>
          Vi beregner medianen og 5. og 95. percentil for de sidste 90 kalenderdøgn til og med 28.
          december. Sammenlign også med 30 eller 365 døgn. Referenceperioden flytter sig ikke, når der
          kommer nye rapporter.
        </p>
        <p>
          En værdi under 5. eller over 95. percentil markeres med orange. Grænserne findes ved lineær
          interpolation på de sorterede observationer. De er beskrivende, og sammenfaldende værdier kan
          betyde, at mere end 90 % ligger i intervallet. De er hverken sandsynligheder for konflikt
          eller en test af statistisk signifikans.
        </p>
        <p>
          Når du vælger 7-dages snit, sammenlignes gennemsnittet af syv på hinanden følgende rapporter
          med tilsvarende syvdagesperioder i referenceperioden. Vinduerne overlapper og er derfor
          indbyrdes afhængige. En manglende eller foreløbig måling bryder serien. Alle syv døgn skal
          ligge på samme side af skillelinjen.
        </p>
        <h2>Hvad tæller med?</h2>
        {arr.map((k) => (
          <p key={k}>
            <b>{definitions[k].name}.</b> {definitions[k].helper}
          </p>
        ))}
        <p>
          På oversigtskortene viser de små kurver de seneste 30 døgn. Kortet viser geografi og
          indeholder ingen lokale observationer. Tallene er Taiwans registreringer. Ændringer kan
          skyldes eksempelvis vejr, øvelser, helligdage, registreringspraksis eller andre samtidige
          begivenheder. En afvigelse kan ikke i sig selv knyttes til Cuba.
        </p>
        <h2>Data og opdateringer</h2>
        <p>
          <Anchor href={MND}>Taiwans forsvarsministerium</Anchor> udgiver rapporterne “PLA activities in
          the waters and airspace around Taiwan”. Historikken fra 1. januar 2024 til 28. december 2026
          er et fast udtræk fra{" "}
          <Anchor href="https://taiwanstraitwatch.org/data/">Taiwan Strait Watch</Anchor>. Senere
          rapporter hentes fra samme kilde med{" "}
          <Anchor href="https://pla-tracker.twreporter.org/en">The Reporter, Taiwan</Anchor> som
          supplement, hvis en rapport mangler. Begge bearbejder de samme officielle rapporter.
        </p>
        <p>
          Uddragene har færre felter og er bearbejdet til dansk visning, statistik og eksport under{" "}
          <Anchor href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Anchor>. TSW angiver
          Taiwan Strait Watch, TR angiver The Reporter. Kortgrundlag fra{" "}
          <Anchor href="https://www.naturalearthdata.com/">Natural Earth</Anchor> via QGIS.
        </p>
        <p>
          Automatisk kontrol af døgnrapporter hvert tiende minut og ved åbning. Kilderne kan være
          forsinkede. Seneste indlæste målinger gemmes lokalt i din browser. Ved fejl viser siden sidst
          gemte eller medfølgende data og angiver det i statuslinjen.
        </p>
        <p>
          Nyhedsoverskrifter hentes fra Focus Taiwan og USNI News hvert femte minut, mens siden er åben.
          Et søgeordsfilter udvælger regionale emner. Nyhederne indgår ikke i statistikken. Ingen model
          forudsiger militære handlinger.
        </p>
      </article>
    </section>
  );
}
function News({ news }) {
  const list = news?.items || [];
  return (
    <section className="panel news">
      <div className="row">
        <h2>
          <Newspaper size={20} />
          Nyt fra regionen
        </h2>
        <small>
          {!news
            ? "Henter nyheder"
            : news.offline
              ? "Direkte links"
              : (news.feeds === 1 ? "Én kilde · " : "") + "Tjekket " + timeText(news.checked)}
        </small>
      </div>
      <p className="muted">Engelske overskrifter fra Taiwan og USA. Tjekkes hvert 5. minut.</p>
      {list.length > 0 ? (
        <div className="newsList">
          {list.slice(0, 4).map((n) => (
            <a key={n.url} target="_blank" rel="noopener noreferrer" href={n.url}>
              <div>
                <small>
                  {n.source} · {dkDate(n.time)} kl. {timeText(n.time)}
                </small>
                <span lang="en">{n.title}</span>
              </div>
              <ExternalLink size={16} />
            </a>
          ))}
        </div>
      ) : (
        <p className="empty">
          {!news
            ? "Indlæser…"
            : news.offline
              ? "Automatisk hentning er midlertidigt utilgængelig. Følg nyhederne hos kilderne nedenfor."
              : "Ingen nye match i de aktuelle nyhedsfeeds."}
        </p>
      )}
      <div className="links">
        <Anchor href="https://focustaiwan.tw/cross-strait">Focus Taiwan</Anchor>
        <Anchor href="https://news.usni.org/tag/taiwan-strait">USNI News</Anchor>
        <Anchor href="https://www.taiwanplus.com/taiwanplustv">Live-tv</Anchor>
      </div>
    </section>
  );
}
function Overview({ rows, news, refresh, busy, checked, error, outdated }) {
  const [metric, setMetric] = useState("air"),
    [span, setSpan] = useState(90),
    [days, setDays] = useState(90),
    [width, setWidth] = useState(1);
  const daily = useMemo(() => Object.fromEntries(arr.map((k) => [k, series(rows, k)])), [rows]);
  const agg = useMemo(
    () => (width === 1 ? daily[metric] : series(rows, metric, width)),
    [width, metric, rows, daily],
  );
  const stats = summary(agg, days, width);
  const def = definitions[metric],
    last = rows.at(-1);
  const postRows = agg.filter((r) => r.phase === "post" && r.value != null);
  const first = width === 1 ? POST : "2027-01-05";
  const current = agg.at(-1),
    hasResult = current.phase === "post" && current.value !== null;
  const verdictKey = classify(current.value, stats);
  const lastDate = dateText(last.date);
  const dailyAfter = daily[metric].filter((r) => r.phase === "post" && r.value !== null).length;
  return (
    <>
      <section className="hero">
        <div className="heroText">
          <div className="eyebrow">
            <span className="tinyline" />
            Taiwanstrædet
          </div>
          <h1>Kinas aktivitet ved Taiwan</h1>
          <p>Afviger den militære aktivitet fra niveauet før USA’s angreb på Cuba?</p>
          <div className="statusLine">
            {hasResult ? (
              <>
                <Activity size={17} />
                <span>
                  <b>{def.short}</b> · {verdict[verdictKey]} i seneste {width === 1 ? "døgn" : "uge"}
                </span>
              </>
            ) : (
              <>
                <Clock3 size={17} />
                <span>
                  {last.date < first
                    ? width === 1
                      ? "Første hele døgn efter nyheden dækkes af rapporten 30. dec."
                      : "Første hele uge efter nyheden slutter 5. jan. 2027."
                    : "Afventer en komplet måling for den valgte indikator."}
                </span>
              </>
            )}
          </div>
        </div>
        <figure className="geo">
          <img
            alt="Oversigtskort over Taiwan og den kinesiske kyst"
            width="1280"
            height="512"
            src="/taiwan.svg"
          />
          <span className="cn">KINA</span>
          <span className="tw">TAIWAN</span>
          <span className="tp">Taipei</span>
        </figure>
      </section>
      <div className="row subhead">
        <div>
          <CalendarDays size={16} />
          Seneste døgnrapport <b>{lastDate}</b>
        </div>
        <div className="updateRow">
          <span className="phase">
            {last.date === MIXED
              ? "Overlapper nyheden"
              : last.date <= PRE
                ? "Før nyheden om Cuba"
                : "Efter nyheden om Cuba"}
            {last.review ? " · Foreløbig" : ""}
          </span>
          <button
            className={"miniSync " + (error || outdated ? "warn" : "")}
            type="button"
            disabled={busy}
            onClick={refresh}
            title="Hent seneste rapporter"
            aria-label="Opdatér døgnrapporter"
          >
            <RefreshCw size={13} className={busy ? "spin" : ""} />
            <span>
              {busy ? (
                "Tjekker…"
              ) : error ? (
                "Gemte data"
              ) : outdated ? (
                "Forsinket"
              ) : (
                <>
                  <span className="checkedText">Tjekket </span>
                  {timeText(checked)}
                </>
              )}
            </span>
          </button>
        </div>
      </div>
      <div className="indicators" role="group" aria-label="Vælg indikator">
        {arr.map((k) => {
          const { Icon, name } = definitions[k],
            s = summary(daily[k], days);
          return (
            <button
              type="button"
              key={k}
              className="kpi"
              style={{ "--hue": codes[k] }}
              aria-pressed={k === metric}
              onClick={() => setMetric(k)}
            >
              <div className="kLabel">
                <Icon size={19} />
                <span className="fullLabel">{name}</span>
                <span className="smallLabel">{definitions[k].short}</span>
              </div>
              <div className="kValue">
                <strong>{num(last[k])}</strong>
                <Spark points={daily[k].slice(-30)} color={codes[k]} id={"spark" + k} />
              </div>
              <div className="kBase">
                Historisk median <b>{num(s.median)}</b>
                <span> · {days} døgn</span>
              </div>
            </button>
          );
        })}
      </div>
      <section className="panel chart" style={{ "--hue": codes[metric] }}>
        <div className="row chartTop">
          <h2>{def.name}</h2>
          <div className="tools">
            <Options
              label="Visning"
              value={width}
              choices={[
                [1, "Pr. døgn"],
                [7, "7-dages snit"],
              ]}
              select={setWidth}
            />
            <Options
              label="Periode på grafen"
              value={span}
              choices={[
                [30, "30 d"],
                [90, "90 d"],
                [365, "1 år"],
                [99999, "Alle"],
              ]}
              select={setSpan}
            />
          </div>
        </div>
        <ActivityPlot
          rows={agg}
          metric={metric}
          stats={stats}
          width={width}
          span={span}
          label={def.name}
        />
        <div className="row baseline">
          <div>
            <Layers3 size={17} />
            <span>
              Historisk niveau{" "}
              <b>
                {num(stats.low, 2)} til {num(stats.high, 2)} {def.unit} pr. døgn
              </b>
            </span>
          </div>
          <label>
            Referenceperiode
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {opts.map((v) => (
                <option key={v} value={v}>
                  {v} døgn før
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      <div className="below">
        <section className="panel detail">
          <h2>
            <ChartNoAxesCombined size={21} />
            Før og efter Cuba
          </h2>
          <p className="muted">
            Reuters bragte nyheden 28. dec. 2026 kl. 08.17 dansk tid. Sammenligningen bruger kun hele
            måledøgn.
          </p>
          <div className="strip">
            <span>
              Historisk median <small>{dateText(stats.from)} til 28. dec. 2026</small>
            </span>
            <b>{num(stats.median, 2)}</b>
          </div>
          <div className="strip">
            <span>
              Døgn med data efter nyheden <small>Fra 30. dec. 2026</small>
            </span>
            <b>{num(dailyAfter)}</b>
          </div>
          <div className="strip">
            <span>
              {width === 7 ? "Ugevinduer" : "Døgn"} uden for intervallet <small>Efter nyheden</small>
            </span>
            <b>
              {postRows.length
                ? postRows.filter((r) => classify(r.value, stats) !== "inside").length +
                  " af " +
                  postRows.length
                : "Afventer"}
            </b>
          </div>
          <div className="takeaway">
            <Info size={18} />
            <span>
              {hasResult ? (
                <>
                  <b>{verdict[verdictKey]}.</b> Det seneste {width === 1 ? "døgn" : "7-dages snit"}{" "}
                  ligger på {num(current.value, 2)} {def.unit} pr. døgn. En afvigelse kan ikke i sig
                  selv forklare årsagen.
                </>
              ) : last.date < POST ? (
                "Det er for tidligt at vurdere en ændring. Rapporten 29. december overlapper nyheden og holdes ude af sammenligningen."
              ) : width === 7 ? (
                "Et ugesnit kræver syv komplette rapporter i træk efter nyheden."
              ) : (
                "En manglende eller foreløbig måling tæller ikke som nul."
              )}
            </span>
          </div>
          <a className="internal" href="#metode">
            Sådan er det beregnet
          </a>
        </section>
        <News news={news} />
      </div>
      <div className="fine">
        <span>{def.helper}</span>
        <Anchor href={reportUrl(last.ref)}>Se seneste kilde</Anchor>
      </div>
    </>
  );
}
export default function Monitor() {
  const [tab, setTab] = useState("overblik"),
    [copied, mark] = useState(false);
  const { rows, checked, source, error, outdated, news, busy, refresh } = useStreams();
  useEffect(() => {
    const hashChange = () => {
      const t = location.hash.slice(1);
      setTab(Object.keys(nav).includes(t) ? t : "overblik");
      window.scrollTo(0, 0);
    };
    hashChange();
    window.addEventListener("hashchange", hashChange);
    return () => window.removeEventListener("hashchange", hashChange);
  }, []);
  function download() {
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + csv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "taiwan-" + rows.at(-1).date + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      mark(true);
      setTimeout(() => mark(false), 2300);
    } catch {
      window.prompt("Kopiér linket", window.location.href);
    }
  }
  return (
    <>
      <header>
        <div className="shell header">
          <a className="brand" href="#overblik">
            <svg
              viewBox="0 0 42 42"
              width="35"
              height="35"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
            >
              <path d="M37 18a16 16 0 1 1-12-13M30 21a9 9 0 1 1-9-9m0 9L35 7" />
              <circle cx="21" cy="21" r="2" fill="currentColor" />
            </svg>
            Strait Monitor
          </a>
          <nav aria-label="Navigation">
            {Object.entries(nav).map(([v, name]) => (
              <a key={v} href={"#" + v} aria-current={tab === v ? "page" : undefined}>
                {name}
              </a>
            ))}
          </nav>
          <div className="actions">
            <button
              aria-label={copied ? "Link kopieret" : "Kopiér link"}
              title={copied ? "Link kopieret" : "Kopiér link"}
              onClick={share}
            >
              {copied ? <Check size={17} /> : <Share2 size={17} />}
              <span>{copied ? "Kopieret" : "Del"}</span>
            </button>
            <button onClick={download} className="csv">
              <Download size={17} />
              Hent CSV
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {tab === "overblik" ? (
          <Overview
            rows={rows}
            news={news}
            refresh={refresh}
            busy={busy}
            checked={checked}
            error={error}
            outdated={outdated}
          />
        ) : tab === "rapporter" ? (
          <Reports rows={rows} />
        ) : (
          <Method />
        )}
        <div className={"sync " + (error || outdated ? "warn" : "")} role="status">
          <div>
            <i />
            {busy
              ? "Henter rapporter…"
              : error
                ? "Offline · Viser senest gemte data"
                : outdated
                  ? "Forsinket kilde · Se rapportdatoen"
                  : "Automatisk opdatering"}
            {checked && !busy && " · Tjekket kl. " + timeText(checked)}
            {source && !error ? " · " + source : ""}
          </div>
          <button disabled={busy} onClick={refresh}>
            <RefreshCw size={15} className={busy ? "spin" : ""} />
            Opdatér nu
          </button>
        </div>
      </main>
      <footer className="shell">
        <span>Drinor Durmishi · Data Science</span>
        <a href="#metode">Kilder og metode</a>
      </footer>
    </>
  );
}
