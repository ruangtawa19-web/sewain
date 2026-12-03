"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image";
import { catName, dict, PLATFORM_FEE, rp, type Category, type City, type Lang } from "@/lib/dict";

const toInt = (s: string) => parseInt(s.replace(/\D/g, ""), 10) || 0;

export function NewItemForm({ lang, userId, cities, categories, defaultCity }: { lang: Lang; userId: string; cities: City[]; categories: Category[]; defaultCity: number | null }) {
  const t = dict[lang];
  const router = useRouter();
  const [price, setPrice] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const pickFiles = (list: File[]) => {
    previews.forEach((u) => URL.revokeObjectURL(u));
    setFiles(list);
    setPreviews(list.map((f) => URL.createObjectURL(f)));
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const p = toInt(price);
  const fee = Math.round(p * PLATFORM_FEE);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!files.length) return setErr(t.required_photo);
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr(null);
    const supabase = createClient();
    try {
      const paths: string[] = [];
      for (const file of files) {
        const path = `${userId}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from("item-photos").upload(path, await shrinkImage(file), { contentType: "image/jpeg" });
        if (error) throw error;
        paths.push(path);
      }
      const { data: item, error } = await supabase
        .from("items")
        .insert({
          owner_id: userId,
          title: String(f.get("title")).trim(),
          description: String(f.get("description") ?? "").trim(),
          category_id: Number(f.get("category_id")),
          city_id: Number(f.get("city_id")),
          area: String(f.get("area") ?? "").trim(),
          price_per_day: p,
          deposit: toInt(String(f.get("deposit") ?? "")),
          available_from: String(f.get("available_from") || "") || null,
          available_until: String(f.get("available_until") || "") || null,
        })
        .select("id")
        .single();
      if (error) throw error;
      const { error: phErr } = await supabase.from("item_photos").insert(paths.map((path, position) => ({ item_id: item.id, path, position })));
      if (phErr) throw phErr;
      router.push(`/barang/${item.id}`);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid md:grid-cols-[1.3fr_1fr] gap-5 items-start">
      <div className="card grid gap-3">
        <label>
          <span className="label">{t.title}</span>
          <input name="title" required minLength={3} maxLength={120} placeholder={t.title_ph} className="input" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="label">{t.category}</span>
            <select name="category_id" required className="input">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{catName(c, lang)}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">{t.city}</span>
            <select name="city_id" required defaultValue={defaultCity ?? cities[0]?.id} className="input">
              {cities.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span className="label">{t.area}</span>
          <input name="area" placeholder={t.area_ph} className="input" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="label">{t.price}</span>
            <input name="price" required inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="175000" className="input" />
          </label>
          <label>
            <span className="label">{t.deposit}</span>
            <input name="deposit" required inputMode="numeric" placeholder="1500000" className="input" />
          </label>
        </div>
        <label>
          <span className="label">{t.description}</span>
          <textarea name="description" rows={5} placeholder={t.description_ph} className="input" />
        </label>
        <fieldset>
          <span className="label">{t.avail_dates}</span>
          <div className="grid grid-cols-2 gap-3">
            <input name="available_from" type="date" className="input" aria-label={t.avail_from} />
            <input name="available_until" type="date" className="input" aria-label={t.avail_until} />
          </div>
        </fieldset>
        <label>
          <span className="label">{t.photos}</span>
          <input type="file" accept="image/*" multiple className="input" onChange={(e) => pickFiles(Array.from(e.target.files ?? []).slice(0, 6))} />
          <small className="text-mute text-xs">{t.photos_hint}</small>
        </label>
        {previews.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {previews.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt="" className={`aspect-[4/3] w-full object-cover rounded-lg border-2 ${i === 0 ? "border-brand" : "border-transparent"}`} />
            ))}
          </div>
        )}
        {err && <p className="text-sm bg-red-50 text-red-700 rounded-lg px-3 py-2">{err}</p>}
        <button disabled={busy} className="btn-orange h-12">{busy ? t.uploading : t.publish}</button>
      </div>

      <aside className="card md:sticky md:top-3">
        <h2 className="font-bold text-[17px] mb-3">{t.earn_h}</h2>
        <div className="flex justify-between items-baseline flex-wrap gap-2 bg-sky rounded-xl px-3.5 py-3 mb-3 text-night">
          <span className="font-bold">{t.earn_net}</span>
          <strong className="text-[26px] tracking-tight whitespace-nowrap">{rp(p - fee)}</strong>
        </div>
        <table className="w-full text-sm mb-3 border-collapse">
          <tbody className="[&_td]:py-[7px] [&_td]:border-b [&_td]:border-dashed [&_td]:border-line [&_td:last-child]:text-right [&_td:last-child]:font-semibold [&_td:last-child]:whitespace-nowrap">
            <tr><td>{t.earn_price}</td><td>{rp(p)}</td></tr>
            <tr><td>{t.earn_fee}</td><td className="text-[#c2410c]">− {rp(fee)}</td></tr>
            <tr className="[&_td]:border-b-0 [&_td]:border-t-2 [&_td]:border-t-ink [&_td]:border-solid [&_td]:font-extrabold [&_td]:text-base [&_td]:pt-2.5">
              <td>{t.earn_net}</td><td>{rp(p - fee)}</td>
            </tr>
          </tbody>
        </table>
        <p className="text-[12.5px] text-mute">{t.earn_dep}</p>
      </aside>
    </form>
  );
}
