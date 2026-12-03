"use client";
import { useState } from "react";
import { CatIcon, catBg } from "./CatIcon";

export function Gallery({ urls, icon, alt }: { urls: string[]; icon: string; alt: string }) {
  const [i, setI] = useState(0);
  if (!urls.length)
    return (
      <div className="rounded-2xl aspect-[4/3] grid place-items-center" style={{ background: catBg[icon] }}>
        <CatIcon name={icon} className="w-3/5" />
      </div>
    );
  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={urls[i]} alt={alt} className="rounded-2xl aspect-[4/3] w-full object-cover bg-sky" />
      {urls.length > 1 && (
        <div className="flex gap-2 mt-2.5">
          {urls.map((u, k) => (
            <button key={u} type="button" onClick={() => setI(k)} className={`flex-1 max-w-24 aspect-[4/3] rounded-[10px] overflow-hidden border-2 cursor-pointer ${k === i ? "border-brand" : "border-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
