import { createHash } from "node:crypto";

// Midtrans: sandbox (uang uji coba) kecuali MIDTRANS_IS_PRODUCTION=true.
const SERVER_KEY = process.env.MIDTRANS_SERVER_KEY ?? "";
export const MIDTRANS_PROD = process.env.MIDTRANS_IS_PRODUCTION === "true";
export const hasMidtrans = Boolean(SERVER_KEY);

const SNAP_URL = MIDTRANS_PROD
  ? "https://app.midtrans.com/snap/v1/transactions"
  : "https://app.sandbox.midtrans.com/snap/v1/transactions";
const API = MIDTRANS_PROD ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";

const headers = () => ({
  Accept: "application/json",
  "Content-Type": "application/json",
  Authorization: "Basic " + Buffer.from(SERVER_KEY + ":").toString("base64"),
});

export type SnapBooking = {
  code: string;
  item_title: string;
  days: number;
  price_per_day: number;
  deposit: number;
  total_amount: number;
  expires_at: string;
};

export async function createSnap(
  b: SnapBooking,
  customer: { name: string; email?: string | null; phone?: string | null },
  finishUrl: string
): Promise<{ token: string; redirect_url: string }> {
  const minutesLeft = Math.max(5, Math.floor((new Date(b.expires_at).getTime() - Date.now()) / 60000));
  const items = [
    { id: "sewa", price: b.price_per_day, quantity: b.days, name: `Sewa ${b.item_title}`.slice(0, 50) },
    ...(b.deposit > 0 ? [{ id: "deposit", price: b.deposit, quantity: 1, name: "Deposit (dikembalikan)" }] : []),
  ];
  const res = await fetch(SNAP_URL, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      transaction_details: { order_id: b.code, gross_amount: b.total_amount },
      item_details: items,
      customer_details: {
        first_name: customer.name.slice(0, 50) || "Penyewa",
        email: customer.email ?? undefined,
        phone: customer.phone ?? undefined,
      },
      callbacks: { finish: finishUrl },
      expiry: { unit: "minutes", duration: minutesLeft },
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) {
    throw new Error("Midtrans Snap: " + (data.error_messages?.join(", ") ?? res.status));
  }
  return { token: data.token, redirect_url: data.redirect_url };
}

export type MidtransStatus = {
  order_id: string;
  status_code: string;
  gross_amount: string;
  transaction_status: string;
  fraud_status?: string;
  payment_type?: string;
  transaction_id?: string;
  signature_key?: string;
};

/** Status transaksi langsung dari Midtrans (sumber kebenaran). null kalau belum ada transaksi. */
export async function getStatus(orderId: string): Promise<MidtransStatus | null> {
  const res = await fetch(`${API}/v2/${encodeURIComponent(orderId)}/status`, { headers: headers(), cache: "no-store" });
  const data = (await res.json().catch(() => null)) as MidtransStatus | null;
  if (!data || !data.transaction_status) return null;
  return data;
}

/** Cek tanda tangan notifikasi: sha512(order_id + status_code + gross_amount + server_key). */
export function validSignature(n: MidtransStatus) {
  if (!n.signature_key) return false;
  const expect = createHash("sha512").update(n.order_id + n.status_code + n.gross_amount + SERVER_KEY).digest("hex");
  return expect === n.signature_key;
}

/** Ubah status Midtrans jadi status sederhana untuk database. */
export function normalizeStatus(s: MidtransStatus) {
  if (s.transaction_status === "capture") return s.fraud_status === "accept" ? "capture" : "pending";
  return s.transaction_status;
}

// Metode yang bisa refund otomatis lewat API (lainnya, misal transfer bank/VA: manual oleh admin).
const DIRECT_REFUND = ["gopay", "qris", "shopeepay", "credit_card", "akulaku", "kredivo"];
const NORMAL_REFUND = ["dana", "ovo"];

export async function refund(orderId: string, paymentType: string | null, amount: number, key: string, reason: string) {
  const type = paymentType ?? "";
  const path = DIRECT_REFUND.includes(type) ? "refund/online/direct" : NORMAL_REFUND.includes(type) ? "refund" : null;
  if (!path) return { ok: false as const, reason: "unsupported" };
  try {
    const res = await fetch(`${API}/v2/${encodeURIComponent(orderId)}/${path}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ refund_key: key, amount, reason: reason.slice(0, 250) }),
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (String(data.status_code) === "200") {
      return { ok: true as const, ref: String(data.refund_chargeback_id ?? data.refund_key ?? key) };
    }
    return { ok: false as const, reason: String(data.status_message ?? data.status_code ?? res.status) };
  } catch (e) {
    return { ok: false as const, reason: String(e) };
  }
}
