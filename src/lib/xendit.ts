// Xendit (Invoice API). Mode tes atau live ditentukan oleh secret key:
//   xnd_development_...  = mode tes (uang uji coba)
//   xnd_production_...   = live (uang sungguhan)
const SECRET_KEY = process.env.XENDIT_SECRET_KEY ?? "";
const CALLBACK_TOKEN = process.env.XENDIT_CALLBACK_TOKEN ?? "";
const API = "https://api.xendit.co";

export const hasXendit = Boolean(SECRET_KEY && CALLBACK_TOKEN);
export const XENDIT_LIVE = SECRET_KEY.startsWith("xnd_production");

const headers = (extra: Record<string, string> = {}) => ({
  Accept: "application/json",
  "Content-Type": "application/json",
  Authorization: "Basic " + Buffer.from(SECRET_KEY + ":").toString("base64"),
  ...extra,
});

export type PayBooking = {
  code: string;
  item_title: string;
  days: number;
  price_per_day: number;
  deposit: number;
  total_amount: number;
  expires_at: string;
};

export type XenditInvoice = {
  id: string;
  external_id: string;
  status: "PENDING" | "PAID" | "SETTLED" | "EXPIRED" | string;
  amount: number;
  paid_amount?: number;
  payment_method?: string;
  payment_channel?: string;
  invoice_url?: string;
  created?: string;
};

/** Nomor HP Indonesia ke format +62... (atau undefined kalau tidak jelas). */
function e164(phone?: string | null) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.startsWith("62")) return "+" + d;
  if (d.startsWith("0")) return "+62" + d.slice(1);
  if (d.startsWith("8")) return "+62" + d;
  return undefined;
}

/** Buat halaman bayar (invoice) Xendit. */
export async function createInvoice(
  b: PayBooking,
  customer: { name: string; email?: string | null; phone?: string | null },
  returnUrl: string
): Promise<{ id: string; invoice_url: string }> {
  const seconds = Math.max(300, Math.floor((new Date(b.expires_at).getTime() - Date.now()) / 1000));
  const items = [
    { name: `Sewa ${b.item_title}`.slice(0, 100), price: b.price_per_day, quantity: b.days },
    ...(b.deposit > 0 ? [{ name: "Deposit (dikembalikan)", price: b.deposit, quantity: 1 }] : []),
  ];
  const res = await fetch(`${API}/v2/invoices`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      external_id: b.code,
      amount: b.total_amount,
      currency: "IDR",
      description: `SewaIn ${b.code}: ${b.item_title}`.slice(0, 250),
      invoice_duration: seconds,
      customer: {
        given_names: customer.name.slice(0, 50) || "Penyewa",
        email: customer.email ?? undefined,
        mobile_number: e164(customer.phone),
      },
      success_redirect_url: returnUrl,
      failure_redirect_url: returnUrl,
      items,
      locale: "id",
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.invoice_url) throw new Error("Xendit invoice: " + (data.message ?? res.status));
  return { id: data.id, invoice_url: data.invoice_url };
}

/** Ambil invoice dari Xendit (sumber kebenaran). */
export async function getInvoice(id: string): Promise<XenditInvoice | null> {
  const res = await fetch(`${API}/v2/invoices/${encodeURIComponent(id)}`, { headers: headers(), cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as XenditInvoice | null;
}

/** Invoice terbaru untuk kode pesanan. */
export async function findInvoice(code: string): Promise<XenditInvoice | null> {
  const res = await fetch(`${API}/v2/invoices?external_id=${encodeURIComponent(code)}&limit=10`, { headers: headers(), cache: "no-store" });
  if (!res.ok) return null;
  const list = (await res.json().catch(() => [])) as XenditInvoice[];
  if (!Array.isArray(list) || list.length === 0) return null;
  return list.find((i) => i.status === "PAID" || i.status === "SETTLED") ?? list[0];
}

/** Cek token webhook (header x-callback-token). */
export function validCallbackToken(token: string | null) {
  return Boolean(CALLBACK_TOKEN) && token === CALLBACK_TOKEN;
}

/** Status Xendit → status sederhana untuk database. */
export function normalizeStatus(inv: XenditInvoice) {
  if (inv.status === "PAID" || inv.status === "SETTLED") return "settlement";
  if (inv.status === "EXPIRED") return "expire";
  return "pending";
}

/** Refund (sebagian atau penuh) untuk invoice yang sudah dibayar. */
export async function refund(invoiceId: string, amount: number, key: string) {
  try {
    const res = await fetch(`${API}/refunds`, {
      method: "POST",
      headers: headers({ "idempotency-key": key }),
      body: JSON.stringify({ invoice_id: invoiceId, amount, currency: "IDR", reason: "CANCELLATION", reference_id: key }),
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.id && data.status !== "FAILED") return { ok: true as const, ref: String(data.id) };
    return { ok: false as const, reason: String(data.message ?? data.error_code ?? res.status) };
  } catch (e) {
    return { ok: false as const, reason: String(e) };
  }
}
