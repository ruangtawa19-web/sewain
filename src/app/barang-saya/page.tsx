import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured, photoUrl } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { firstPhoto, ITEM_CARD_SELECT, type ItemCardData } from "@/lib/data";
import { rp } from "@/lib/dict";
import { CatIcon, catBg } from "@/components/CatIcon";
import { SetupNotice } from "@/components/SetupNotice";
import { deleteItem, setGap, toggleItem } from "./actions";
import { GAP_OPTIONS } from "@/lib/booking";

export default async function MyItemsPage() {
  const { t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { supabase, user, profile } = await getSession();
  if (!user) redirect("/masuk?next=/barang-saya");
  const verified = profile?.ktp_status === "approved";
  const { data } = await supabase.from("items").select(`${ITEM_CARD_SELECT}, gap_hours`).eq("owner_id", user.id).order("created_at", { ascending: false });
  const items = (data ?? []) as unknown as (ItemCardData & { gap_hours?: number })[];

  return (
    <div className="container-x py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl font-extrabold tracking-tight">{t.myitems_h}</h1>
        {verified && <Link href="/barang-saya/baru" className="btn-orange">+ {t.new_item}</Link>}
      </div>
      {!verified && (
        <div className="rounded-2xl bg-peach text-[#7a3305] p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold">{t.need_ktp}</span>
          <Link href="/akun#ktp" className="btn-blue">{t.go_verify}</Link>
        </div>
      )}
      {items.length === 0 ? (
        <p className="text-mute">{t.no_items}</p>
      ) : (
        <ul className="grid gap-3">
          {items.map((it) => {
            const photo = firstPhoto(it.photos);
            const icon = it.category?.icon ?? "cam";
            return (
              <li key={it.id} className="card p-3 flex flex-wrap items-center gap-3">
                <div className="w-20 h-16 rounded-xl overflow-hidden grid place-items-center flex-none" style={{ background: catBg[icon] }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {photo ? <img src={photoUrl(photo)} alt="" className="w-full h-full object-cover" /> : <CatIcon name={icon} className="w-3/4" />}
                </div>
                <div className="flex-1 min-w-40">
                  <b className="block leading-snug">{it.title}</b>
                  <span className="text-mute text-[13px]">
                    {rp(it.price_per_day)} / {t.per_day} · Deposit {rp(it.deposit)} · {it.city?.name}
                  </span>
                  <span className={`ml-2 inline-block rounded-md px-2 py-0.5 text-xs font-bold ${it.is_available ? "bg-[#eaf7f0] text-[#0d5c37]" : "bg-soft text-mute"}`}>
                    {it.is_available ? t.active : t.inactive}
                  </span>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Link href={`/barang/${it.id}`} className="btn-ghost">{t.view}</Link>
                  <form action={toggleItem}>
                    <input type="hidden" name="id" value={it.id} />
                    <input type="hidden" name="next" value={String(!it.is_available)} />
                    <button className="btn-ghost">{it.is_available ? t.deactivate : t.activate}</button>
                  </form>
                  <form action={setGap} className="flex gap-1" title={t.gap_label}>
                    <input type="hidden" name="id" value={it.id} />
                    <select name="gap_hours" defaultValue={it.gap_hours ?? 2} aria-label={t.gap_label} className="input py-2 w-auto">
                      {GAP_OPTIONS.map((h) => (
                        <option key={h} value={h}>{t.gap_short(h)}</option>
                      ))}
                    </select>
                    <button className="btn-ghost">{t.gap_save}</button>
                  </form>
                  <form action={deleteItem}>
                    <input type="hidden" name="id" value={it.id} />
                    <button className="btn-ghost text-red-700">{t.delete}</button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
