"use client";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { openSnap } from "@/lib/snap-client";
import { dict, rp, type Lang } from "@/lib/dict";
import { fmtShort } from "@/lib/booking";
import { createBooking, type BookState } from "@/app/barang/[id]/actions";

export type BookAccess = "guest" | "own" | "need_ktp" | "need_phone" | "ok";

type Props = {
  lang: Lang;
  itemId: string;
  price: number;
  deposit: number;
  available: boolean;
  availFrom: string | null;
  availUntil: string | null;
  busy: { start_date: string; end_date: string; free_at: string }[];
  today: string;
  access: BookAccess;
};

// Tanggal disimpan sebagai teks "YYYY-MM-DD" supaya tidak terpengaruh zona waktu HP.
const addDays = (ymd: string, n: number) => {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const HOURS = Array.from({ length: 15 }, (_, i) => `${String(i + 7).padStart(2, "0")}:00`);

export function BookingBox({ lang, itemId, price, deposit, available, availFrom, availUntil, busy, today, access }: Props) {
  const t = dict[lang];
  const router = useRouter();
  const [state, action, pending] = useActionState<BookState, FormData>(createBooking, {});
  // Pesanan dibuat: buka popup bayar Midtrans di halaman ini, lalu ke detail pesanan.
  useEffect(() => {
    const pay = state.pay;
    if (pay) openSnap(pay.token, pay.url, pay.prod, () => router.push(`/pesanan/${pay.bookingId}`));
  }, [state, router]);
  const [month, setMonth] = useState(() => (availFrom && availFrom > today ? availFrom : today).slice(0, 7));
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [pickup, setPickup] = useState("10:00");
  const [msg, setMsg] = useState<string | null>(null);

  const busySet = useMemo(() => {
    const s = new Set<string>();
    for (const b of busy) for (let d = b.start_date; d <= b.end_date; d = addDays(d, 1)) s.add(d);
    return s;
  }, [busy]);

  // Hari pengembalian penyewa sebelumnya: masih bisa dipesan, tapi baru mulai jam tertentu.
  const freeAt = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of busy) {
      if (!b.free_at) continue; // SQL 0003 belum dijalankan
      const local = new Date(new Date(b.free_at).getTime() + 7 * 3600 * 1000).toISOString();
      const day = local.slice(0, 10);
      if (!busySet.has(day)) m.set(day, local.slice(11, 16));
    }
    return m;
  }, [busy, busySet]);
  const startFree = start ? freeAt.get(start) : undefined;
  // Kalau jam yang dipilih masih terlalu pagi, otomatis pakai jam pertama yang tersedia.
  const pickupTime = startFree && pickup < startFree ? (HOURS.find((h) => h >= startFree) ?? pickup) : pickup;

  const disabled = (d: string) =>
    d < today || (availFrom !== null && d < availFrom) || (availUntil !== null && d > availUntil) || busySet.has(d);

  const pick = (d: string) => {
    setMsg(null);
    if (!start || end || d < start) {
      setStart(d);
      setEnd(null);
      return;
    }
    if (diffDays(start, d) + 1 > 30) return setMsg(t.max_days);
    for (let x = start; x <= d; x = addDays(x, 1)) if (busySet.has(x)) return setMsg(t.range_blocked);
    setEnd(d);
  };

  const last = end ?? start;
  const n = start && last ? diffDays(start, last) + 1 : 0;
  const gross = price * n;

  // Grid bulan (Senin di kiri).
  const first = month + "-01";
  const offset = (new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => addDays(first, i))];
  const monthLabel = new Date(first + "T00:00:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "id-ID", { timeZone: "UTC", month: "long", year: "numeric" });
  const shiftMonth = (k: number) => {
    const d = new Date(first + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + k);
    setMonth(d.toISOString().slice(0, 7));
  };
  const navBtn = "w-9 h-9 rounded-[10px] border-[1.5px] border-line bg-white font-bold text-brand hover:border-brand cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <aside id="pesan" className="scroll-mt-20 border border-line rounded-[18px] p-[18px] shadow-[0_14px_30px_-20px_rgba(18,26,51,.4)] md:sticky md:top-20">
      <div className="grid grid-cols-2 gap-2.5 mb-3.5">
        <div className="rounded-xl px-3 py-2.5 bg-sky text-night">
          <small className="block text-xs font-bold">{t.price_day}</small>
          <strong className="text-xl whitespace-nowrap tracking-tight">{rp(price)}</strong>
          <em className="not-italic text-xs block">{t.you_pay}</em>
        </div>
        <div className="rounded-xl px-3 py-2.5 bg-peach text-[#7a3305]">
          <small className="block text-xs font-bold">Deposit</small>
          <strong className="text-xl whitespace-nowrap tracking-tight">{rp(deposit)}</strong>
          <em className="not-italic text-xs block">{t.deposit_refund}</em>
        </div>
      </div>

      {!available ? (
        <button disabled className="btn-orange w-full h-12 text-[15px]">{t.unavailable}</button>
      ) : (
        <>
          <h2 className="font-bold text-[15px] mb-2">{t.pick_dates}</h2>
          <div className="flex items-center justify-between mb-2">
            <button type="button" className={navBtn} aria-label={t.prev_month} disabled={month <= today.slice(0, 7)} onClick={() => shiftMonth(-1)}>‹</button>
            <b className="text-sm capitalize">{monthLabel}</b>
            <button type="button" className={navBtn} aria-label={t.next_month} onClick={() => shiftMonth(1)}>›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-mute mb-1">
            {t.weekdays.map((w) => <span key={w}>{w}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1 mb-2">
            {cells.map((d, i) => {
              if (!d) return <span key={`e${i}`} />;
              const off = disabled(d);
              const isBusy = busySet.has(d) && d >= today;
              const sel = start && d >= start && d <= (last ?? start);
              const edge = d === start || d === last;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={off}
                  onClick={() => pick(d)}
                  className={`h-10 md:h-9 rounded-lg text-sm font-semibold tabular-nums transition-colors duration-150 active:scale-90 ${
                    sel
                      ? edge ? "bg-brand text-white" : "bg-sky text-night"
                      : isBusy
                        ? "bg-red-50 text-red-300 line-through cursor-not-allowed"
                        : off
                          ? "text-line cursor-not-allowed"
                          : "hover:bg-sky cursor-pointer"
                  }`}
                >
                  {Number(d.slice(8))}
                </button>
              );
            })}
          </div>
          <div className="flex gap-4 text-[11.5px] text-mute mb-3">
            <span className="flex items-center gap-1"><i className="w-3 h-3 rounded bg-red-50 border border-red-200 inline-block" /> {t.legend_booked}</span>
            <span className="flex items-center gap-1"><i className="w-3 h-3 rounded bg-brand inline-block" /> {t.legend_selected}</span>
          </div>
          <p className={`text-[13px] mb-3 ${msg ? "text-red-700 font-semibold" : "text-mute"}`}>
            {msg ?? (start && last ? t.range_text(fmtShort(start, lang), fmtShort(last, lang), n) : !start ? t.pick_start : t.pick_end)}
          </p>
          {start && end === null && <p className="text-[12.5px] text-mute -mt-2 mb-3">{t.pick_end}</p>}
          {startFree && <p className="text-[12.5px] text-[#7a3305] bg-peach rounded-lg px-2.5 py-1.5 -mt-1 mb-3">{t.free_from_note(startFree)}</p>}

          <label className="flex items-center justify-between mb-3 font-semibold text-sm gap-3">
            <span>{t.pickup_time}</span>
            <select value={pickupTime} onChange={(e) => setPickup(e.target.value)} className="input w-auto py-2">
              {HOURS.map((h) => (
                <option key={h} value={h} disabled={Boolean(startFree && h < startFree)}>{h} WIB</option>
              ))}
            </select>
          </label>

          {n > 0 && (
            <table className="w-full text-sm mb-3 border-collapse">
              <tbody className="[&_td]:py-[7px] [&_td]:border-b [&_td]:border-dashed [&_td]:border-line [&_td:last-child]:text-right [&_td:last-child]:font-semibold [&_td:last-child]:tabular-nums [&_td:last-child]:whitespace-nowrap">
                <tr><td>{rp(price)} × {n} {t.per_day}</td><td>{rp(gross)}</td></tr>
                <tr><td>{t.fee_renter}</td><td className="text-ok">Rp 0</td></tr>
                <tr><td>{t.dep_row}</td><td>{rp(deposit)}</td></tr>
                <tr className="[&_td]:border-b-0 [&_td]:border-t-2 [&_td]:border-t-ink [&_td]:border-solid [&_td]:font-extrabold [&_td]:text-base [&_td]:pt-2.5">
                  <td>{t.total_today}</td><td>{rp(gross + deposit)}</td>
                </tr>
              </tbody>
            </table>
          )}
          {n > 0 && <div className="bg-[#eaf7f0] text-[#0d5c37] rounded-[10px] px-3 py-2.5 text-[13px] mb-3">{t.back_note(rp(deposit), rp(gross))}</div>}

          {state.error && <p className="bg-red-50 text-red-800 rounded-[10px] px-3 py-2.5 text-[13px] mb-3 font-semibold">{state.error}</p>}

          {access === "guest" ? (
            <Link href={`/masuk?next=/barang/${itemId}`} className="btn-orange w-full h-12 text-[15px]">{t.login_to_book}</Link>
          ) : access === "own" ? (
            <p className="text-center text-sm text-mute font-semibold py-2">{t.own_item_note}</p>
          ) : access === "need_ktp" ? (
            <div className="text-sm text-center">
              <p className="mb-2">{t.need_ktp_book}</p>
              <Link href="/akun#ktp" className="btn-orange w-full h-12">{t.go_verify}</Link>
            </div>
          ) : access === "need_phone" ? (
            <div className="text-sm text-center">
              <p className="mb-2">{t.need_phone_book}</p>
              <Link href="/akun" className="btn-orange w-full h-12">{t.fill_phone}</Link>
            </div>
          ) : (
            <form action={action}>
              <input type="hidden" name="item_id" value={itemId} />
              <input type="hidden" name="start" value={start ?? ""} />
              <input type="hidden" name="days" value={n} />
              <input type="hidden" name="pickup" value={pickupTime} />
              <button disabled={!n || pending} className="btn-orange w-full h-12 text-[15px]">
                {pending ? t.processing : t.book_btn}
              </button>
            </form>
          )}
          <p className="text-[12.5px] text-mute mt-2.5 text-center">{t.book_policy}</p>
          <p className="text-[12.5px] text-mute mt-1 text-center">{t.late_policy}</p>
        </>
      )}
    </aside>
  );
}
