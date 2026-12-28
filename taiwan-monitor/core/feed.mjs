export const feeds = [
  {
    name: "Focus Taiwan",
    host: "focustaiwan.tw",
    url: "https://feeds.feedburner.com/rsscna/engnews",
    match:
      /\b(PLA|airspace|naval|navy|defen[cs]e|military|aircraft carrier|warships?|taiwan strait|maritime|coast guard|[Dd]rone|blockade|incursions?|missiles?|fighter jets?|anti-ship)\b/i,
  },
  {
    name: "USNI News",
    host: "news.usni.org",
    url: "https://news.usni.org/feed",
    match: /taiwan|western pacific pulse|taiwanese|east china sea/i,
  },
];
function field(item, key) {
  const body =
    item.match(new RegExp("<" + key + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + key + ">", "i"))?.[1] ?? "";
  return body
    .trim()
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#(?:8217|39);|&apos;/g, "'")
    .replace(/&#8211;/g, "-")
    .trim();
}
// Plain titles and trusted canonical links only. Headlines never enter the calculations.
export function extract(xml, feed, now = Date.now()) {
  if (!/<rss[\s>]/i.test(xml)) throw Error("RSS unavailable");
  const found = [];
  for (const [, body] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const title = field(body, "title");
    const time = Date.parse(field(body, "pubDate"));
    if (
      !Number.isFinite(time) ||
      time > now + 5 * 60000 ||
      now - time > 14 * 86400000 ||
      !feed.match.test(title) ||
      title.length > 300
    )
      continue;
    let url;
    try {
      url = new URL(field(body, "link"));
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.host !== feed.host || url.username || url.password) continue;
    found.push({ title, url: url.href, source: feed.name, time });
  }
  return found;
}
