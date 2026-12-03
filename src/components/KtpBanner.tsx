import Link from "next/link";
import { cookies } from "next/headers";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { dismissKtpBanner } from "@/app/actions";

// Pemberitahuan di bagian atas website saat KTP disetujui atau ditolak.
export async function KtpBanner() {
  if (!isConfigured) return null;
  const { t } = await getT();
  const { supabase, user, profile } = await getSession();
  if (!user || !profile) return null;
  const status = profile.ktp_status;

  if (status === "approved") {
    if ((await cookies()).get("ktp_ok_seen")?.value === "1") return null;
    return (
      <div className="bg-[#eaf7f0] text-[#0d5c37]">
        <div className="container-x py-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
          <span className="flex-1">✓ {t.ktp_banner_ok}</span>
          <Link href="/barang-saya/baru" className="btn-blue">{t.new_item}</Link>
          <form action={dismissKtpBanner}>
            <button className="btn-ghost bg-white">{t.dismiss}</button>
          </form>
        </div>
      </div>
    );
  }

  if (status === "rejected") {
    const { data: last } = await supabase
      .from("ktp_verifications")
      .select("admin_note")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (
      <div className="bg-red-50 text-red-800">
        <div className="container-x py-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="flex-1">
            <b>{t.ktp_banner_rej}</b>
            {last?.admin_note ? ` ${t.reason}: ${last.admin_note}` : ""}
          </span>
          <Link href="/akun#ktp" className="btn-orange">{t.ktp_fix}</Link>
        </div>
      </div>
    );
  }
  return null;
}
