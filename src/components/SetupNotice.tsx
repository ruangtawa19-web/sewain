import type { Dict } from "@/lib/dict";

export function SetupNotice({ t }: { t: Dict }) {
  return (
    <div className="m-5 rounded-2xl bg-peach text-[#7a3305] p-5">
      <h2 className="font-extrabold text-lg mb-1">{t.setup_h}</h2>
      <p className="text-sm">{t.setup_p}</p>
    </div>
  );
}
