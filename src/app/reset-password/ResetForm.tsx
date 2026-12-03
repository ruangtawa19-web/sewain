"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dict, friendlyError, type Lang } from "@/lib/dict";

export function ResetForm({ lang }: { lang: Lang }) {
  const t = dict[lang];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const password = String(new FormData(e.currentTarget).get("password"));
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setErr(friendlyError(t, error));
      setBusy(false);
      return;
    }
    router.push("/akun");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <label>
        <span className="label">{t.new_password}</span>
        <input name="password" type="password" required minLength={6} autoComplete="new-password" className="input" />
      </label>
      {err && <p className="text-sm bg-red-50 text-red-700 rounded-lg px-3 py-2">{err}</p>}
      <button disabled={busy} className="btn-orange h-12">{t.reset_btn}</button>
    </form>
  );
}
