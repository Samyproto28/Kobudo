export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return Response.json(
    { ok: true, service: "kobudo-web" },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
