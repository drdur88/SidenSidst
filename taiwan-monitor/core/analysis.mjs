/** All keys are report dates in Asia/Taipei, not timestamps of press releases.
 * A report dated D covers [D-1 06:00, D 06:00) = [D-2 22:00Z,D-1 22:00Z).
 */
export const EVENT = "2026-12-28T07:17:35Z";
export const EVENT_LINK =
  "https://www.reuters.com/world/americas/trump-says-us-military-launched-precision-strike-against-cuba-2026-12-28/";
export const SOURCE = "https://taiwanstraitwatch.org/data/daily.csv";
export const ALT = "https://pla-tracker.twreporter.org/api/v1/taiwan/daily-summary.json";
export const MND = "https://www.mnd.gov.tw/en/news/PlaactList";
export const DAY = 86400000;
export const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const add = (date, n) => iso(Date.parse(date) + n * DAY);
export const end = (date) => Date.parse(date) - 2 * 3600000;
export const PRE = iso(Date.parse(EVENT) + 2 * 3600000);
export const MIXED = add(PRE, 1);
export const POST = add(PRE, 2);
export const phase = (date) =>
  end(date) <= Date.parse(EVENT) ? "pre" : end(date) - DAY >= Date.parse(EVENT) ? "post" : "mixed";
export const keys = ["air", "sea", "cross"];
export const reportUrl = (ref) =>
  ref && /^\d+$/.test(ref) ? "https://www.mnd.gov.tw/news/plaact/" + ref : MND;
export const expand = (row) => ({
  date: row[0],
  air: row[1],
  sea: row[2],
  cross: row[3],
  ref: row[4],
  source: "TSW",
  review: false,
});
const num = (n) =>
  (typeof n === "number" || (typeof n === "string" && /^\d+$/.test(n))) &&
  Number.isSafeInteger(+n) &&
  +n >= 0 &&
  +n <= 100000
    ? +n
    : null;
const id = (url) =>
  String(url ?? "").match(/^https:\/\/www\.mnd\.gov\.tw\/(?:en\/)?news\/plaact\/(\d+)\/?$/i)?.[1] ??
  null;
export function clean(raw, source, now = Date.now()) {
  const out = new Map();
  for (const item of raw) {
    const date = item.date;
    if (
      typeof date !== "string" ||
      !/^20\d\d-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      iso(date) !== date ||
      end(date) > now ||
      date < "2024-01-01"
    )
      continue;
    const air = num(item.air),
      sea = num(item.sea),
      cross = num(item.cross);
    if (air === null && sea === null) continue;
    if (out.has(date)) throw new Error("Duplicate report");
    out.set(date, {
      date,
      air,
      sea,
      cross: air === null || cross > air ? null : cross,
      ref: id(item.url),
      source,
      review: !!item.review,
    });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
export function parseCSV(csv, now) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const fields = header.replace(/^\uFEFF/, "").split(",");
  const wanted = [
    "report_date",
    "pla_aircraft_sorties",
    "pla_navy_ships",
    "crossed_or_entered",
    "mnd_report_url",
  ];
  const indexes = wanted.map((k) => fields.indexOf(k));
  if (indexes.includes(-1)) throw new Error("New CSV schema");
  return clean(
    lines.map((line) => {
      const list = line.split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
      if (list.length !== fields.length) return {};
      const [date, air, sea, cross, url] = indexes.map((i) => list[i]);
      return { date, air, sea, cross, url };
    }),
    "TSW",
    now,
  );
}
export function parseReporter(raw, now) {
  if (!Array.isArray(raw)) throw new Error("New JSON schema");
  return clean(
    raw.map((r) => ({
      date: r.date,
      air: r.aircraft_sorties,
      sea: r.plan_ships,
      cross: r.crossed_median_line,
      url: r.source_url,
      review: !["ok", "reviewed"].includes(r.status),
    })),
    "TR",
    now,
  );
}
// Keep the pre-event reference reproducible. Later rows can be revised by
// their original source. Prefer the primary TSW when it covers a given date.
export function merge(base, ...feeds) {
  const lookup = new Map(base.map((row) => [row.date, row]));
  for (const series of feeds)
    for (const r of series) {
      if (r.date <= PRE) continue;
      const prev = lookup.get(r.date);
      if (prev?.source === "TSW" && r.source === "TR") continue;
      lookup.set(r.date, r);
    }
  return [...lookup.values()].sort((a, b) => a.date.localeCompare(b.date));
}
export function series(rows, key, width = 1) {
  const lookup = new Map(rows.map((r) => [r.date, r]));
  const a = [];
  for (let t = Date.parse(rows[0].date); t <= Date.parse(rows.at(-1).date); t += DAY) {
    const date = iso(t),
      row = lookup.get(date);
    const complete = row && !row.review ? (row[key] ?? null) : null;
    const i = a.length;
    let value = complete;
    if (width > 1) {
      const last = a
        .slice(Math.max(0, i - width + 1))
        .map((x) => x.raw)
        .concat(complete);
      // Do not mix pre- and post-announcement observations in any rolling mean.
      value =
        last.length === width &&
        !last.includes(null) &&
        phase(date) === phase(iso(t - (width - 1) * DAY)) &&
        phase(date) !== "mixed"
          ? last.reduce((a, b) => a + b) / width
          : null;
    }
    a.push({ date, raw: complete, value, phase: phase(date), review: !!row?.review });
  }
  return a;
}
export function quantile(sorted, p) {
  if (!sorted.length) return null;
  const x = p * (sorted.length - 1),
    lo = Math.floor(x);
  return sorted[lo] + (x - lo) * (sorted[Math.ceil(x)] - sorted[lo]);
}
export function summary(data, days, width = 1) {
  const from = add(PRE, 1 - days);
  const lo = add(from, width - 1);
  const sorted = data
    .filter((r) => r.date >= lo && r.date <= PRE && r.value !== null)
    .map((r) => r.value)
    .sort((a, b) => a - b);
  const q = (p) => quantile(sorted, p);
  return { from, until: PRE, n: sorted.length, low: q(0.05), median: q(0.5), high: q(0.95) };
}
export function classify(v, s) {
  if (v === null || s.n < 20) return "missing";
  return v < s.low ? "below" : v > s.high ? "above" : "inside";
}
export function csv(rows) {
  const header =
    "report_date_taipei,aircraft_sorties,navy_ships,median_line_or_adiz,period,source,provisional,report_url";
  return (
    [
      header,
      ...rows.map((r) =>
        [r.date, r.air, r.sea, r.cross, phase(r.date), r.source, r.review, reportUrl(r.ref)].join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}
