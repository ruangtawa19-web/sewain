"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image";
import { catName, dict, friendlyError, PLATFORM_FEE, rp, type Category, type City, type Lang } from "@/lib/dict";
import { GAP_OPTIONS } from "@/lib/booking";
import { FilePick } from "@/components/FilePick";

const toInt = (s: string) => parseInt(s.replace(/\D/g, ""), 10) || 0;

export function NewItemForm({ lang, userId, cities, categories, defaultCity }: { lang: Lang; userId: string; cities: City[]; categories: Category[]; defaultCity: number | null }) {
  const t = dict[lang];
  const router = useRouter();
  const [price, setPrice] = useState("");
  // Foto pertama di daftar = sampul.
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const addFiles = (list: File[]) =>
    setPhotos((cur) => [...cur, ...list.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 6));
  const move = (i: number, to: number) =>
    setPhotos((cur) => {
      if (to < 0 || to >= cur.length) return cur;
      const next = [...cur];
      const [x] = next.splice(i, 1);
      next.splice(to, 0, x);
      return next;
    });
  const removeAt = (i: number) =>
    setPhotos((cur) => {
      URL.revokeObjectURL(cur[i].url);
      return cur.filter((_, k) => k !== i);
    });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const p = toInt(price);
  const fee = Math.round(p * PLATFORM_FEE);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!photos.length) return setErr(t.required_photo);
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr(null);
    const supabase = createClient();
    try {
      // Foto diperkecil dulu di HP, lalu diunggah bersamaan supaya cepat.
      let done = 0;
      setProgress(t.uploading_n(0, photos.length));
      const paths = await Promise.all(
        photos.map(async ({ file }) => {
          const path = `${userId}/${crypto.randomUUID()}.jpg`;
          const { error } = await supabase.storage.from("item-photos").upload(path, await shrinkImage(file), { contentType: "image/jpeg" });
          if (error) throw error;
          done += 1;
          setProgress(t.uploading_n(done, photos.length));
          return path;
        })
      );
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
          gap_hours: Number(f.get("gap_hours") ?? 2),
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
      setErr(friendlyError(t, e));
      setProgress(null);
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
          <span className="label">{t.gap_label}</span>
          <select name="gap_hours" defaultValue={2} className="input">
            {GAP_OPTIONS.map((h) => (
              <option key={h} value={h}>{t.gap_opt(h)}</option>
            ))}
          </select>
          <span className="block text-xs text-mute mt-1">{t.gap_hint}</span>
        </label>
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
        <div>
          <span className="label">{t.photos}</span>
          {photos.length < 6 && <FilePick lang={lang} multiple onFiles={addFiles} />}
          <small className="text-mute text-xs">{t.photos_order_hint}</small>
        </div>
        {photos.length > 0 && (
          <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {photos.map((ph, i) => (
              <li key={ph.url} className={`rounded-xl overflow-hidden border-2 ${i === 0 ? "border-orange" : "border-line"}`}>
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ph.url} alt="" className="aspect-[4/3] w-full object-cover" />
                  {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-orange text-white text-xs font-bold px-2 py-0.5">{t.cover}</span>}
                </div>
                <div className="flex items-center gap-1 p-1.5 bg-white">
                  <button type="button" aria-label={t.move_left} disabled={i === 0} onClick={() => move(i, i - 1)} className="w-9 h-9 rounded-lg border border-line font-bold text-brand disabled:opacity-30 cursor-pointer">◀</button>
                  <button type="button" aria-label={t.move_right} disabled={i === photos.length - 1} onClick={() => move(i, i + 1)} className="w-9 h-9 rounded-lg border border-line font-bold text-brand disabled:opacity-30 cursor-pointer">▶</button>
                  {i !== 0 && (
                    <button type="button" onClick={() => move(i, 0)} className="flex-1 h-9 rounded-lg text-xs font-bold text-brand hover:bg-sky cursor-pointer">{t.make_cover}</button>
                  )}
                  <button type="button" aria-label={t.remove} onClick={() => removeAt(i)} className="ml-auto w-9 h-9 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer">✕</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {err && <p className="text-sm bg-red-50 text-red-700 rounded-lg px-3 py-2">{err}</p>}
        <button disabled={busy} className="btn-orange h-12">{busy ? progress ?? t.uploading : t.publish}</button>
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
