import type { Category, City, Dict, Lang } from "@/lib/dict";
import { catName } from "@/lib/dict";

export function SearchBar({ t, lang, cities, categories }: { t: Dict; lang: Lang; cities: City[]; categories: Category[] }) {
  const fld = "px-3 py-1.5 border-b md:border-b-0 md:border-r border-line";
  const small = "block text-xs font-semibold text-mute";
  const ctl = "w-full bg-transparent font-semibold text-sm text-ink outline-none py-1";
  return (
    <form action="/cari" className="bg-white rounded-2xl p-2 grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_auto] gap-1.5 max-w-3xl relative z-10 shadow-[0_12px_28px_-14px_rgba(0,0,0,.45)]">
      <label className={fld}>
        <small className={small}>{t.s_what}</small>
        <input name="q" placeholder={t.s_what_ph} className={ctl} />
      </label>
      <label className={fld}>
        <small className={small}>{t.s_city}</small>
        <select name="kota" className={ctl} defaultValue="">
          <option value="">{t.s_all_city}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.slug}>{c.name}</option>
          ))}
        </select>
      </label>
      <label className={fld}>
        <small className={small}>{t.s_cat}</small>
        <select name="kategori" className={ctl} defaultValue="">
          <option value="">{t.s_all_cat}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>{catName(c, lang)}</option>
          ))}
        </select>
      </label>
      <button className="btn-orange h-12 px-6 self-center">{t.s_btn}</button>
    </form>
  );
}
