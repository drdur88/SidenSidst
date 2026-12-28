import { extract, feeds } from "../../../core/feed.mjs";
export const dynamic = "force-dynamic";
export async function GET() {
  const results = await Promise.allSettled(
    feeds.map(async (feed) => {
      const res = await fetch(feed.url, { signal: AbortSignal.timeout(7000), cache: "no-store" });
      if (!res.ok) throw Error();
      return extract(await res.text(), feed);
    }),
  );
  const ok = results.filter((s) => s.status === "fulfilled");
  const items = ok
    .flatMap((s) => s.value)
    .sort((a, b) => b.time - a.time)
    .slice(0, 6);
  return Response.json(
    { items, feeds: ok.length, checked: new Date().toISOString() },
    {
      status: ok.length ? 200 : 503,
      headers: { "Cache-Control": ok.length ? "public, max-age=180, s-maxage=300" : "no-store" },
    },
  );
}
