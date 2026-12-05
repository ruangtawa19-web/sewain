// Notifikasi email lewat Resend. HANYA dipakai di server.
// Butuh env RESEND_API_KEY (rahasia, tanpa awalan NEXT_PUBLIC_).
import { createAdminClient, hasSecretKey } from "./supabase/admin";
import { AUTO_CONFIRM_HOURS, fmtDateTime, type Booking } from "./booking";
import { rp, type Lang } from "./dict";

const RESEND_KEY = process.env.RESEND_API_KEY ?? "";
// Tanpa domain sendiri, Resend hanya bisa mengirim dari onboarding@resend.dev ke email pemilik akun Resend.
const FROM = process.env.EMAIL_FROM || "SewaIn <onboarding@resend.dev>";
export const hasEmail = Boolean(RESEND_KEY) && hasSecretKey;

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://sewain-omega.vercel.app");

export type EmailKind = "paid" | "returned" | "autoconfirm_soon" | "overdue" | "problem";
type Role = "owner" | "renter" | "admin";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Isi email per jenis, peran, dan bahasa. */
export function content(kind: EmailKind, role: Role, lang: Lang, b: Booking, name: string) {
  const id = lang === "id";
  const t = (iso: string) => fmtDateTime(iso, lang) + " WIB";
  const item = b.item_title;
  const hi = id ? `Halo ${name || "Kak"},` : `Hi ${name || "there"},`;
  const autoAt = b.returned_at ? t(new Date(new Date(b.returned_at).getTime() + AUTO_CONFIRM_HOURS * 3600_000).toISOString()) : "";
  const lines: string[] = [];
  let subject = "";

  switch (kind) {
    case "paid":
      if (role === "owner") {
        subject = id ? `Pesanan baru dibayar: ${item}` : `New paid booking: ${item}`;
        lines.push(
          id ? `Penyewa sudah membayar pesanan ${b.code} untuk "${item}".` : `The renter has paid booking ${b.code} for "${item}".`,
          id ? `Jam ambil: ${t(b.pickup_at)}. Jadwal kembali: ${t(b.return_due_at)}.` : `Pickup: ${t(b.pickup_at)}. Return by: ${t(b.return_due_at)}.`,
          id ? `Pendapatanmu: ${rp(b.rental_amount - b.platform_fee)} (sewa dikurangi komisi 10%), dibayar setelah barang kembali.` : `Your earnings: ${rp(b.rental_amount - b.platform_fee)} (rental minus 10% commission), paid after the item is returned.`,
        );
      } else {
        subject = id ? `Pembayaran berhasil: ${item}` : `Payment successful: ${item}`;
        lines.push(
          id ? `Pembayaran pesanan ${b.code} untuk "${item}" sudah kami terima. Uangnya ditahan SewaIn sampai barang kembali.` : `We've received your payment for booking ${b.code} ("${item}"). SewaIn holds the money until the item is returned.`,
          id ? `Jam ambil: ${t(b.pickup_at)}. Kembalikan paling lambat: ${t(b.return_due_at)}.` : `Pickup: ${t(b.pickup_at)}. Return by: ${t(b.return_due_at)}.`,
          id ? `Nomor HP pemilik sekarang bisa dilihat di halaman pesanan.` : `The owner's phone number is now shown on the booking page.`,
        );
      }
      break;
    case "returned":
      subject = id ? `Penyewa menandai barang sudah kembali: ${item}` : `Renter marked the item as returned: ${item}`;
      lines.push(
        id ? `Penyewa pesanan ${b.code} menandai "${item}" sudah dikembalikan pada ${b.returned_at ? t(b.returned_at) : "-"}.` : `The renter of booking ${b.code} marked "${item}" as returned on ${b.returned_at ? t(b.returned_at) : "-"}.`,
        id ? `Cek barangnya, lalu konfirmasi atau laporkan masalah sebelum ${autoAt}. Kalau tidak, pesanan selesai otomatis dan deposit dikembalikan ke penyewa.` : `Check the item, then confirm or report a problem before ${autoAt}. Otherwise the booking completes automatically and the deposit goes back to the renter.`,
      );
      break;
    case "autoconfirm_soon":
      subject = id ? `Sisa kurang dari 24 jam untuk cek barang: ${item}` : `Less than 24 hours left to check the item: ${item}`;
      lines.push(
        id ? `Pesanan ${b.code} ("${item}") akan selesai otomatis pada ${autoAt}, dan deposit dikembalikan ke penyewa.` : `Booking ${b.code} ("${item}") will complete automatically on ${autoAt}, and the deposit goes back to the renter.`,
        id ? `Kalau barang rusak atau belum kembali, tekan "Laporkan masalah" sebelum waktu itu.` : `If the item is damaged or not back, tap "Report a problem" before then.`,
      );
      break;
    case "overdue":
      subject = id ? `Terlambat dikembalikan: ${item}` : `Overdue return: ${item}`;
      lines.push(
        role === "renter"
          ? id ? `Jadwal kembali "${item}" (${b.code}) sudah lewat: ${t(b.return_due_at)}. Kembalikan secepatnya lalu tekan "Saya sudah mengembalikan barang" di halaman pesanan.` : `The return time for "${item}" (${b.code}) has passed: ${t(b.return_due_at)}. Please return it as soon as possible, then tap "I've returned the item" on the booking page.`
          : id ? `Penyewa belum menandai "${item}" (${b.code}) sudah kembali, padahal jadwalnya ${t(b.return_due_at)}. Kalau barang sudah di tanganmu, konfirmasi di halaman pesanan.` : `The renter hasn't marked "${item}" (${b.code}) as returned, and it was due ${t(b.return_due_at)}. If you already have it back, confirm on the booking page.`,
        id ? `Denda telat: 1,5× harga harian (${rp(b.price_per_day)}) per hari telat, dipotong dari deposit.` : `Late fee: 1.5× the daily price (${rp(b.price_per_day)}) per late day, taken from the deposit.`,
      );
      break;
    case "problem": {
      const who = b.problem_by === b.owner_id ? (id ? "pemilik" : "owner") : id ? "penyewa" : "renter";
      subject = id ? `Laporan masalah: ${b.code}` : `Problem reported: ${b.code}`;
      lines.push(
        id ? `Ada laporan masalah dari ${who} untuk pesanan ${b.code} ("${item}"):` : `The ${who} reported a problem on booking ${b.code} ("${item}"):`,
        `"${b.problem_note ?? ""}"`,
        id ? `Buka Admin → Keuangan → Perlu perhatian / Denda telat untuk memutuskan.` : `Open Admin → Finance → Needs attention / Late fees to decide.`,
      );
      break;
    }
  }

  const url = role === "admin" ? `${SITE_URL}/admin?tab=keuangan` : `${SITE_URL}/pesanan/${b.id}`;
  const btn = id ? "Buka pesanan" : "Open booking";
  const foot = id ? "Email otomatis dari SewaIn. Jangan balas email ini." : "Automatic email from SewaIn. Please don't reply.";
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1b2430;line-height:1.5">
<p style="font-size:20px;font-weight:800;color:#2b59c3;margin:0 0 16px">SewaIn</p>
<p>${esc(hi)}</p>
${lines.map((l) => `<p>${esc(l)}</p>`).join("\n")}
<p style="margin:24px 0"><a href="${url}" style="background:#2b59c3;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">${btn}</a></p>
<p style="font-size:12px;color:#6b7684">${foot}</p></div>`;
  const text = [hi, ...lines, `${btn}: ${url}`, foot].join("\n\n");
  return { subject, html, text };
}

async function send(to: string, subject: string, html: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}`);
}

