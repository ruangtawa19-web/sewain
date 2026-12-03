import { getStatus, validSignature, type MidtransStatus } from "@/lib/midtrans";
import { applyMidtransStatus, paymentsReady } from "@/lib/payments";

// Webhook Midtrans (Payment Notification URL):
//   https://<alamat-website>/api/midtrans/notify
export async function POST(request: Request) {
  if (!paymentsReady) return Response.json({ ok: false, error: "payments not configured" }, { status: 503 });
  const body = (await request.json().catch(() => null)) as MidtransStatus | null;
  if (!body?.order_id) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  if (!validSignature(body)) return Response.json({ ok: false, error: "invalid signature" }, { status: 403 });

  try {
    // Jangan percaya isi notifikasi begitu saja: ambil status asli dari Midtrans.
    const fresh = await getStatus(body.order_id);
    const status = fresh && fresh.status_code !== "404" ? fresh : body;
    const result = await applyMidtransStatus(status);
    return Response.json({ ok: true, result });
  } catch (e) {
    console.error("midtrans notify", e);
    return Response.json({ ok: false }, { status: 500 }); // Midtrans akan mengirim ulang
  }
}

export async function GET() {
  return Response.json({ ok: true, ready: paymentsReady });
}
