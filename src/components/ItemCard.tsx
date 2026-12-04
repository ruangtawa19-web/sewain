import Link from "next/link";
import { CatIcon, catBg } from "./CatIcon";
import { rp, type Dict } from "@/lib/dict";
import { photoUrl } from "@/lib/supabase/env";
import { firstPhoto, type ItemCardData } from "@/lib/data";

export function ItemCard({ item, t }: { item: ItemCardData; t: Dict }) {
  const photo = firstPhoto(item.photos);
  const icon = item.category?.icon ?? "cam";
  return (
    <Link href={`/barang/${item.id}`} className="group block border border-line rounded-2xl overflow-hidden bg-white transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_30px_-18px_rgba(18,26,51,.45)] active:scale-[.98]">
      <div className="aspect-[4/3] grid place-items-center overflow-hidden" style={{ background: catBg[icon] }}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl(photo)} alt={item.title} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
        ) : (
          <CatIcon name={icon} className="w-[62%] h-[62%]" />
        )}
      </div>
      <div className="p-3">
        <h3 className="font-bold text-[15px] leading-snug line-clamp-2">{item.title}</h3>
        <div className="text-mute text-[13px]">{[item.area, item.city?.name].filter(Boolean).join(", ")}</div>
        <div className="mt-2 font-extrabold whitespace-nowrap">
          {rp(item.price_per_day)} <small className="font-medium text-mute">/ {t.per_day}</small>
        </div>
        <span className="inline-block mt-1.5 text-xs font-bold text-night bg-sky rounded-md px-2 py-0.5 whitespace-nowrap">
          Deposit {rp(item.deposit)}
        </span>
      </div>
    </Link>
  );
}
