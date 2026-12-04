import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { rp } from "@/lib/dict";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { AUTO_CONFIRM_HOURS, STATUS_STYLE, bookingError, cancelRefund, lateFee, fmtDateTime, fmtDay, nowMs, waLink, type Booking } from "@/lib/booking";
import { paymentsReady, runAutoComplete, syncBookingPayment } from "@/lib/payments";
import { MIDTRANS_PROD } from "@/lib/midtrans";
import { cancelBooking, checkPayment, completeBooking, markReturned, reportProblem } from "./actions";
import { PayButton } from "./PayButton";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELECT = "*";

type Refund = { id: string; amount: number; kind: "cancel" | "owner_cancel" | "deposit" | "conflict" | "late_fee"; status: "manual" | "done_auto" | "done_manual"; created_at: string };
type Payout = { id: string; amount: number; status: "to_pay" | "paid"; kind: "rental" | "late_fee" };
type Contact = { owner_name: string; owner_phone: string | null; renter_name: string; renter_phone: string | null };

export default async function BookingPage({ params, searchParams }: PageProps<"/pesanan/[id]">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const sp = await searchParams;

  let { data } = await supabase.from("bookings").select(SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();
  // Kalau masih menunggu bayar, tanya Midtrans langsung (cadangan kalau webhook terlambat).
  if (data.status === "pending_payment" && paymentsReady) {
    const r = await syncBookingPayment(data.code);
    if (r && r !== "ignored" && r !== "not_found") ({ data } = await supabase.from("bookings").select(SELECT).eq("id", id).maybeSingle());
  }
  // Sudah lewat 48 jam sejak ditandai kembali tanpa laporan → selesaikan otomatis dulu.
  const autoMs = AUTO_CONFIRM_HOURS * 3600 * 1000;
  if (data.status === "paid" && data.returned_at && !data.problem_at && new Date(data.returned_at).getTime() + autoMs <= nowMs()) {
    await runAutoComplete();
    ({ data } = await supabase.from("bookings").select(SELECT).eq("id", id).maybeSingle());
    if (!data) notFound();
  }
  const b = data as Booking;
  const isRenter = b.renter_id === user.id;
  const isOwner = b.owner_id === user.id;
  const now = nowMs();
  const status = b.status === "pending_payment" && new Date(b.expires_at).getTime() < now ? "expired" : b.status;

  const [{ data: refunds }, { data: payouts }, { data: contacts }, { data: conv }] = await Promise.all([
    supabase.from("refunds").select("id, amount, kind, status, created_at").eq("booking_id", id).order("created_at"),
    supabase.from("payouts").select("id, amount, status, kind").eq("booking_id", id),
    supabase.rpc("booking_contacts", { p_id: id }),
    supabase.from("conversations").select("id").eq("item_id", b.item_id).eq("renter_id", b.renter_id).maybeSingle(),
  ]);
  const contact = ((contacts ?? []) as Contact[])[0];
  const refund = cancelRefund(b, isRenter, now);
  const afterPickup = now >= new Date(b.pickup_at).getTime();
  const overdue = status === "paid" && !b.returned_at && now > new Date(b.return_due_at).getTime();
  const autoAt = b.returned_at ? fmtDateTime(new Date(new Date(b.returned_at).getTime() + autoMs).toISOString(), lang) + " WIB" : "";
  const returnedAt = b.returned_at ? fmtDateTime(b.returned_at, lang) + " WIB" : "";
  const est = overdue ? lateFee(b.price_per_day, b.return_due_at, now) : null;
  const canDispute = status === "completed" && b.late_fee_status === "held" && !!b.dispute_until && now < new Date(b.dispute_until).getTime();
  const errCode = typeof sp.e === "string" ? sp.e : null;

  const rfLabel = { manual: t.rf_manual, done_auto: t.rf_done_auto, done_manual: t.rf_done_manual };
  const kindLabel = { cancel: t.kind_cancel, owner_cancel: t.kind_owner_cancel, deposit: t.kind_deposit, conflict: t.kind_conflict, late_fee: t.kind_late_fee };
  const row = "flex justify-between gap-3 py-2 border-b border-dashed border-line text-sm";

  return (
    <div className="container-x py-6 max-w-2xl [&>.card]:transition">
      <Link href={isOwner ? "/pesanan?tab=masuk" : "/pesanan"} className="text-sm text-mute">{t.back_bookings}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mt-3 mb-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            <Link href={`/barang/${b.item_id}`}>{b.item_title}</Link>
          </h1>
          <p className="text-sm text-mute">{t.booking_code}: <b className="text-ink">{b.code}</b></p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${STATUS_STYLE[status]}`}>{t[`st_${status}`]}</span>
      </div>

      {errCode && <p className="bg-red-50 text-red-800 rounded-xl px-4 py-3 text-sm font-semibold mb-4">{bookingError(t, errCode)}</p>}

      <div className="card mb-4 grid sm:grid-cols-2 gap-3">
        <div>
          <small className="label">{t.pickup}</small>
          <b>{fmtDateTime(b.pickup_at, lang)} WIB</b>
          <span className="block text-xs text-mute">{fmtDay(b.start_date, lang)}</span>
        </div>
        <div>
          <small className="label">{t.return_by}</small>
          <b>{fmtDateTime(b.return_due_at, lang)} WIB</b>
          <span className="block text-xs text-mute">{b.days} {t.per_day}</span>
        </div>
      </div>

      {/* Bayar */}
      {status === "pending_payment" && isRenter && (
        <div className="card mb-4 border-orange">
          <p className="text-sm mb-3">{t.pay_before(fmtDateTime(b.expires_at, lang) + " WIB")}</p>
          <PayButton id={b.id} label={`${t.pay_now} · ${rp(b.total_amount)}`} busy={t.processing} />
          {b.snap_url && (
            <form action={checkPayment} className="mt-2">
              <input type="hidden" name="id" value={b.id} />
              <button className="btn-ghost w-full">{t.check_status}</button>
            </form>
          )}
          {!MIDTRANS_PROD && <p className="text-xs text-mute mt-2 text-center">{t.sandbox_note}</p>}
        </div>
      )}
      {status === "paid" && (
        <p className="bg-[#eaf7f0] text-[#0d5c37] rounded-xl px-4 py-3 text-sm mb-4">{isRenter ? t.paid_note_renter : t.paid_note_owner}</p>
      )}
      {status === "cancelled" && (
        <p className="bg-soft text-mute rounded-xl px-4 py-3 text-sm mb-4">
          {b.cancel_reason === "paid_after_expiry" ? t.cancelled_late_pay : b.cancel_reason === "owner" ? t.cancelled_by_owner : t.cancelled_by_renter}
        </p>
      )}

      {/* Kontak: hanya setelah bayar */}
      <div className="card mb-4">
        <h2 className="font-bold mb-2">{t.contact_h}</h2>
        {contact ? (
          <div className="grid gap-3">
            {[
              { label: t.owner_label, name: contact.owner_name, phone: contact.owner_phone, show: !isOwner },
              { label: t.renter_label, name: contact.renter_name, phone: contact.renter_phone, show: !isRenter },
            ]
              .filter((c) => c.show)
              .map((c) => (
                <div key={c.label} className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[10rem]">
                    <small className="block text-xs text-mute">{c.label}</small>
                    <b>{c.name}</b> {c.phone ? <span className="tabular-nums">· {c.phone}</span> : <span className="text-mute">· {t.no_phone}</span>}
                  </div>
                  {c.phone && (
                    <>
                      <a href={waLink(c.phone)} target="_blank" rel="noreferrer" className="btn bg-[#25d366] text-white">{t.whatsapp}</a>
                      <a href={`tel:${c.phone}`} className="btn-ghost">{t.call}</a>
                    </>
                  )}
                </div>
              ))}
          </div>
        ) : (
          <p className="text-sm text-mute">🔒 {t.contact_locked}</p>
        )}
        {conv && (
          <Link href={`/chat/${conv.id}`} className="btn-ghost mt-3">💬 {t.open_chat}</Link>
        )}
      </div>

      {/* Rincian uang */}
      <div className="card mb-4">
        <h2 className="font-bold mb-1">{t.money_h}</h2>
        <div className={row}><span>{t.rental_row(b.days)}</span><b className="tabular-nums">{rp(b.rental_amount)}</b></div>
        <div className={row}><span>{t.deposit_row}</span><b className="tabular-nums">{rp(b.deposit)}</b></div>
        <div className={`${row} font-extrabold`}><span>{t.total_paid}</span><span className="tabular-nums">{rp(b.total_amount)}</span></div>
        {isOwner && (
          <>
            <div className={row}><span>{t.fee_row}</span><span className="tabular-nums">− {rp(b.platform_fee)}</span></div>
            <div className={`${row} border-b-0`}><span>{t.owner_gets}</span><b className="tabular-nums">{rp(b.rental_amount - b.platform_fee)}</b></div>
          </>
        )}
      </div>

      {(refunds ?? []).length > 0 && (
        <div className="card mb-4">
          <h2 className="font-bold mb-1">{t.refunds_h}</h2>
          {((refunds ?? []) as Refund[]).map((r) => (
            <div key={r.id} className={row}>
              <span>{kindLabel[r.kind]} · <span className={r.status === "manual" ? "text-[#7a3305]" : "text-ok"}>{rfLabel[r.status]}</span></span>
              <b className="tabular-nums">{rp(r.amount)}</b>
            </div>
          ))}
        </div>
      )}
      {isOwner && (payouts ?? []).length > 0 && (
        <div className="card mb-4">
          <h2 className="font-bold mb-1">{t.payout_h}</h2>
          {((payouts ?? []) as Payout[]).map((p) => (
            <div key={p.id} className={row}>
              <span><span className="text-mute">{p.kind === "late_fee" ? t.po_kind_late_fee : t.po_kind_rental} · </span><span className={p.status === "paid" ? "text-ok" : "text-[#7a3305]"}>{p.status === "paid" ? t.po_paid : t.po_to_pay}</span></span>
              <b className="tabular-nums">{rp(p.amount)}</b>
            </div>
          ))}
        </div>
      )}

      {overdue && (
        <p className="bg-red-50 text-red-800 rounded-xl px-4 py-3 text-sm font-semibold mb-4">
          {t.overdue_note}
          {est && est.days > 0 && <span className="block font-normal mt-1">{t.overdue_est(est.days, rp(est.fee))}</span>}
        </p>
      )}
      {status === "completed" && b.problem_at && b.late_fee_status === "disputed" && (
        <p className="bg-peach text-[#7a3305] rounded-xl px-4 py-3 text-sm mb-4">
          ⚠️ {t.problem_open(b.problem_by === b.owner_id ? t.who_owner : t.who_renter, b.problem_note ?? "")}
        </p>
      )}
      {status === "completed" && b.late_fee > 0 && (
        <div className="card mb-4 border-[#f3c9a5]">
          <h2 className="font-bold mb-1">{t.late_h}</h2>
          <div className={row}><span>{t.return_time_label}</span><b>{b.return_time ? fmtDateTime(b.return_time, lang) + " WIB" : "—"}</b></div>
          <div className={row}><span>{t.late_calc(b.late_days, rp(b.price_per_day), rp(b.late_fee))}</span><b className="tabular-nums">{rp(b.late_fee)}</b></div>
          <div className={row}><span>{t.late_kept}</span><span className="tabular-nums">{rp(b.late_fee_kept)}</span></div>
          {b.late_fee_debt > 0 && (
            <div className={`${row} text-red-700`}><span>{t.late_debt}</span><b className="tabular-nums">{rp(b.late_fee_debt)}</b></div>
          )}
          {b.late_fee_debt > 0 && (
            <p className="text-xs mt-2 text-mute">{b.debt_paid_at ? t.late_debt_paid : t.late_debt_note}</p>
          )}
          <p className="text-sm mt-2">
            {b.late_fee_status === "held" && b.dispute_until
              ? t.late_held(fmtDateTime(b.dispute_until, lang) + " WIB")
              : b.late_fee_status === "disputed"
                ? t.late_disputed
                : isOwner
                  ? t.late_released_owner
                  : t.late_released}
          </p>
        </div>
      )}
      {status === "completed" && b.completed_how === "auto" && (
        <p className="bg-soft text-mute rounded-xl px-4 py-3 text-sm mb-4">{t.done_auto_note}</p>
      )}
      {status === "paid" && b.problem_at && (
        <p className="bg-peach text-[#7a3305] rounded-xl px-4 py-3 text-sm mb-4">
          ⚠️ {t.problem_open(b.problem_by === b.owner_id ? t.who_owner : t.who_renter, b.problem_note ?? "")}
        </p>
      )}

      {/* Penyewa menandai barang sudah kembali */}
      {isRenter && status === "paid" && afterPickup && (
        <div className="card mb-4">
          <h2 className="font-bold mb-1">{t.return_h}</h2>
          {b.returned_at ? (
            <p className="text-sm text-mute">{b.problem_at ? t.return_marked_short(returnedAt) : t.return_marked_renter(returnedAt, autoAt)}</p>
          ) : (
            <>
              <p className="text-sm text-mute mb-3">{t.return_mark_p}</p>
              <form action={markReturned}>
                <input type="hidden" name="id" value={b.id} />
                <button className="btn-blue w-full h-11">✓ {t.return_mark_btn}</button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Konfirmasi barang kembali (pemilik) */}
      {isOwner && status === "paid" && (
        <div className="card mb-4">
          <h2 className="font-bold mb-1">{t.complete_h}</h2>
          {afterPickup ? (
            <>
              {b.returned_at && !b.problem_at ? (
                <p className="text-sm font-semibold mb-2">{t.return_marked_owner(returnedAt, autoAt)}</p>
              ) : !b.returned_at ? (
                <>
                  <p className="text-sm mb-2">{t.return_not_marked_owner}</p>
                  <p className="text-xs text-mute mb-2">{t.owner_confirm_late}</p>
                </>
              ) : null}
              <p className="text-sm text-mute mb-3">{t.complete_p}</p>
              <form action={completeBooking}>
                <input type="hidden" name="id" value={b.id} />
                <button className="btn-blue w-full h-11">✓ {t.complete_btn}</button>
              </form>
            </>
          ) : (
            <p className="text-sm text-mute">{t.complete_wait}</p>
          )}
        </div>
      )}

      {/* Laporkan masalah (pemilik atau penyewa) */}
      {(isOwner || isRenter) && ((status === "paid" && afterPickup && !b.problem_at) || canDispute) && (
        <details className="card mb-4">
          <summary className="cursor-pointer font-bold text-[#7a3305]">⚠️ {t.problem_h}</summary>
          <p className="text-sm text-mute my-3">{t.problem_p}</p>
          <form action={reportProblem} className="grid gap-2">
            <input type="hidden" name="id" value={b.id} />
            <textarea name="note" required maxLength={500} rows={3} placeholder={t.problem_ph} className="input" />
            <button className="btn-ghost text-[#7a3305]">{t.problem_btn}</button>
          </form>
        </details>
      )}

      {/* Batalkan */}
      {(status === "pending_payment" || (status === "paid" && now < new Date(b.pickup_at).getTime())) && (
        <details className="card mb-4">
          <summary className="cursor-pointer font-bold text-red-700">{t.cancel_h}</summary>
          <p className="text-sm my-3">
            {status === "pending_payment"
              ? t.cancel_unpaid
              : isOwner
                ? t.cancel_owner(rp(refund.amount))
                : refund.full
                  ? t.cancel_full(rp(refund.amount))
                  : t.cancel_half(rp(refund.amount))}
          </p>
          {status === "paid" && <p className="text-xs text-mute mb-3">{t.book_policy}</p>}
          <form action={cancelBooking}>
            <input type="hidden" name="id" value={b.id} />
            <button className="btn-ghost text-red-700 w-full">{t.cancel_btn}</button>
          </form>
        </details>
      )}
    </div>
  );
}
