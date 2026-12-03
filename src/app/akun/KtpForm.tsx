"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image";
import { dict, friendlyError, type Lang } from "@/lib/dict";
import { FilePick } from "@/components/FilePick";

export function KtpForm({ lang, userId, defaultName, resend }: { lang: Lang; userId: string; defaultName: string; resend: boolean }) {
  const t = dict[lang];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ktp = f.get("ktp") as File;
    const selfie = f.get("selfie") as File;
    if (!ktp || !ktp.size) return;
    setBusy(true);
    setErr(null);
    const supabase = createClient();
    const upload = async (file: File, kind: string) => {
      const path = `${userId}/${kind}-${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from("ktp").upload(path, await shrinkImage(file), { contentType: "image/jpeg" });
      if (error) throw error;
      return path;
    };
    try {
      const [ktp_path, selfie_path] = await Promise.all([
        upload(ktp, "ktp"),
        selfie && selfie.size ? upload(selfie, "selfie") : Promise.resolve(null),
      ]);
      const { error } = await supabase.from("ktp_verifications").insert({
        user_id: userId,
        name_on_ktp: String(f.get("name_on_ktp")).trim(),
        ktp_path,
        selfie_path,
      });
      if (error) throw error;
      router.refresh();
    } catch (e) {
      setErr(friendlyError(t, e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 mt-4">
      <label>
        <span className="label">{t.ktp_name}</span>
        <input name="name_on_ktp" required defaultValue={defaultName} className="input" />
      </label>
      <label>
        <span className="label">{t.ktp_photo}</span>
        <FilePick lang={lang} name="ktp" required />
      </label>
      <label>
        <span className="label">{t.ktp_selfie}</span>
        <FilePick lang={lang} name="selfie" />
      </label>
      {err && <p className="text-sm bg-red-50 text-red-700 rounded-lg px-3 py-2">{err}</p>}
      <button disabled={busy} className="btn-orange h-12">{busy ? t.uploading : resend ? t.ktp_resend : t.ktp_send}</button>
    </form>
  );
}