/** Kirim satu jenis email untuk satu pesanan. Aman dipanggil berkali-kali: tiap penerima hanya dapat sekali. Tidak pernah melempar error. */
export async function notify(kind: EmailKind, bookingId: string) {
  if (!hasEmail) return;
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("bookings").select("*").eq("id", bookingId).maybeSingle();
    if (!data) return;
    const b = data as Booking;

    let targets: { id: string; role: Role }[] = [];
    if (kind === "paid" || kind === "overdue") targets = [{ id: b.owner_id, role: "owner" }, { id: b.renter_id, role: "renter" }];
    else if (kind === "returned" || kind === "autoconfirm_soon") targets = [{ id: b.owner_id, role: "owner" }];
    else if (kind === "problem") {
      const { data: admins } = await admin.from("admins").select("user_id");
      targets = (admins ?? []).map((a) => ({ id: a.user_id as string, role: "admin" as const }));
    }

    for (const tg of targets) {
      // Catat dulu; kalau sudah pernah tercatat, lewati (cegah email ganda).
      const { data: logged } = await admin
        .from("email_log")
        .upsert({ booking_id: b.id, kind, recipient: tg.id }, { onConflict: "booking_id,kind,recipient", ignoreDuplicates: true })
        .select("id");
      if (!logged?.length) continue;
      try {
        const [{ data: u }, { data: p }] = await Promise.all([
          admin.auth.admin.getUserById(tg.id),
          admin.from("profiles").select("full_name, lang").eq("id", tg.id).maybeSingle(),
        ]);
        const to = u?.user?.email;
        if (!to) continue;
        const lang: Lang = p?.lang === "en" ? "en" : "id";
        const c = content(kind, tg.role, lang, b, (p?.full_name as string) ?? "");
        await send(to, c.subject, c.html, c.text);
      } catch {
        // Gagal kirim: hapus catatan supaya dicoba lagi nanti.
        await admin.from("email_log").delete().eq("id", logged[0].id);
      }
    }
  } catch {
    // diam saja: email tidak boleh mengganggu alur utama
  }
}

/** Cari pesanan yang perlu pengingat (24 jam sebelum selesai otomatis, terlambat) dan kirim emailnya. */
export async function runEmailSweep() {
  if (!hasEmail) return;
  try {
    const admin = createAdminClient();
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const [{ data: soon }, { data: late }] = await Promise.all([
      admin.from("bookings").select("id").eq("status", "paid").is("problem_at", null)
        .lte("returned_at", iso(now - (AUTO_CONFIRM_HOURS - 24) * 3600_000))
        .gt("returned_at", iso(now - AUTO_CONFIRM_HOURS * 3600_000)).limit(30),
      admin.from("bookings").select("id").eq("status", "paid").is("returned_at", null)
        .lt("return_due_at", iso(now)).limit(30),
    ]);
    for (const r of soon ?? []) await notify("autoconfirm_soon", r.id as string);
    for (const r of late ?? []) await notify("overdue", r.id as string);
  } catch {
    // diam saja
  }
}
