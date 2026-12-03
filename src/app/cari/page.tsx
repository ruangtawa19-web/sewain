import Link from "next/link";
import { getT } from "@/lib/lang";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/env";
import { getRefs, ITEM_CARD_SELECT, type ItemCardData } from "@/lib/data";
import { catName } from "@/lib/dict";
import { ItemCard } from "@/components/ItemCard";
import { SetupNotice } from "@/components/SetupNotice";

const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
const num = (v: string) => {
  const n = parseInt(v.replace(/\D/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export default async function SearchPage({ searchParams }: PageProps<"/cari">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const sp = await searchParams;
  const q = str(sp.q).slice(0, 80);
  const kota = str(sp.kota);
  const kategori = str(sp.kategori);
  const min = num(str(sp.min));
  const max = num(str(sp.max));

  const supabase = await createClient();
  const { cities, categories } = await getRefs(supabase);
  const city = cities.find((c) => c.slug === kota);
  const cat = categories.find((c) => c.slug === kategori);

  let query = supabase.from("items").select(ITEM_CARD_SELECT).eq("is_available", true);
  if (q) query = query.ilike("title", `%${q.replace(/[%_,()]/g, " ")}%`);
  if (city) query = query.eq("city_id", city.id);
  if (cat) query = query.eq("category_id", cat.id);
  if (min) query = query.gte("price_per_day", min);
  if (max) query = query.lte("price_per_day", max);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(60);
  const items = (data ?? []) as unknown as ItemCardData[];

  return (
    <div className="container-x py-6">
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.search_h}</h1>
      <form className="card grid grid-cols-2 md:grid-cols-6 gap-3 items-end mb-5">
        <label className="col-span-2">
          <span className="label">{t.s_what}</span>
          <input name="q" defaultValue={q} placeholder={t.s_what_ph} className="input" />
        </label>
        <label>
          <span className="label">{t.s_city}</span>
          <select name="kota" defaultValue={city?.slug ?? ""} className="input">
            <option value="">{t.s_all_city}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t.s_cat}</span>
          <select name="kategori" defaultValue={cat?.slug ?? ""} className="input">
            <option value="">{t.s_all_cat}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{catName(c, lang)}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t.price_min}</span>
          <input name="min" inputMode="numeric" defaultValue={min ?? ""} placeholder="50000" className="input" />
        </label>
        <label>
          <span className="label">{t.price_max}</span>
          <input name="max" inputMode="numeric" defaultValue={max ?? ""} placeholder="500000" className="input" />
        </label>
        <div className="col-span-2 md:col-span-6 flex gap-2">
          <button className="btn-orange">{t.apply}</button>
          <Link href="/cari" className="btn-ghost">{t.reset}</Link>
        </div>
      </form>

      {error ? <p className="text-red-700">{t.error}: {error.message}</p> : null}
      <p className="text-mute text-sm mb-3">{t.results(items.length)}</p>
      {items.length ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {items.map((it) => (
            <ItemCard key={it.id} item={it} t={t} />
          ))}
        </div>
      ) : (
        <p className="text-mute">{t.no_results}</p>
      )}
    </div>
  );
}
