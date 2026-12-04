import { getStatus, type MidtransStatus } from "@/lib/midtrans";
import { applyMidtransStatus, paymentsReady } from "@/lib/payments";

// Webhook Midtrans (Payment Notification URL):
//   https://<alamat-website>/api/midtrans/notify
export async function POST(request: Request) {
  if (!paymentsReady) return Response.json({ ok: false, error: "payments not configured" }, { status: 503 });
  const body = (await request.json().catch(() => null)) as MidtransStatus | null;
  if (!body?.order_id) return Response.json({ ok: true, ignored: "no order_id" });

  try {
    // Isi notifikasi TIDAK dipercaya: status selalu diambil ulang dari API Midtrans
    // memakai Server Key kita. (Tanda tangan tidak dipakai karena akun bisa punya
    // beberapa Server Key.) Notifikasi tes / pesanan yang tidak dikenal diabaikan.
    const fresh = await getStatus(body.order_id);
    if (!fresh || fresh.status_code === "404" || fresh.order_id !== body.order_id) {
      return Response.json({ ok: true, ignored: "unknown order" });
    }
    const result = await applyMidtransStatus(fresh);
    return Response.json({ ok: true, result });
  } catch (e) {
    console.error("midtrans notify", e);
    return Response.json({ ok: false }, { status: 500 }); // Midtrans akan mengirim ulang
  }
}

export async function GET() {
  return Response.json({ ok: true, ready: paymentsReady });
}
