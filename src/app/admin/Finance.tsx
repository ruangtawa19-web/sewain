import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rp, type Dict, type Lang } from "@/lib/dict";
import { STATUS_STYLE, fmtDateTime, fmtShort, waLink, type Booking } from "@/lib/booking";
import { runAutoComplete } from "@/lib/payments";
import { adminFinishBooking, markDebtPaid, markPayoutPaid, markRefundDone, resolveLateFee } from "./actions";

type Refund = { id: string; booking_id: string; renter_id: string; amount: number; kind: string; created_at: string; booking: { code: string; payment_type: string | null } | null };
type Payout = { id: string; booking_id: string; owner_id: string; amount: number; kind: string; created_at: string; booking: { code: string } | null };

// Halaman admin: dana ditahan, komisi, refund manual, transfer ke pemilik.
export async function Finance({ supabase, t, lang }: { supabase: SupabaseClient; t: Dict; lang: Lang }) {
  await runAutoComplete();
  const nowIso = new Date().toISOString();
  const [{ data: held }, { data: earned }, { data: refunds }, { data: payouts }, { data: recent }, { data: attention }, { data: lates }] = await Promise.all([
    supabase.from("bookings").select("total_amount, platform_fee").eq("status", "paid"),
    supabase.from("bookings").select("commission_earned").gt("commission_earned", 0),
    supabase.from("refunds").select("id, booking_id, renter_id, amount, kind, created_at, booking:bookings(code, payment_type)").eq("status", "manual").order("created_at"),
    supabase.from("payouts").select("id, booking_id, owner_id, amount, kind, created_at, booking:bookings(code)").eq("status", "to_pay").order("created_at"),
    supabase.from("bookings").select("*").order("created_at", { ascending: false }).limit(20),
    supabase.from("bookings").select("*").eq("status", "paid")
      .or(`problem_at.not.is.null,and(returned_at.is.null,return_due_at.lt."${nowIso}")`).order("return_due_at"),
    supabase.from("bookings").select("*").eq("status", "completed")
      .or("late_fee_status.in.(held,disputed),and(late_fee_debt.gt.0,debt_paid_at.is.null)").order("completed_at"),
  ]);
  const late = (lates ?? []) as Booking[];
  const att = (attention ?? []) as Booking[];
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const heldTotal = sum((held ?? []).map((b) => b.total_amount));
  const pendingComm = sum((held ?? []).map((b) => b.platform_fee));
  const earnedTotal = sum((earned ?? []).map((b) => b.commission_earned));
  const rf = (refunds ?? []) as unknown as Refund[];
  const po = (payouts ?? []) as unknown as Payout[];

  const ids = [...new Set([...rf.map((r) => r.renter_id), ...po.map((p) => p.owner_id), ...att.flatMap((b) => [b.owner_id, b.renter_id]), ...late.map((b) => b.renter_id)])];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, phone").in("id", ids) : { data: [] };
  const who = new Map((people ?? []).map((p) => [p.id as string, p as { full_name: string; phone: string | null }]));
  const kindLabel: Record<string, string> = { cancel: t.kind_cancel, owner_cancel: t.kind_owner_cancel, deposit: t.kind_deposit, conflict: t.kind_conflict, late_fee: t.kind_late_fee };

  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.fin_h}</h1>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        <Stat label={t.fin_held} value={rp(heldTotal)} tone="bg-sky text-night" />
        <Stat label={t.fin_comm} value={rp(earnedTotal)} tone="bg-[#eaf7f0] text-[#0d5c37]" />
        <Stat label={t.fin_comm_pending} value={rp(pendingComm)} tone="bg-soft text-ink" />
        <Stat label={t.fin_refund_todo} value={`${rf.length} · ${rp(sum(rf.map((r) => r.amount)))}`} tone="bg-peach text-[#7a3305]" />
      </div>

      <h2 className="font-bold text-lg mb-1">{t.fin_attention} ({att.length})</h2>
      <p className="text-sm text-mute mb-3">{t.fin_attention_hint}</p>
      {att.length === 0 && <p className="text-mute mb-6">{t.fin_empty}</p>}
      <div className="grid gap-3 mb-8">
        {att.map((b) => (
          <div key={b.id} className="card p-4 grid gap-2 border-[#f3c9a5]">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span>
                <Link href={`/pesanan/${b.id}`} className="font-bold text-brand">{b.code}</Link> · {b.item_title}
              </span>
              <b className="text-[#7a3305]">{b.problem_at ? t.fin_problem : t.fin_overdue}</b>
            </div>
            {b.problem_at && (
              <p className="text-sm bg-peach/60 rounded-lg px-3 py-2">
                {t.problem_open(b.problem_by === b.owner_id ? t.who_owner : t.who_renter, b.problem_note ?? "")}
              </p>
            )}
            <p className="text-xs text-mute">
              {t.return_by}: {fmtDateTime(b.return_due_at, lang)} WIB
              {b.returned_at && <> · {t.fin_marked_returned}: {fmtDateTime(b.returned_at, lang)} WIB</>}
            </p>
            <div>{t.owner_label}: <Person p={who.get(b.owner_id)} t={t} /></div>
            <div>{t.renter_label}: <Person p={who.get(b.renter_id)} t={t} /></div>
            <form action={adminFinishBooking}>
              <input type="hidden" name="id" value={b.id} />
              <button className="btn-ghost">✓ {t.fin_finish} · {rp(b.deposit)}</button>
            </form>
          </div>
        ))}
      </div>

      <h2 className="font-bold text-lg mb-1">{t.fin_late} ({late.length})</h2>
      <p className="text-sm text-mute mb-3">{t.fin_late_hint}</p>
      {late.length === 0 && <p className="text-mute mb-6">{t.fin_empty}</p>}
      <div className="grid gap-3 mb-8">
        {late.map((b) => (
          <div key={b.id} className={`card p-4 grid gap-2 ${b.late_fee_status === "disputed" ? "border-[#f3c9a5]" : ""}`}>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span>
                <Link href={`/pesanan/${b.id}`} className="font-bold text-brand">{b.code}</Link> · {b.item_title}
                {b.late_fee_status === "disputed" && <b className="text-[#7a3305]"> · {t.fin_disputed}</b>}
              </span>
              <b className="tabular-nums">{rp(b.late_fee)}</b>
            </div>
            <p className="text-xs text-mute">
              {t.return_by}: {fmtDateTime(b.return_due_at, lang)} WIB · {t.return_time_label}: {b.return_time ? fmtDateTime(b.return_time, lang) : "—"} WIB · {t.late_calc(b.late_days, rp(b.price_per_day), rp(b.late_fee))}
            </p>
            {b.problem_note && b.late_fee_status === "disputed" && (
              <p className="text-sm bg-peach/60 rounded-lg px-3 py-2">
                {t.problem_open(b.problem_by === b.owner_id ? t.who_owner : t.who_renter, b.problem_note)}
              </p>
            )}
            {(b.late_fee_status === "held" || b.late_fee_status === "disputed") && (
              <form action={resolveLateFee} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={b.id} />
                <input type="datetime-local" name="return_at" aria-label={t.fin_late_return_ph} className="input flex-1 min-w-[12rem] py-2" />
                <button className="btn-blue">✓ {t.fin_late_resolve}</button>
                {b.late_fee_status === "held" && b.dispute_until && (
                  <span className="text-xs text-mute w-full">{t.fin_late_held_until(fmtDateTime(b.dispute_until, lang) + " WIB")}</span>
                )}
              </form>
            )}
            {b.late_fee_debt > 0 && !b.debt_paid_at && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1">{t.late_debt}: <b className="text-red-700 tabular-nums">{rp(b.late_fee_debt)}</b> · {t.renter_label}: <Person p={who.get(b.renter_id)} t={t} /></span>
                <form action={markDebtPaid}>
                  <input type="hidden" name="id" value={b.id} />
                  <button className="btn-ghost">✓ {t.fin_debt_paid}</button>
                </form>
              </div>
            )}
          </div>
        ))}
      </div>

      <h2 className="font-bold text-lg mb-1">{t.fin_refund_todo} ({rf.length})</h2>
      <p className="text-sm text-mute mb-3">{t.fin_refund_hint}</p>
      {rf.length === 0 && <p className="text-mute mb-6">{t.fin_empty}</p>}
      <div className="grid gap-3 mb-8">
        {rf.map((r) => (
          <div key={r.id} className="card p-4 grid gap-2">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-sm">
                <Link href={`/pesanan/${r.booking_id}`} className="font-bold text-brand">{r.booking?.code}</Link> · {kindLabel[r.kind]} · {r.booking?.payment_type ?? "—"}
              </span>
              <b className="tabular-nums">{rp(r.amount)}</b>
            </div>
            <div>{t.renter_label}: <Person p={who.get(r.renter_id)} t={t} /></div>
            <form action={markRefundDone} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={r.id} />
              <input name="note" placeholder={t.note_ph} className="input flex-1 min-w-[12rem] py-2" />
              <button className="btn-blue">✓ {t.mark_refunded}</button>
            </form>
          </div>
        ))}
      </div>

      <h2 className="font-bold text-lg mb-1">{t.fin_payout_todo} ({po.length})</h2>
      <p className="text-sm text-mute mb-3">{t.fin_payout_hint}</p>
      {po.length === 0 && <p className="text-mute mb-6">{t.fin_empty}</p>}
      <div className="grid gap-3 mb-8">
        {po.map((p) => (
          <div key={p.id} className="card p-4 grid gap-2">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-sm"><Link href={`/pesanan/${p.booking_id}`} className="font-bold text-brand">{p.booking?.code}</Link> · {p.kind === "late_fee" ? t.po_kind_late_fee : t.po_kind_rental}</span>
              <b className="tabular-nums">{rp(p.amount)}</b>
            </div>
            <div>{t.owner_label}: <Person p={who.get(p.owner_id)} t={t} /></div>
            <form action={markPayoutPaid} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input name="note" placeholder={t.note_ph} className="input flex-1 min-w-[12rem] py-2" />
              <button className="btn-blue">✓ {t.mark_paid}</button>
            </form>
          </div>
        ))}
      </div>

      <h2 className="font-bold text-lg mb-3">{t.fin_recent}</h2>
      <ul className="grid gap-2">
        {((recent ?? []) as Booking[]).map((b) => (
          <li key={b.id}>
            <Link href={`/pesanan/${b.id}`} className="card p-3 flex flex-wrap items-center gap-2 text-sm hover:border-brand">
              <span className="flex-1 min-w-[12rem]">
                <b>{b.code}</b> · {b.item_title}
                <span className="block text-xs text-mute">
                  {fmtShort(b.start_date, lang)} – {fmtShort(b.end_date, lang)} · {fmtDateTime(b.created_at, lang)}
                </span>
              </span>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[b.status]}`}>{t[`st_${b.status}`]}</span>
              <b className="tabular-nums w-28 text-right">{rp(b.total_amount)}</b>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Person({ p, t }: { p?: { full_name: string; phone: string | null }; t: Dict }) {
  return (
    <span className="text-sm">
      <b>{p?.full_name || "—"}</b>{" "}
      {p?.phone ? (
        <a href={waLink(p.phone)} target="_blank" rel="noreferrer" className="text-brand tabular-nums">{p.phone}</a>
      ) : (
        <span className="text-mute">· {t.no_phone}</span>
      )}
    </span>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className={`rounded-2xl px-4 py-3 ${tone}`}>
      <small className="block text-xs font-bold">{label}</small>
      <strong className="text-xl tabular-nums">{value}</strong>
    </div>
  );
}
