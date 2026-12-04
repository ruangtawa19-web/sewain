import type { Dict, Lang } from "./dict";

export type BookingStatus = "pending_payment" | "paid" | "completed" | "cancelled" | "expired";

export type Booking = {
  id: string;
  code: string;
  item_id: string;
  item_title: string;
  owner_id: string;
  renter_id: string;
  start_date: string;
  end_date: string;
  days: number;
  pickup_at: string;
  return_due_at: string;
  price_per_day: number;
  rental_amount: number;
  deposit: number;
  platform_fee: number;
  total_amount: number;
  status: BookingStatus;
  funds_status: "none" | "held" | "released" | "refunded";
  expires_at: string;
  snap_url: string | null;
  payment_type: string | null;
  paid_at: string | null;
  commission_earned: number;
  completed_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  returned_at: string | null;
  problem_at: string | null;
  problem_by: string | null;
  problem_note: string | null;
  completed_how: "owner" | "admin" | "auto" | null;
  gap_hours: number;
  return_time: string | null;
  late_days: number;
  late_fee: number;
  late_fee_kept: number;
  late_fee_debt: number;
  late_fee_status: "none" | "held" | "disputed" | "released";
  dispute_until: string | null;
  debt_paid_at: string | null;
  created_at: string;
};

/** Pesanan selesai otomatis sekian jam setelah penyewa menandai barang kembali. */
export const AUTO_CONFIRM_HOURS = 48;

const ERRORS = [
  "not_logged_in", "need_ktp", "need_phone", "item_unavailable", "own_item", "bad_days", "too_soon",
  "outside_window", "dates_taken", "pay_not_ready", "pay_failed", "cannot_cancel", "after_pickup",
  "before_pickup", "cannot_complete", "too_many_pending", "cannot_report", "need_note", "late_fee_debt", "bad_return_time",
] as const;

/** Ubah kode error dari database (misal "dates_taken") jadi kalimat yang ramah. */
export function bookingError(t: Dict, message: string | null | undefined): string {
  const code = ERRORS.find((c) => (message ?? "").includes(c));
  return code ? t[`err_${code}`] : t.err_generic;
}

export const STATUS_STYLE: Record<BookingStatus, string> = {
  pending_payment: "bg-peach text-[#7a3305]",
  paid: "bg-sky text-night",
  completed: "bg-[#eaf7f0] text-[#0d5c37]",
  cancelled: "bg-soft text-mute",
  expired: "bg-soft text-mute",
};

const TZ = "Asia/Jakarta";
const loc = (lang: Lang) => (lang === "en" ? "en-GB" : "id-ID");

export const fmtDateTime = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleString(loc(lang), { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const fmtDay = (ymd: string, lang: Lang) =>
  new Date(ymd + "T00:00:00Z").toLocaleDateString(loc(lang), { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export const fmtShort = (ymd: string, lang: Lang) =>
  new Date(ymd + "T00:00:00Z").toLocaleDateString(loc(lang), { timeZone: "UTC", day: "numeric", month: "short" });

/** Tanggal hari ini di Jakarta, format YYYY-MM-DD. */
export function jakartaToday() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Link WhatsApp dari nomor HP Indonesia (08xx → 628xx). */
export function waLink(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return `https://wa.me/${d}`;
}

/** Perkiraan uang kembali kalau dibatalkan sekarang (sama dengan aturan di database). */
export function cancelRefund(b: Pick<Booking, "rental_amount" | "deposit" | "pickup_at">, byRenter: boolean, now = Date.now()) {
  const early = now <= new Date(b.pickup_at).getTime() - 24 * 3600 * 1000;
  const rental = !byRenter || early ? b.rental_amount : Math.ceil(b.rental_amount / 2);
  return { amount: rental + b.deposit, full: !byRenter || early };
}

/** Waktu sekarang (ms). Dipakai di Server Component yang memang dirender ulang setiap request. */
export const nowMs = () => Date.now();

/** Denda telat: 1,5 × harga harian × hari telat (telat sebentar = 1 hari). Sama dengan calc_late_fee di SQL. */
export function lateFee(pricePerDay: number, dueAt: string, returnedMs: number) {
  const days = Math.max(0, Math.ceil((returnedMs - new Date(dueAt).getTime()) / 86_400_000));
  return { days, fee: Math.ceil(pricePerDay * 1.5 * days) };
}

/** Pilihan jeda cek barang (jam). */
export const GAP_OPTIONS = [0, 1, 2, 3, 6, 12, 24, 48];
