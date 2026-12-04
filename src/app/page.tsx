import Link from "next/link";
import { getT } from "@/lib/lang";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/env";
import { getRefs, ITEM_CARD_SELECT, type ItemCardData } from "@/lib/data";
import { catName } from "@/lib/dict";
import { CatIcon } from "@/components/CatIcon";
import { ItemCard } from "@/components/ItemCard";
import { SearchBar } from "@/components/SearchBar";
import { SetupNotice } from "@/components/SetupNotice";

export default async function Home() {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;

  const supabase = await createClient();
  const [{ cities, categories }, { data: items }] = await Promise.all([
    getRefs(supabase),
    supabase.from("items").select(ITEM_CARD_SELECT).eq("is_available", true).order("created_at", { ascending: false }).limit(8),
  ]);

  return (
    <>
      <section className="bg-gradient-to-br from-brand to-brand-2 text-white relative overflow-hidden">
        <div className="container-x py-10 md:py-14">
          <h1 className="text-[clamp(28px,5vw,44px)] leading-[1.08] tracking-tight font-extrabold max-w-[20ch] mb-2.5">{t.hero_h}</h1>
          <p className="text-[#dbe4ff] max-w-[46ch] mb-6">{t.hero_p}</p>
          <SearchBar t={t} lang={lang} cities={cities} categories={categories} />
        </div>
        <svg className="hidden lg:block absolute -right-2.5 -bottom-3.5 w-[min(36%,420px)]" viewBox="0 0 420 260" aria-hidden="true">
          <circle cx="300" cy="150" r="130" fill="#2f66f2" />
          <g transform="translate(150 60) scale(1.5)">
            <path d="M10 72 50 14 90 72Z" fill="#ff7a1a" />
            <path d="M50 14 90 72H66Z" fill="#d95d08" />
            <path d="M40 72 50 46 60 72Z" fill="#0f1f5c" />
            <rect x="4" y="71" width="92" height="4" rx="2" fill="#0f1f5c" />
          </g>
        </svg>
      </section>

      <section className="container-x py-8">
        <h2 className="text-[22px] font-bold tracking-tight mb-3.5">{t.cat_h}</h2>
        <div className="stagger flex md:grid md:grid-cols-4 gap-3 overflow-x-auto snap-x -mx-4 px-4 md:mx-0 md:px-0 pb-1 [scrollbar-width:none]">
          {categories.map((c) => (
            <Link key={c.id} href={`/cari?kategori=${c.slug}`} className="snap-start flex-none md:flex-auto bg-sky rounded-2xl p-3 md:p-3.5 flex items-center gap-2.5 md:gap-3 font-bold whitespace-nowrap transition duration-200 hover:ring-2 hover:ring-brand hover:-translate-y-0.5 active:scale-95">
              <CatIcon name={c.icon} className="w-9 h-9 md:w-11 md:h-11 flex-none" />
              <span>{catName(c, lang)}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="container-x pb-8">
        <div className="flex items-baseline justify-between gap-3 mb-3.5">
          <h2 className="text-[22px] font-bold tracking-tight">{t.pop_h}</h2>
          <Link href="/cari" className="text-sm font-semibold text-brand">{t.pop_all} →</Link>
        </div>
        {items && items.length ? (
          <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {(items as unknown as ItemCardData[]).map((it) => (
              <ItemCard key={it.id} item={it} t={t} />
            ))}
          </div>
        ) : (
          <p className="text-mute">{t.no_results}</p>
        )}
      </section>

      <section id="cara-kerja" className="container-x pb-8">
        <h2 className="text-[22px] font-bold tracking-tight mb-3.5">{t.how_h}</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {[
            [t.st1h, t.st1p],
            [t.st2h, t.st2p],
            [t.st3h, t.st3p],
          ].map(([h, p], i) => (
            <div key={i} className="bg-soft rounded-2xl p-5">
              <div className="w-9 h-9 rounded-full bg-orange text-white font-extrabold grid place-items-center mb-2.5">{i + 1}</div>
              <h3 className="font-bold mb-1">{h}</h3>
              <p className="text-mute text-sm">{p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-night text-white">
        <div className="container-x py-7 grid md:grid-cols-3 gap-5">
          {[
            [t.tr1b, t.tr1s],
            [t.tr2b, t.tr2s],
            [t.tr3b, t.tr3s],
          ].map(([b, s]) => (
            <div key={b}>
              <b className="block">{b}</b>
              <span className="text-[#c3cff5] text-sm">{s}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-peach">
        <div className="container-x py-8 flex flex-wrap gap-4 items-center justify-between">
          <div>
            <h2 className="text-xl font-bold">{t.cta_h}</h2>
            <p className="text-mute text-sm mt-0.5">{t.cta_p}</p>
          </div>
          <Link href="/barang-saya/baru" className="btn-blue">{t.cta_b}</Link>
        </div>
      </section>
    </>
  );
}
