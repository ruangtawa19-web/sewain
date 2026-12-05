import { createAdminClient, hasSecretKey } from "./supabase/admin";
import { notify, runEmailSweep } from "./email";
import { MIDTRANS_PROD, createSnap, getStatus, hasMidtrans, normalizeStatus, refund, type MidtransStatus } from "./midtrans";

export const paymentsReady = hasMidtrans && hasSecretKey;

/** Simpan status pembayaran dari Midtrans ke database. */
export async function applyMidtransStatus(s: MidtransStatus) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("apply_payment", {
    p_code: s.order_id,
    p_status: normalizeStatus(s),
    p_gross: Number(s.gross_amount),
    p_payment_type: s.payment_type ?? null,
    p_txn_id: s.transaction_id ?? null,
  });
  if (error) throw error;
  if (data === "paid") {
    const { data: b } = await admin.from("bookings").select("id").eq("code", s.order_id).maybeSingle();
    if (b) await notify("paid", b.id);
  }
  if (data === "conflict_refund") {
    // Dibayar setelah tanggalnya diambil orang lain: coba kembalikan otomatis.
    const { data: b } = await admin.from("bookings").select("id").eq("code", s.order_id).maybeSingle();
    if (b) {
      const { data: r } = await admin.from("refunds").select("id").eq("booking_id", b.id).eq("kind", "conflict").maybeSingle();
      if (r) await tryAutoRefund(r.id);
    }
  }
  return data as string;
}

/** Tanya Midtrans langsung (cadangan kalau webhook belum masuk). */
export async function syncBookingPayment(code: string) {
  if (!paymentsReady) return null;
  try {
    const s = await getStatus(code);
    if (!s || s.status_code === "404") return null;
    return await applyMidtransStatus(s);
  } catch {
    return null;
  }
}

/** Client key Midtrans (boleh publik). Kalau diisi, pembayaran tampil sebagai popup di dalam SewaIn. */
export const SNAP_POPUP = Boolean(process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY);

/** Buat (atau pakai ulang) transaksi Midtrans Snap untuk pesanan. Mengembalikan token + URL. */
export async function startPayment(bookingId: string, renter: { name: string; email?: string | null; phone?: string | null }, origin: string) {
  const admin = createAdminClient();
  const { data: b, error } = await admin
    .from("bookings")
    .select("id, code, item_title, days, price_per_day, deposit, total_amount, expires_at, status, snap_url, snap_token")
    .eq("id", bookingId)
    .single();
  if (error || !b) throw error ?? new Error("booking not found");
  if (b.status !== "pending_payment" || new Date(b.expires_at).getTime() < Date.now()) return null;
  if (b.snap_url && b.snap_token) return { url: b.snap_url as string, token: b.snap_token as string, prod: MIDTRANS_PROD };
  const snap = await createSnap(b, renter, `${origin}/pesanan/${b.id}`);
  await admin.from("bookings").update({ snap_token: snap.token, snap_url: snap.redirect_url }).eq("id", b.id);
  return { url: snap.redirect_url, token: snap.token, prod: MIDTRANS_PROD };
}

/** Coba refund otomatis lewat Midtrans. Kalau gagal, tetap di daftar refund manual admin. */
export async function tryAutoRefund(refundId: string | null | undefined) {
  if (!refundId || !paymentsReady) return false;
  try {
    const admin = createAdminClient();
    const { data: r } = await admin
      .from("refunds")
      .select("id, amount, kind, status, booking:bookings(code, payment_type)")
      .eq("id", refundId)
      .single();
    const booking = r?.booking as unknown as { code: string; payment_type: string | null } | null;
    if (!r || r.status !== "manual" || !booking) return false;
    const res = await refund(booking.code, booking.payment_type, r.amount, r.id, `SewaIn ${r.kind}`);
    if (!res.ok) return false;
    await admin.rpc("mark_refund_auto", { p_id: r.id, p_ref: res.ref });
    return true;
  } catch {
    return false;
  }
}

/** Selesaikan otomatis pesanan yang sudah ditandai kembali > 48 jam tanpa laporan masalah. */
export async function runAutoComplete() {
  if (!hasSecretKey) return;
  try {
    const { data } = await createAdminClient().rpc("auto_complete_bookings");
    for (const id of (data ?? []) as string[]) await tryAutoRefund(id);
  } catch {
    // diam saja: akan dicoba lagi saat halaman berikutnya dibuka
  }
  await runEmailSweep();
}
