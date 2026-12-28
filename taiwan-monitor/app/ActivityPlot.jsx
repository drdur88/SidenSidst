"use client";
import { useEffect, useRef, useState } from "react";
import { MIXED, POST, add, classify } from "../core/analysis.mjs";

export const num = (v, d = 1) =>
  v == null ? "—" : Number(v).toLocaleString("da-DK", { maximumFractionDigits: d });
const months = [
  "jan.",
  "feb.",
  "mar.",
  "apr.",
  "maj",
  "jun.",
  "jul.",
  "aug.",
  "sep.",
  "okt.",
  "nov.",
  "dec.",
];
export const dateText = (iso, year = true) =>
  iso
    ? Number(iso.slice(8, 10)) +
      ". " +
      months[Number(iso.slice(5, 7)) - 1] +
      (year ? " " + iso.slice(0, 4) : "")
    : "";
export const periods = { pre: "Før nyheden", mixed: "Overlap", post: "Efter nyheden" };
export const verdict = {
  above: "Over intervallet",
  below: "Under intervallet",
  inside: "Inden for intervallet",
  missing: "Mangler data",
};
export const codes = { air: "#5de0bb", sea: "#72b9ff", cross: "#b19cff" };
function pathParts(rows, X, Y) {
  const paths = [];
  let current = [];
  rows.forEach((v, i) => {
    if (v.value == null) {
      if (current.length) paths.push(current);
      current = [];
    } else current.push([X(i), Y(v.value)]);
  });
  if (current.length) paths.push(current);
  return paths;
}
const line = (part) => "M" + part.map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join("L");
export function Spark({ points, color, id }) {
  const max = Math.max(1, ...points.map((r) => r.value ?? 0));
  const paths = pathParts(
    points,
    (i) => 2 + (124 * i) / Math.max(1, points.length - 1),
    (v) => 43 - (v / max) * 39,
  );
  return (
    <svg viewBox="0 0 128 46" className="spark" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop stopColor={color} stopOpacity=".22" />
          <stop offset="100%" stopColor={color} stopOpacity=".01" />
        </linearGradient>
      </defs>
      {paths.map((p, i) => (
        <g key={i}>
          <path d={line(p) + " V45 H" + p[0][0] + "Z"} fill={"url(#" + id + ")"} />
          <path d={line(p)} stroke={color} strokeLinejoin="round" fill="none" strokeWidth="1.7" />
        </g>
      ))}
    </svg>
  );
}
export default function ActivityPlot({ rows, stats, metric, width, span, label }) {
  const wrap = useRef(null);
  const [W, setW] = useState(1090),
    [chosen, pick] = useState(null);
  useEffect(() => {
    const obs = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 0) setW(Math.round(e.contentRect.width));
    });
    obs.observe(wrap.current);
    return () => obs.disconnect();
  }, []);
  useEffect(() => pick(null), [span, metric, width]);
  const data = rows.slice(-span);
  const mobile = W < 620,
    H = mobile ? 249 : 280;
  const L = mobile ? 30 : 41,
    R = W - (mobile ? 12 : 19),
    T = 36,
    B = H - 35;
  const n = data.length;
  // Reserve a small margin between the last pre-event observation and the event rule.
  const preOnly = data.at(-1).date < MIXED;
  const X = (i) => L + (R - L) * (i / (n - 1 + (preOnly ? Math.max(1, (n - 1) * 0.025) : 0)));
  const max = Math.max(1, stats.high, ...data.map((r) => r.value ?? 0));
  const gap =
    [
      1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100, 200, 500, 1000, 2000, 5000, 10000,
      25000,
    ].find((a) => a * 5 >= max) || Math.ceil(max / 5);
  const yMax = gap * 5;
  const Y = (v) => B - ((B - T) * v) / yMax;
  const paths = pathParts(data, X, Y);
  const color = codes[metric],
    index = chosen === null ? null : Math.min(chosen, n - 1),
    point = data[index];
  const mix = data.findIndex((r) => r.date === MIXED);
  const eventX = preOnly ? R : mix >= 0 ? X(mix) : null;
  const ticks = mobile ? 3 : W < 850 ? 5 : 7;
  const pos = (i) => Math.max(0, Math.min(n - 1, Math.round(i)));
  const mouse = (e) => {
    const box = wrap.current.getBoundingClientRect();
    pick(pos((e.clientX - box.left - L) / (X(1) - L)));
  };
  const keystroke = (e) => {
    const c = index ?? n - 1;
    const next = {
      ArrowLeft: c - 1,
      ArrowRight: c + 1,
      Home: 0,
      End: n - 1,
      PageUp: c + 7,
      PageDown: c - 7,
    };
    if (e.key === "Escape") {
      pick(null);
      return;
    }
    if (e.key in next) {
      e.preventDefault();
      pick(pos(next[e.key]));
    }
  };
  const end = data[n - 1];
  const outside = point && classify(point.value, stats);
  return (
    <>
      <div
        className="plot"
        ref={wrap}
        role="slider"
        tabIndex={0}
        aria-label={label + " pr. døgn. Vælg rapport med piletaster."}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={index ?? n - 1}
        aria-valuetext={dateText((point || end).date) + ", " + num((point || end).value)}
        onPointerMove={mouse}
        onPointerDown={mouse}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") pick(null);
        }}
        onKeyDown={keystroke}
        onBlur={() => pick(null)}
      >
        <svg width="100%" height={H} viewBox={"0 0 " + W + " " + H} aria-hidden="true">
          <defs>
            <linearGradient id="wash" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop stopColor={color} stopOpacity=".29" />
              <stop offset="100%" stopColor={color} stopOpacity=".012" />
            </linearGradient>
          </defs>
          <rect
            x={L}
            width={R - L}
            y={Y(stats.high)}
            height={Math.max(1, Y(stats.low) - Y(stats.high))}
            fill="#87acc9"
            opacity=".115"
          />
          {[...new Array(6)].map((_, i) => (
            <g key={i}>
              <line
                x1={L}
                y1={Y(i * gap)}
                x2={R}
                y2={Y(i * gap)}
                stroke="#2b3c47"
                strokeWidth="1"
                strokeDasharray={i ? "2 5" : "none"}
              />
              <text x={L - 10} y={Y(i * gap) + 4} textAnchor="end">
                {num(i * gap)}
              </text>
            </g>
          ))}
          <path
            d={"M" + L + " " + Y(stats.median) + "H" + R}
            stroke="#b3c6d6"
            strokeDasharray="5 6"
            opacity=".9"
          />
          {paths.map((p, i) => (
            <g key={i}>
              <path d={line(p) + " V" + B + " H" + p[0][0] + " Z"} fill="url(#wash)" />
              {p.length === 1 ? (
                <circle cx={p[0][0]} cy={p[0][1]} r="3" fill={color} />
              ) : (
                <path
                  d={line(p)}
                  stroke={color}
                  strokeLinejoin="round"
                  strokeWidth={span > 180 ? 1.7 : 2.5}
                  fill="none"
                />
              )}
            </g>
          ))}
          {data.map((r, i) =>
            r.value !== null && r.phase !== "mixed" && (r.value > stats.high || r.value < stats.low) ? (
              <circle
                key={i}
                cx={X(i)}
                cy={Y(r.value)}
                r={span > 180 ? 2.3 : 4}
                fill="#ffb562"
                stroke="#101c25"
                strokeWidth="1.2"
              />
            ) : null,
          )}
          {eventX !== null && (
            <g>
              <line
                x1={eventX}
                x2={eventX}
                y1="31"
                y2={B}
                stroke="#ffba76"
                strokeWidth="1.3"
                strokeDasharray="4 4"
              />
              <text
                x={eventX > W / 2 ? eventX - 2 : eventX + 2}
                y="19"
                textAnchor={eventX > W / 2 ? "end" : "start"}
                className="eventLabel"
              >
                Cuba · 28. dec. 2026
              </text>
              <circle cx={eventX} cy={31} r="3" fill="#ffba76" />
            </g>
          )}
          {end.value !== null && (
            <g>
              <circle cx={X(n - 1)} cy={Y(end.value)} r="9" fill={color} opacity=".16" />
              <circle
                cx={X(n - 1)}
                cy={Y(end.value)}
                r="4.3"
                fill={end.value > stats.high || end.value < stats.low ? "#ffb562" : color}
                stroke="#0f1b23"
                strokeWidth="1.6"
              />
            </g>
          )}
          {Array.from({ length: ticks }, (_, j) => {
            const i = Math.round(((n - 1) * j) / (ticks - 1));
            return (
              <text
                key={i}
                x={X(i)}
                y={B + 26}
                textAnchor={j === 0 ? "start" : j === ticks - 1 ? "end" : "middle"}
              >
                {span > 366
                  ? dateText(data[i].date).split(" ").slice(1).join(" ")
                  : dateText(data[i].date, false)}
              </text>
            );
          })}
          {point && (
            <g>
              <line x1={X(index)} x2={X(index)} y1={T} y2={B} stroke="#bdced9" opacity=".65" />
              {point.value !== null && (
                <circle
                  cx={X(index)}
                  cy={Y(point.value)}
                  r="5"
                  fill={color}
                  stroke="#0a131c"
                  strokeWidth="2"
                />
              )}
            </g>
          )}
        </svg>
        {point && (
          <div
            className="tip"
            style={{
              left: Math.max(0, Math.min(W - 190, X(index) + (X(index) > W * 0.55 ? -204 : 14))),
            }}
          >
            <span>{dateText(point.date)}</span>
            <strong style={{ color }}>
              {point.value == null ? "Ingen måling" : num(point.value, 2)}
            </strong>
            <span>
              {point.review
                ? "Afventer kontrol"
                : point.phase === "mixed"
                  ? "Udeladt fra før og efter"
                  : verdict[outside]}
            </span>
            <span>{periods[point.phase]}</span>
          </div>
        )}
      </div>
      <div className="chartLegend">
        <span>
          <i className="keyline" style={{ background: color }} />
          {width === 7 ? "7-dages snit" : "Døgnmåling"}
        </span>
        <span>
          <i className="dash" />
          Median {num(stats.median)}
        </span>
        <span>
          <i className="band" />
          Midterste 90 %
        </span>
        <span>
          <i className="orange" />
          Uden for intervallet
        </span>
      </div>
    </>
  );
}
