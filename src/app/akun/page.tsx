import Link from "next/link";
import { signOut } from "@/app/actions";
import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { getRefs } from "@/lib/data";
import { SetupNotice } from "@/components/SetupNotice";
import { KtpForm } from "./KtpForm";
import { updateProfile } from "./actions";

export default async function AccountPage({ searchParams }: PageProps<"/akun">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { supabase, user, profile, isAdmin } = await getSession();
  if (!user) redirect("/masuk?next=/akun");
  const sp = await searchParams;
  const status = profile?.ktp_status ?? "none";
  const [{ cities }, { data: lastKtp }] = await Promise.all([
    getRefs(supabase),
    supabase
      .from("ktp_verifications")
      .select("status, admin_note, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const badge: Record<string, string> = {
    none: "bg-soft text-mute",
    pending: "bg-peach text-[#7a3305]",
    approved: "bg-[#eaf7f0] text-[#0d5c37]",
    rejected: "bg-red-50 text-red-700",
  };
  const label: Record<string, string> = { none: t.ktp_none, pending: t.ktp_pending, approved: t.ktp_approved, rejected: t.ktp_rejected };

  return (
    <div className="container-x py-6 grid md:grid-cols-2 gap-5 items-start">
      {/* Menu cepat khusus HP (di desktop ada di menu avatar kanan atas) */}
      <nav className="md:hidden card p-2 grid stagger">
        {[
          { href: "/barang-saya", label: t.nav_myitems, show: true },
          { href: "/pesanan", label: t.nav_bookings, show: true },
          { href: "/chat", label: t.nav_chat, show: true },
          { href: "/admin", label: t.nav_admin, show: isAdmin },
        ]
          .filter((l) => l.show)
          .map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center justify-between rounded-xl px-3 py-3 font-semibold active:bg-soft">
              {l.label} <span className="text-mute">›</span>
            </Link>
          ))}
        <form action={signOut}>
          <button className="w-full text-left rounded-xl px-3 py-3 font-semibold text-red-700 active:bg-soft cursor-pointer">{t.nav_logout}</button>
        </form>
      </nav>
      <section className="card">
        <h1 className="text-2xl font-extrabold tracking-tight mb-1">{t.account_h}</h1>
        <p className="text-mute text-sm mb-4">{user.email}</p>
        <form action={updateProfile} className="grid gap-3">
          <label>
            <span className="label">{t.full_name}</span>
            <input name="full_name" defaultValue={profile?.full_name ?? ""} className="input" />
          </label>
          <label>
            <span className="label">{t.phone}</span>
            <input name="phone" type="tel" defaultValue={profile?.phone ?? ""} placeholder="08xxxxxxxxxx" className="input" />
          </label>
          <label>
            <span className="label">{t.city}</span>
            <select name="city_id" defaultValue={profile?.city_id ?? ""} className="input">
              <option value="">—</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          {sp.saved && <p className="text-sm text-ok">{t.saved}</p>}
          {typeof sp.err === "string" && <p className="text-sm text-red-700">{sp.err}</p>}
          <button className="btn-blue h-11">{t.save}</button>
        </form>
      </section>

      <section className="card" id="ktp">
        <h2 className="text-xl font-extrabold tracking-tight mb-2">{t.ktp_h}</h2>
        <p className="text-sm">
          {t.ktp_status}: <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${badge[status]}`}>{label[status]}{status === "pending" ? (lang === "en" ? " · max 1×24h" : " · maks. 1×24 jam") : ""}</span>
        </p>
        <p className="text-mute text-sm mt-2">{t.ktp_why}</p>
        {status === "rejected" && lastKtp?.admin_note && (
          <p className="text-sm mt-2 bg-red-50 text-red-700 rounded-lg px-3 py-2">{t.ktp_note}: {lastKtp.admin_note}</p>
        )}
        {status === "pending" && (
          <div className="text-sm mt-3 rounded-lg bg-peach text-[#7a3305] px-3 py-2">
            <b className="block">{t.ktp_sent}</b>
            {t.ktp_pending_note}
          </div>
        )}
        {(status === "none" || status === "rejected") && (
          <KtpForm lang={lang} userId={user.id} defaultName={profile?.full_name ?? ""} resend={status === "rejected"} />
        )}
      </section>
    </div>
  );
}
