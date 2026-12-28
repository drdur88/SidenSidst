import { parseCSV, SOURCE, PRE } from "../../../core/analysis.mjs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const reply = await fetch(SOURCE, { signal: AbortSignal.timeout(8500), cache: "no-store" });
    if (!reply.ok) throw Error();
    const text = await reply.text();
    const reports = parseCSV(text);
    if (reports.length < 1000 || reports.at(-1)!.date < PRE) throw Error();
    return new Response(text, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=600",
      },
    });
  } catch {
    return Response.json(
      { message: "Source unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
