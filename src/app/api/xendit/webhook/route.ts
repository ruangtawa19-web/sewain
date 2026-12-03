import { getInvoice, validCallbackToken, type XenditInvoice } from "@/lib/xendit";
import { applyInvoice, paymentsReady } from "@/lib/payments";

// Webhook Xendit (Invoice paid/expired):
//   https://<alamat-website>/api/xendit/webhook
export async function POST(request: Request) {
  if (!paymentsReady) return Response.json({ ok: false, error: "payments not configured" }, { status: 503 });
  if (!validCallbackToken(request.headers.get("x-callback-token"))) {
    return Response.json({ ok: false, error: "invalid token" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as XenditInvoice | null;
  if (!body?.id || !body.external_id) return Response.json({ ok: true, ignored: true });

  try {
    // Jangan percaya isi webhook begitu saja: ambil status asli dari Xendit.
    const fresh = await getInvoice(body.id);
    const result = await applyInvoice(fresh ?? body);
    return Response.json({ ok: true, result });
  } catch (e) {
    console.error("xendit webhook", e);
    return Response.json({ ok: false }, { status: 500 }); // Xendit akan mengirim ulang
  }
}

export async function GET() {
  return Response.json({ ok: true, ready: paymentsReady });
}
