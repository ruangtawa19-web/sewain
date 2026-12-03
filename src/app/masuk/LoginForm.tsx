"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dict, friendlyError, type Lang } from "@/lib/dict";

// Tombol Google baru muncul setelah Google diaktifkan di Supabase
// dan NEXT_PUBLIC_ENABLE_GOOGLE=true diisi di Vercel.
const GOOGLE_ON = process.env.NEXT_PUBLIC_ENABLE_GOOGLE === "true";

export function LoginForm({ lang, next, initialError }: { lang: Lang; next: string; initialError: boolean }) {
  const t = dict[lang];
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(initialError ? { ok: false, text: t.auth_error } : null);

  const callback = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password") ?? "");
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
      });
      setBusy(false);
      setMsg(error ? { ok: false, text: friendlyError(t, error) } : { ok: true, text: t.reset_sent });
      return;
    }
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setMsg({ ok: false, text: friendlyError(t, error) });
        setBusy(false);
        return;
      }
      router.push(next);
      router.refresh();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: callback(), data: { full_name: String(f.get("full_name") || "") } },
      });
      setBusy(false);
      if (error) return setMsg({ ok: false, text: friendlyError(t, error) });
      if (data.session) {
        router.push(next);
        router.refresh();
      } else setMsg({ ok: true, text: t.check_email });
    }
  }

  async function google() {
    setBusy(true);
    const { error } = await createClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback() } });
    if (error) {
      setMsg({ ok: false, text: friendlyError(t, error) });
      setBusy(false);
    }
  }

  return (
    <div className="card w-full max-w-md">
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{mode === "login" ? t.login_h : mode === "signup" ? t.signup_h : t.forgot_h}</h1>
      {mode === "forgot" && <p className="text-mute text-sm -mt-2 mb-4">{t.forgot_p}</p>}
      {GOOGLE_ON && mode !== "forgot" && (<>
      <button type="button" onClick={google} disabled={busy} className="btn-ghost w-full h-12 gap-2">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        {t.google_btn}
      </button>
      <div className="flex items-center gap-3 my-4 text-mute text-xs"><span className="flex-1 h-px bg-line" />{t.or}<span className="flex-1 h-px bg-line" /></div>
      </>)}
      <form onSubmit={onSubmit} className="grid gap-3">
        {mode === "signup" && (
          <label>
            <span className="label">{t.full_name}</span>
            <input name="full_name" required className="input" autoComplete="name" />
          </label>
        )}
        <label>
          <span className="label">{t.email}</span>
          <input name="email" type="email" required className="input" autoComplete="email" />
        </label>
        {mode !== "forgot" && (
        <label>
          <span className="label flex justify-between">
            {t.password}
            {mode === "login" && (
              <button type="button" onClick={() => { setMode("forgot"); setMsg(null); }} className="text-brand font-semibold cursor-pointer">
                {t.forgot}
              </button>
            )}
          </span>
          <input name="password" type="password" required minLength={6} className="input" autoComplete={mode === "login" ? "current-password" : "new-password"} />
        </label>
        )}
        {msg && <p className={`text-sm rounded-lg px-3 py-2 ${msg.ok ? "bg-[#eaf7f0] text-[#0d5c37]" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
        <button disabled={busy} className="btn-orange h-12">{mode === "login" ? t.login_btn : mode === "signup" ? t.signup_btn : t.send_reset}</button>
      </form>
      <button type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMsg(null); }} className="mt-4 text-sm font-semibold text-brand cursor-pointer">
        {mode === "login" ? t.to_signup : mode === "signup" ? t.to_login : t.back_login}
      </button>
    </div>
  );
}
