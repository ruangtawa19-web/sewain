import { createAdminClient, hasSecretKey } from "./supabase/admin";
import { createInvoice, findInvoice, hasXendit, normalizeStatus, refund, type XenditInvoice } from "./xendit";

// Catatan kolom database: bookings.snap_token = id invoice Xendit, bookings.snap_url = link bayar,
// bookings.midtrans_txn_id = id invoice yang dibayar (nama kolom dari versi awal).
export const paymentsReady = hasXendit && hasSecretKey;

/** Simpan status invoice Xendit ke database. */
export async function applyInvoice(inv: XenditInvoice) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("apply_payment", {
    p_code: inv.external_id,
    p_status: normalizeStatus(inv),
    p_gross: Number(inv.paid_amount ?? inv.amount),
    p_payment_type: (inv.payment_channel ?? inv.payment_method ?? "").toLowerCase() || null,
    p_txn_id: inv.id,
  });
  if (error) throw error;
  if (data === "conflict_refund") {
    // Dibayar setelah tanggalnya diambil orang lain: coba kembalikan otomatis.
    const { data: b } = await admin.from("bookings").select("id").eq("code", inv.external_id).maybeSingle();
    if (b) {
      const { data: r } = await admin.from("refunds").select("id").eq("booking_id", b.id).eq("kind", "conflict").maybeSingle();
      if (r) await tryAutoRefund(r.id);
    }
  }
  return data as string;
}

/** Tanya Xendit langsung (cadangan kalau webhook belum masuk). */
export async function syncBookingPayment(code: string) {
  if (!paymentsReady) return null;
  try {
    const inv = await findInvoice(code);
    if (!inv) return null;
    return await applyInvoice(inv);
  } catch {
    return null;
  }
}

/** Buat (atau pakai ulang) halaman bayar Xendit untuk pesanan. Mengembalikan URL. */
export async function startPayment(bookingId: string, renter: { name: string; email?: string | null; phone?: string | null }, origin: string) {
  const admin = createAdminClient();
  const { data: b, error } = await admin
    .from("bookings")
    .select("id, code, item_title, days, price_per_day, deposit, total_amount, expires_at, status, snap_url")
    .eq("id", bookingId)
    .single();
  if (error || !b) throw error ?? new Error("booking not found");
  if (b.status !== "pending_payment" || new Date(b.expires_at).getTime() < Date.now()) return null;
  if (b.snap_url) return b.snap_url as string;
  const inv = await createInvoice(b, renter, `${origin}/pesanan/${b.id}`);
  await admin.from("bookings").update({ snap_token: inv.id, snap_url: inv.invoice_url }).eq("id", b.id);
  return inv.invoice_url;
}

/** Coba refund otomatis lewat Xendit. Kalau gagal, tetap di daftar refund manual admin. */
export async function tryAutoRefund(refundId: string | null | undefined) {
  if (!refundId || !paymentsReady) return false;
  try {
    const admin = createAdminClient();
    const { data: r } = await admin
      .from("refunds")
      .select("id, amount, status, booking:bookings(midtrans_txn_id)")
      .eq("id", refundId)
      .single();
    const invoiceId = (r?.booking as unknown as { midtrans_txn_id: string | null } | null)?.midtrans_txn_id;
    if (!r || r.status !== "manual" || !invoiceId) return false;
    const res = await refund(invoiceId, r.amount, r.id);
    if (!res.ok) return false;
    await admin.rpc("mark_refund_auto", { p_id: r.id, p_ref: res.ref });
    return true;
  } catch {
    return false;
  }
}
