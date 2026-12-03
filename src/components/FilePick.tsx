"use client";
import { useState } from "react";
import { dict, type Lang } from "@/lib/dict";

/** Tombol pilih foto dengan teks sesuai bahasa (bukan teks bawaan browser). */
export function FilePick({
  lang,
  name,
  multiple = false,
  required = false,
  onFiles,
}: {
  lang: Lang;
  name?: string;
  multiple?: boolean;
  required?: boolean;
  onFiles?: (files: File[]) => void;
}) {
  const t = dict[lang];
  const [label, setLabel] = useState<string | null>(null);
  return (
    <label className="flex items-center gap-3 rounded-xl border-[1.5px] border-dashed border-line px-3 py-2.5 cursor-pointer hover:border-brand">
      <input
        type="file"
        name={name}
        accept="image/*"
        multiple={multiple}
        required={required}
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          setLabel(files.length === 0 ? null : files.length === 1 ? files[0].name : t.files_chosen(files.length));
          onFiles?.(files);
          if (onFiles) e.target.value = "";
        }}
      />
      <span className="btn-blue pointer-events-none">{t.choose_file}</span>
      <span className="text-sm text-mute truncate">{label ?? t.no_file}</span>
    </label>
  );
}
