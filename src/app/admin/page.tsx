import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import Link from "next/link";
import { reviewKtp } from "./actions";
import { Finance } from "./Finance";

type Row = {
  id: string;
  user_id: string;
  name_on_ktp: string;
  ktp_path: string;
  selfie_path: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
};

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { supabase, user, isAdmin } = await getSession();
  if (!user) redirect("/masuk?next=/admin");
  if (!isAdmin) return <p className="container-x py-10 text-mute">{t.not_admin}</p>;
  const tab = (await searchParams).tab === "keuangan" ? "keuangan" : "ktp";
  const tabCls = (on: boolean) => `rounded-xl px-4 py-2 text-sm font-bold ${on ? "bg-brand text-white" : "bg-soft text-mute"}`;
  const tabs = (
    <div className="flex gap-2 mb-5">
      <Link href="/admin" className={tabCls(tab === "ktp")}>{t.admin_tab_ktp}</Link>
      <Link href="/admin?tab=keuangan" className={tabCls(tab === "keuangan")}>{t.admin_tab_fin}</Link>
    </div>
  );
  if (tab === "keuangan")
    return (
      <div className="container-x py-6">
        {tabs}
        <Finance supabase={supabase} t={t} lang={lang} />
      </div>
    );

  const [{ data: pending }, { data: done }] = await Promise.all([
    supabase.from("ktp_verifications").select("*").eq("status", "pending").order("created_at").limit(50),
    supabase.from("ktp_verifications").select("*").neq("status", "pending").order("reviewed_at", { ascending: false }).limit(20),
  ]);
  const rows = (pending ?? []) as Row[];
  const ids = [...new Set([...rows, ...((done ?? []) as Row[])].map((r) => r.user_id))];
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, full_name, phone").in("id", ids)
    : { data: [] };
  const who = new Map((profiles ?? []).map((p) => [p.id, p]));

  // Link sementara (5 menit) ke foto KTP di bucket privat.
  const paths = rows.flatMap((r) => [r.ktp_path, r.selfie_path].filter(Boolean) as string[]);
  const { data: signed } = paths.length ? await supabase.storage.from("ktp").createSignedUrls(paths, 300) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const fmt = (d: string) => new Date(d).toLocaleString(lang === "en" ? "en-GB" : "id-ID", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="container-x py-6">
      {tabs}
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.admin_h}</h1>
      <h2 className="font-bold text-lg mb-3">{t.admin_pending} ({rows.length})</h2>
      {rows.length === 0 && <p className="text-mute mb-6">{t.admin_empty}</p>}
      <div className="grid gap-4 mb-8">
        {rows.map((r) => (
          <div key={r.id} className="card grid md:grid-cols-[1fr_1fr] gap-4">
            <div className="grid grid-cols-2 gap-2">
              {[r.ktp_path, r.selfie_path].map((p) =>
                p && url.get(p) ? (
                  <a key={p} href={url.get(p)!} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url.get(p)!} alt="KTP" className="rounded-xl w-full aspect-[4/3] object-cover bg-soft" />
                  </a>
                ) : null
              )}
            </div>
            <div>
              <p className="font-bold">{r.name_on_ktp}</p>
              <p className="text-sm text-mute">
                {t.full_name}: {who.get(r.user_id)?.full_name || "—"} · {t.phone}: {who.get(r.user_id)?.phone || "—"}
              </p>
              <p className="text-xs text-mute mb-3">{t.submitted}: {fmt(r.created_at)}</p>
              <div className="grid gap-2">
                <form action={reviewKtp}>
                  <input type="hidden" name="id" value={r.id} />
                  <button name="decision" value="approved" className="btn-blue w-full h-11">✓ {t.approve}</button>
                </form>
                <details className="rounded-xl border border-line p-2">
                  <summary className="cursor-pointer text-sm font-bold text-red-700 px-1 py-1">✕ {t.reject}</summary>
                  <form action={reviewKtp} className="grid gap-2 mt-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="rejected" />
                    <input name="note" required minLength={5} placeholder={t.reject_reason_req} className="input" />
                    <button className="btn-ghost text-red-700">{t.reject_confirm}</button>
                  </form>
                </details>
              </div>
            </div>
          </div>
        ))}
      </div>

      <h2 className="font-bold text-lg mb-3">{t.admin_done}</h2>
      <ul className="grid gap-2 text-sm">
        {((done ?? []) as Row[]).map((r) => (
          <li key={r.id} className="card p-3 flex flex-wrap justify-between gap-2">
            <span>
              <b>{r.name_on_ktp}</b> <span className="text-mute">({who.get(r.user_id)?.full_name || "—"})</span>
              {r.admin_note && <span className="text-mute"> · {r.admin_note}</span>}
            </span>
            <span className={r.status === "approved" ? "text-ok font-bold" : "text-red-700 font-bold"}>
              {r.status === "approved" ? t.ktp_approved : t.ktp_rejected}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
