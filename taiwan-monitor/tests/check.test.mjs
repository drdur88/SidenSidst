/**
 * Deterministic tests with no network calls. Run with node --test tests/*.test.mjs.
 * All post-event observations and news items below are synthetic test fixtures.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PRE,
  MIXED,
  POST,
  EVENT,
  DAY,
  MND,
  add,
  end,
  phase,
  expand,
  clean,
  parseCSV,
  parseReporter,
  reportUrl,
  merge,
  series,
  quantile,
  summary,
  classify,
  csv,
} from "../core/analysis.mjs";
import { feeds, extract } from "../core/feed.mjs";

const base = JSON.parse(readFileSync(new URL("../data/baseline.json", import.meta.url), "utf8")).map(
  expand,
);
const now = Date.parse("2027-01-30T00:00:00Z");
const near = (x, y) =>
  assert.ok(Number.isFinite(x) && Math.abs(x - y) < 1e-9, "Expected " + y + ", got " + x);
const fake = (date, air = 1, sea = 2, cross = 0) => ({
  date,
  air,
  sea,
  cross,
  review: false,
  source: "TSW",
});
const future = (n, offset = 0) => Array.from({ length: n }, (_, i) => fake(add(POST, i), i + offset));
const header =
  "report_date,pla_aircraft_sorties,crossed_or_entered,pla_navy_ships,official_ships,mnd_report_url";
const primary = (date, air) =>
  parseCSV(header + "\n" + date + "," + air + ",1,9,2,https://www.mnd.gov.tw/news/plaact/111", now);
const fallback = (date, air, status = "ok") =>
  parseReporter(
    [
      {
        date,
        aircraft_sorties: air,
        crossed_median_line: 1,
        plan_ships: 3,
        official_ships: 2,
        source_url: "https://www.mnd.gov.tw/news/plaact/222",
        status,
      },
    ],
    now,
  );

test("A Taiwan report closes at 06:00 UTC+8. The 29th straddles the announcement", () => {
  assert.deepEqual([PRE, MIXED, POST], ["2026-12-28", "2026-12-29", "2026-12-30"]);
  assert.equal(end(PRE), Date.parse("2026-12-27T22:00:00Z"));
  assert.equal(end(MIXED), Date.parse("2026-12-28T22:00:00Z"));
  assert.equal(end(POST) - DAY, end(MIXED));
  assert.ok(end(PRE) < Date.parse(EVENT) && Date.parse(EVENT) < end(MIXED));
  assert.deepEqual(["2026-12-27", PRE, MIXED, POST, "2027-01-01"].map(phase), [
    "pre",
    "pre",
    "mixed",
    "post",
    "post",
  ]);
  assert.equal(add(POST, 6), "2027-01-05");
});

test("Clock, calendar validity, lower date bound and duplicates are checked before analysis", () => {
  const values = [
    "2023-12-31",
    "2024-02-29",
    "2025-02-29",
    "2026-04-31",
    "2026-0X-12",
    "2026-12-1",
    "2027-01-01",
    PRE,
    MIXED,
  ].map((d) => fake(d));
  assert.deepEqual(
    clean(values, "TSW", end(MIXED) - 1).map((r) => r.date),
    ["2024-02-29", PRE],
  );
  assert.deepEqual(
    clean(values, "TSW", end(MIXED)).map((r) => r.date),
    ["2024-02-29", PRE, MIXED],
  );
  assert.throws(() => clean([fake(PRE), fake(PRE)], "TSW", now), /duplicate/i);
});

test("Frozen sample has 1,093 consecutive dates, three missing navy counts and valid subsets", () => {
  assert.equal(base.length, 1093);
  assert.equal(base.at(-1).date, PRE);
  assert.deepEqual(
    base.filter((r) => r.sea === null).map((r) => r.date),
    ["2024-04-21", "2025-11-12", "2025-11-13"],
  );
  for (const [i, r] of base.entries()) {
    assert.equal(r.date, add("2024-01-01", i));
    assert.ok(Number.isInteger(r.air) && r.air >= 0);
    assert.ok(Number.isInteger(r.cross) && r.cross >= 0 && r.cross <= r.air);
    assert.ok(r.sea === null || (Number.isInteger(r.sea) && r.sea >= 0));
    assert.equal(phase(r.date), "pre");
  }
});

test("Linear empirical quantiles, inclusive boundaries and minimum sample size", () => {
  assert.equal(quantile([], 0.5), null);
  assert.equal(quantile([9], 0.95), 9);
  near(quantile([0, 10, 20], 0.05), 1);
  near(quantile([0, 10, 20], 0.95), 19);
  assert.equal(quantile([0, 1, 5, 6], 0.5), 3);
  const band = { low: 0, high: 9, n: 20 };
  assert.deepEqual(
    [null, 0, 4, 9, 10].map((v) => classify(v, band)),
    ["missing", "inside", "inside", "inside", "above"],
  );
  assert.equal(classify(0, { ...band, low: 1 }), "below");
  assert.equal(classify(5, { ...band, n: 19 }), "missing");
});

// Expected P05, median, P95 values computed independently with NumPy 2.3.5,
// np.percentile(method='linear') after slicing the calendar interval. Each
// rolling sample is an average of seven reports wholly within that interval.
const reference = {
  90: {
    from: "2026-09-30",
    air: [
      [0, 4, 26.75],
      [2.042857142857143, 7.571428571428571, 18.67142857142857],
    ],
    sea: [
      [5, 7, 9],
      [5.164285714285715, 7, 8.528571428571427],
    ],
    cross: [
      [0, 3, 21.2],
      [1.45, 5.428571428571429, 11.507142857142854],
    ],
  },
  365: {
    from: "2025-12-29",
    air: [
      [0, 4, 27.8],
      [1.4285714285714286, 7.571428571428571, 13.571428571428571],
    ],
    sea: [
      [5, 7, 10],
      [5.714285714285714, 7, 8.714285714285714],
    ],
    cross: [
      [0, 3, 19.8],
      [1.1285714285714288, 5.285714285714286, 10.442857142857138],
    ],
  },
};
const finalBefore = { air: [0, 57 / 7], sea: [6, 42 / 7], cross: [0, 47 / 7] };

for (const days of [90, 365])
  for (const key of ["air", "sea", "cross"]) {
    test(days + "-day reference for " + key + " matches independent daily and 7-day estimates", () => {
      for (const [idx, width] of [1, 7].entries()) {
        const points = series(base, key, width);
        const s = summary(points, days, width);
        assert.equal(s.from, reference[days].from);
        assert.equal(s.until, PRE);
        assert.equal(s.n, days - width + 1);
        const triple = [s.low, s.median, s.high];
        reference[days][key][idx].forEach((value, i) => near(triple[i], value));
        near(points.at(-1).value, finalBefore[key][idx]);
        assert.equal(classify(points.at(-1).value, s), "inside");
      }
    });
  }

test("A large mixed-day observation remains labelled and never affects either rolling sample", () => {
  const changed = [...base, fake(MIXED, 99999, 99999, 99999), ...future(8, 1)];
  const day = series(changed, "air").find((r) => r.date === MIXED);
  assert.equal(day.phase, "mixed");
  assert.equal(day.raw, 99999);
  const post = series(changed, "air", 7).filter((r) => r.date >= MIXED);
  assert.deepEqual(
    post.map((r) => r.value),
    [null, null, null, null, null, null, null, 4, 5],
  );
  assert.equal(post[7].date, "2027-01-05");
  for (const key of ["air", "sea", "cross"])
    for (const width of [1, 7]) {
      const before = summary(series(base, key, width), 90, width);
      assert.deepEqual(summary(series(changed, key, width), 90, width), before);
    }
});

test("No report, provisional report and missing metric each break a seven-day window; zero is retained", () => {
  for (const kind of ["absent", "provisional", "missing"]) {
    const rows = future(15);
    if (kind === "absent") rows.splice(7, 1);
    if (kind === "provisional") rows[7].review = true;
    if (kind === "missing") rows[7].air = null;
    const points = series(rows, "air", 7);
    assert.equal(points.length, 15);
    assert.equal(points[0].raw, 0);
    assert.equal(points[6].value, 3);
    assert.equal(points[7].raw, null);
    assert.equal(points[7].review, kind === "provisional");
    assert.ok(points.slice(7, 14).every((p) => p.value === null));
    assert.equal(points[14].value, 11);
    if (kind === "missing") assert.equal(series(rows, "sea", 7)[7].value, 2);
  }
});

test("An earlier point outside the baseline cannot leak into its first valid rolling value", () => {
  const rows = Array.from({ length: 31 }, (_, i) => fake(add(PRE, i - 30), i ? 2 : 90000));
  const stats = summary(series(rows, "air", 7), 30, 7);
  assert.equal(stats.n, 24);
  assert.deepEqual([stats.low, stats.median, stats.high], [2, 2, 2]);
  rows[15].review = true;
  assert.equal(summary(series(rows, "air", 7), 30, 7).n, 17);
});

test("Validation preserves measured zeros and rejects invalid numerical inputs or impossible subsets", () => {
  for (const invalid of ["", null, undefined, " ", false, -1, 1.5, "1e3", "na", Infinity, 100001]) {
    const [r] = clean([{ ...fake(POST, 0, 0, 1), air: invalid }], "TSW", now);
    assert.deepEqual([r.air, r.sea, r.cross], [null, 0, null]);
  }
  assert.deepEqual(clean([fake(POST, null, null)], "TSW", now), []);
  const [zero, invalid] = clean([fake(POST, "0", "0", "0"), fake(add(POST, 1), 2, 3, 4)], "TSW", now);
  assert.deepEqual([zero.air, zero.sea, zero.cross], [0, 0, 0]);
  assert.equal(invalid.cross, null);
});

test("CSV source uses field names, handles CRLF and missing counts, and ignores malformed rows", () => {
  const input = [
    "\uFEFFmnd_report_url,pla_aircraft_sorties,report_date,pla_navy_ships,crossed_or_entered,official_ships",
    'https://www.mnd.gov.tw/En/News/PLAAct/88581,"0",2026-12-28,6,0,9',
    ",5,2026-12-27,,3,2",
    "malformed,line",
  ].join("\r\n");
  const rows = parseCSV(input, now);
  assert.deepEqual(
    rows.map((r) => [r.date, r.air, r.sea, r.cross, r.ref]),
    [
      ["2026-12-27", 5, null, 3, null],
      [PRE, 0, 6, 0, "88581"],
    ],
  );
  assert.throws(() => parseCSV("date,air,sea", now), /schema/i);
  assert.throws(() => parseReporter({ data: [] }, now), /schema/i);
});

test("Fallback flags unresolved reports and exposes only validated MND source identifiers", () => {
  for (const status of ["ok", "reviewed", "needs_review", "unknown"]) {
    const [r] = fallback(POST, 11, status);
    assert.deepEqual([r.source, r.air, r.sea, r.cross, r.ref], ["TR", 11, 3, 1, "222"]);
    assert.equal(r.review, !["ok", "reviewed"].includes(status));
  }
  const [bad] = clean(
    [{ ...fake(POST), url: "https://www.mnd.gov.tw.fake.example/news/plaact/111" }],
    "TSW",
    now,
  );
  assert.equal(bad.ref, null);
  assert.equal(reportUrl(bad.ref), MND);
  assert.equal(reportUrl("123?other"), MND);
  assert.equal(reportUrl("123"), "https://www.mnd.gov.tw/news/plaact/123");
});

test("Merge freezes history, prefers primary in either order and allows same-source corrections", () => {
  const snapshot = base.slice(-2);
  const tsw = [...primary(PRE, 999), ...primary(POST, 10)];
  const tr = [
    ...fallback(PRE, 888),
    ...fallback(MIXED, 4),
    ...fallback(POST, 8),
    ...fallback(add(POST, 1), 9),
  ];
  const a = merge(snapshot, tsw, tr);
  assert.deepEqual(a, merge(snapshot, tr, tsw));
  assert.deepEqual(a.slice(0, 2), snapshot);
  assert.deepEqual(
    a.slice(2).map((r) => [r.date, r.source, r.air]),
    [
      [MIXED, "TR", 4],
      [POST, "TSW", 10],
      [add(POST, 1), "TR", 9],
    ],
  );
  assert.deepEqual(merge(snapshot, [], []), snapshot);
  assert.equal(merge(a, primary(POST, 11)).find((r) => r.date === POST).air, 11);
  assert.equal(merge(a, fallback(add(POST, 1), 12)).at(-1).air, 12);
  assert.equal(merge(a, fallback(POST, 99)).find((r) => r.date === POST).air, 10);
});

test("CSV export preserves zeros, nulls, phase labels and data provenance", () => {
  const rows = [base.at(-1), fake(MIXED, 0, null, 0), ...fallback(POST, 5, "needs_review")];
  const lines = csv(rows)
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.split(","));
  assert.equal(lines.length, 4);
  assert.ok(lines.every((row) => row.length === 8));
  assert.deepEqual(
    lines.slice(1).map((row) => row[4]),
    ["pre", "mixed", "post"],
  );
  assert.deepEqual(lines[2].slice(1, 4), ["0", "", "0"]);
  assert.deepEqual(lines[3].slice(5), ["TR", "true", "https://www.mnd.gov.tw/news/plaact/222"]);
});

const tw = feeds.find((f) => f.host === "focustaiwan.tw");
const us = feeds.find((f) => f.host === "news.usni.org");
const rss = (items) => '<rss version="2.0"><channel>' + items.join("") + "</channel></rss>";
function item(title, url, when = now) {
  const stamp = typeof when === "string" ? when : new Date(when).toUTCString();
  return (
    "<item><title>" + title + "</title><link>" + url + "</link><pubDate>" + stamp + "</pubDate></item>"
  );
}

test("RSS parser strips formatting, decodes entities, matches topics by feed, and retains timestamps", () => {
  const url = "https://focustaiwan.tw/test";
  const xml = rss([
    item("<![CDATA[<em>PLA</em> &amp; navy &#8211; Taiwan&#8217;s report]]>", url, now - 60_000),
    item("An unrelated sports result", url),
  ]);
  assert.deepEqual(extract(xml, tw, now), [
    {
      title: "PLA & navy - Taiwan's report",
      url,
      source: tw.name,
      time: now - 60_000,
    },
  ]);
  assert.equal(
    extract(rss([item("Western Pacific Pulse", "https://news.usni.org/test")]), us, now).length,
    1,
  );
  assert.throws(() => extract("<html>Unavailable</html>", tw, now), /RSS/i);
});

test("RSS only accepts HTTPS links on the expected host and rejects embedded login details", () => {
  const urls = [
    "http://focustaiwan.tw/story",
    "https://focustaiwan.tw.example/story",
    "https://other.example@focustaiwan.tw/story",
    "https://u:pw@focustaiwan.tw/story",
    "https://news.usni.org/story",
    "https://focustaiwan.tw:8443/story",
    "javascript:void(0)",
    "/relative/story",
    "",
  ];
  assert.deepEqual(extract(rss(urls.map((url) => item("PLA <b>report</b>", url))), tw, now), []);
});

test("RSS excludes old, invalid, future-dated or oversized headlines and permits boundary timestamps", () => {
  const url = "https://focustaiwan.tw/test";
  const rows = [now - 14 * DAY - 1000, now - 14 * DAY, now + 300_000, now + 301_000, "not a date"].map(
    (t) => item("Military news", url, t),
  );
  rows.push(item("PLA " + "x".repeat(300), url));
  assert.deepEqual(
    extract(rss(rows), tw, now).map((r) => r.time),
    [now - 14 * DAY, now + 300_000],
  );
});
