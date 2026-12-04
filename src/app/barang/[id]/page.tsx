import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/lib/lang";
import { getSession } from "@/lib/supabase/server";
import { isConfigured, photoUrl } from "@/lib/supabase/env";
import { catName, type Category } from "@/lib/dict";
import { Gallery } from "@/components/Gallery";
import { BookingBox, type BookAccess } from "@/components/BookingBox";
import { jakartaToday } from "@/lib/booking";
import { rp } from "@/lib/dict";
import { startChat } from "./actions";
import { SetupNotice } from "@/components/SetupNotice";

type ItemDetail = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  area: string;
  price_per_day: number;
  deposit: number;
  is_available: boolean;
  available_from: string | null;
  available_until: string | null;
  city: { name: string; slug: string } | null;
  category: Category | null;
  photos: { path: string; position: number }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ItemPage({ params }: PageProps<"/barang/[id]">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { supabase, user, profile } = await getSession();
  const { data } = await supabase
    .from("items")
    .select(
      "id, owner_id, title, description, area, price_per_day, deposit, is_available, available_from, available_until, city:cities(name, slug), category:categories(id, slug, name_id, name_en, icon), photos:item_photos(path, position)"
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const item = data as unknown as ItemDetail;

  const [{ data: owner }, { data: busy }] = await Promise.all([
    supabase.from("public_profiles").select("full_name, is_verified, created_at").eq("id", item.owner_id).maybeSingle(),
    supabase.rpc("item_busy_dates", { p_item: item.id }),
  ]);
  const access: BookAccess = !user
    ? "guest"
    : user.id === item.owner_id
      ? "own"
      : profile?.ktp_status !== "approved"
        ? "need_ktp"
        : !profile?.phone?.trim()
          ? "need_phone"
          : "ok";

  const urls = [...(item.photos ?? [])].sort((a, b) => a.position - b.position).map((p) => photoUrl(p.path));
  const fmtDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString(lang === "en" ? "en-GB" : "id-ID", { day: "numeric", month: "short", year: "numeric" });
  const ownerName = owner?.full_name || t.owner_fallback;
  const initials = ownerName.split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="container-x">
      <div className="pt-3.5 text-[13px] text-mute">
        {item.city && <Link href={`/cari?kota=${item.city.slug}`}>{item.city.name}</Link>}
        {item.category && (
          <>
            {" › "}
            <Link href={`/cari?kategori=${item.category.slug}${item.city ? `&kota=${item.city.slug}` : ""}`}>{catName(item.category, lang)}</Link>
          </>
        )}
      </div>
      <div className="grid md:grid-cols-[1.35fr_1fr] gap-6 py-4 pb-24 md:pb-8 items-start">
        <div>
          <Gallery urls={urls} icon={item.category?.icon ?? "cam"} alt={item.title} />
          <h1 className="text-[clamp(22px,3.4vw,30px)] leading-tight font-extrabold tracking-tight mt-4 mb-1.5">{item.title}</h1>
          <div className="text-mute text-sm">{[item.area, item.city?.name].filter(Boolean).join(", ")}</div>

          <div className="flex items-center gap-3 border border-line rounded-2xl p-3 my-4">
            <span className="w-11 h-11 rounded-full bg-orange text-white font-extrabold grid place-items-center flex-none">{initials}</span>
            <div className="flex-1">
              <b>{ownerName}</b>
              {owner?.created_at && <small className="block text-mute text-[13px]">{t.owner_since(new Date(owner.created_at).getFullYear())}</small>}
            </div>
            {owner?.is_verified ? (
              <span className="text-ok font-bold text-[13px] whitespace-nowrap">{t.verified}</span>
            ) : (
              <span className="text-mute text-[13px]">{t.not_verified}</span>
            )}
          </div>
          {user?.id !== item.owner_id && (
            <form action={startChat} className="-mt-2 mb-4">
              <input type="hidden" name="item_id" value={item.id} />
              <button className="btn-ghost w-full h-11">💬 {t.chat_owner}</button>
            </form>
          )}

          {item.description && (
            <div className="mt-5">
              <h2 className="font-bold text-[17px] mb-2">{t.about_item}</h2>
              <p className="text-mute text-sm whitespace-pre-line">{item.description}</p>
            </div>
          )}
          <div className="mt-5">
            <h2 className="font-bold text-[17px] mb-2">{t.availability}</h2>
            <p className="text-mute text-sm">
              {!item.is_available
                ? t.unavailable
                : item.available_from || item.available_until
                  ? `${t.avail_from} ${item.available_from ? fmtDate(item.available_from) : "—"} ${t.avail_until} ${item.available_until ? fmtDate(item.available_until) : "—"}`
                  : t.avail_any}
            </p>
          </div>
          <div className="mt-5">
            <h2 className="font-bold text-[17px] mb-2">{t.dep_h}</h2>
            <p className="text-mute text-sm">{t.dep_p}</p>
          </div>
        </div>
        <BookingBox
          lang={lang}
          itemId={item.id}
          price={item.price_per_day}
          deposit={item.deposit}
          available={item.is_available}
          availFrom={item.available_from}
          availUntil={item.available_until}
          busy={(busy ?? []) as { start_date: string; end_date: string; free_at: string }[]}
          today={jakartaToday()}
          access={access}
        />
      </div>
      {/* HP: tombol pesan selalu terlihat di bawah layar */}
      {item.is_available && access !== "own" && (
        <div className="md:hidden fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-20 bar-in border-t border-line bg-white/95 backdrop-blur">
          <div className="container-x flex items-center gap-3 py-2.5">
            <div className="flex-1 leading-tight">
              <b className="text-lg tabular-nums">{rp(item.price_per_day)}</b>
              <small className="text-mute"> / {t.per_day}</small>
              <span className="block text-xs text-mute">Deposit {rp(item.deposit)}</span>
            </div>
            <a href="#pesan" className="btn-orange h-11 px-5">{t.pick_date_cta}</a>
          </div>
        </div>
      )}
    </div>
  );
}
