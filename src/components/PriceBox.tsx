"use client";
import { useState } from "react";
import { dict, rp, type Lang } from "@/lib/dict";

export function PriceBox({ lang, price, deposit, available }: { lang: Lang; price: number; deposit: number; available: boolean }) {
  const t = dict[lang];
  const [n, setN] = useState(3);
  const gross = price * n;
  const stepBtn = "w-9 h-9 rounded-[10px] border-[1.5px] border-line bg-white font-bold text-lg text-brand hover:border-brand cursor-pointer";
  return (
    <aside className="border border-line rounded-[18px] p-[18px] shadow-[0_14px_30px_-20px_rgba(18,26,51,.4)] md:sticky md:top-3">
      <div className="grid grid-cols-2 gap-2.5 mb-3.5">
        <div className="rounded-xl px-3 py-2.5 bg-sky text-night">
          <small className="block text-xs font-bold">{t.price_day}</small>
          <strong className="text-xl whitespace-nowrap tracking-tight">{rp(price)}</strong>
          <em className="not-italic text-xs block">{t.you_pay}</em>
        </div>
        <div className="rounded-xl px-3 py-2.5 bg-peach text-[#7a3305]">
          <small className="block text-xs font-bold">Deposit</small>
          <strong className="text-xl whitespace-nowrap tracking-tight">{rp(deposit)}</strong>
          <em className="not-italic text-xs block">{t.deposit_refund}</em>
        </div>
      </div>
      <div className="flex items-center justify-between mb-3 font-semibold text-sm">
        <span>{t.days}</span>
        <div className="flex items-center gap-2.5">
          <button type="button" className={stepBtn} aria-label="-" onClick={() => setN((v) => Math.max(1, v - 1))}>−</button>
          <output className="min-w-[2ch] text-center font-extrabold">{n}</output>
          <button type="button" className={stepBtn} aria-label="+" onClick={() => setN((v) => Math.min(30, v + 1))}>+</button>
        </div>
      </div>
      <table className="w-full text-sm mb-3 border-collapse">
        <tbody className="[&_td]:py-[7px] [&_td]:border-b [&_td]:border-dashed [&_td]:border-line [&_td:last-child]:text-right [&_td:last-child]:font-semibold [&_td:last-child]:tabular-nums [&_td:last-child]:whitespace-nowrap">
          <tr><td>{rp(price)} × {n} {t.per_day}</td><td>{rp(gross)}</td></tr>
          <tr><td>{t.fee_renter}</td><td className="text-ok">Rp 0</td></tr>
          <tr><td>{t.dep_row}</td><td>{rp(deposit)}</td></tr>
          <tr className="[&_td]:border-b-0 [&_td]:border-t-2 [&_td]:border-t-ink [&_td]:border-solid [&_td]:font-extrabold [&_td]:text-base [&_td]:pt-2.5">
            <td>{t.total_today}</td><td>{rp(gross + deposit)}</td>
          </tr>
        </tbody>
      </table>
      <div className="bg-[#eaf7f0] text-[#0d5c37] rounded-[10px] px-3 py-2.5 text-[13px] mb-3">{t.back_note(rp(deposit), rp(gross))}</div>
      <button disabled className="btn-orange w-full h-12 text-[15px]">{available ? t.book_soon : t.unavailable}</button>
      <p className="text-[12.5px] text-mute mt-2.5 text-center">{t.book_fine}</p>
    </aside>
  );
}
