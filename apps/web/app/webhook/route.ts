import { handleWebhookIngress } from "@kobudo/worker/ingress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const rawBody = new Uint8Array(await request.arrayBuffer());
  const result = await handleWebhookIngress({
    rawBody,
    signatureSha256: request.headers.get("x-hub-signature-256"),
    eventName: request.headers.get("x-github-event"),
  });

  if (result.kind === "rejected") {
    return Response.json({ error: result.reason }, { status: result.httpStatus });
  }
  if (result.kind === "ignored") {
    return Response.json({ ignored: result.reason }, { status: 202 });
  }
  return Response.json({ jobId: result.jobId, duplicate: result.duplicate }, { status: 202 });
}
