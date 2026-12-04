import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { runAutoComplete } from "@/lib/payments";
import { getT } from "@/lib/lang";
import { rp } from "@/lib/dict";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { STATUS_STYLE, fmtShort, nowMs, type Booking } from "@/lib/booking";

export default async function BookingsPage({ searchParams }: PageProps<"/pesanan">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { supabase, user } = await getSession();
  if (!user) redirect("/masuk?next=/pesanan");
  after(runAutoComplete);
  const sp = await searchParams;
  const tab = sp.tab === "masuk" ? "masuk" : "sewa";

  const { data } = await supabase
    .from("bookings")
    .select("*")
    .eq(tab === "masuk" ? "owner_id" : "renter_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as Booking[];
  const now = nowMs();

  const tabCls = (on: boolean) =>
    `flex-1 text-center rounded-xl py-2.5 text-sm font-bold ${on ? "bg-brand text-white" : "bg-soft text-mute"}`;

  return (
    <div className="container-x py-6 max-w-3xl">
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.bookings_h}</h1>
      <div className="flex gap-2 mb-5">
        <Link href="/pesanan" className={tabCls(tab === "sewa")}>{t.tab_rent}</Link>
        <Link href="/pesanan?tab=masuk" className={tabCls(tab === "masuk")}>{t.tab_incoming}</Link>
      </div>
      {rows.length === 0 && <p className="text-mute">{t.no_bookings}</p>}
      <ul className="stagger grid gap-3">
        {rows.map((b) => {
          const st = b.status === "pending_payment" && new Date(b.expires_at).getTime() < now ? "expired" : b.status;
          return (
            <li key={b.id}>
              <Link href={`/pesanan/${b.id}`} className="card p-4 flex flex-wrap items-center gap-3 hover:border-brand hover:shadow-md active:scale-[.99]">
                <div className="flex-1 min-w-0">
                  <b className="block truncate">{b.item_title}</b>
                  <span className="text-sm text-mute">
                    {fmtShort(b.start_date, lang)} – {fmtShort(b.end_date, lang)} · {b.code}
                  </span>
                </div>
                <div className="text-right">
                  <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[st]}`}>{t[`st_${st}`]}</span>
                  <b className="block text-sm mt-1 tabular-nums">{rp(b.total_amount)}</b>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
