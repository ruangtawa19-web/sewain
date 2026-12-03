"use client";
import { useTransition } from "react";
import { setLang } from "@/app/actions";
import type { Lang } from "@/lib/dict";

export function LangToggle({ lang }: { lang: Lang }) {
  const [, start] = useTransition();
  const set = (l: Lang) => start(() => setLang(l));
  return (
    <div className="flex rounded-full border-[1.5px] border-line p-[3px] gap-0.5" role="group" aria-label="Language">
      {(["id", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => set(l)}
          aria-pressed={lang === l}
          className={`min-w-11 min-h-11 px-3 rounded-full text-sm font-bold cursor-pointer ${
            lang === l ? "bg-brand text-white" : "text-mute hover:text-brand"
          }`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
