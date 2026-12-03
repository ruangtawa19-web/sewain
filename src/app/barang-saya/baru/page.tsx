import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { getRefs } from "@/lib/data";
import { SetupNotice } from "@/components/SetupNotice";
import { NewItemForm } from "./NewItemForm";

export default async function NewItemPage() {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { supabase, user, profile } = await getSession();
  if (!user) redirect("/masuk?next=/barang-saya/baru");
  if (profile?.ktp_status !== "approved")
    return (
      <div className="container-x py-10">
        <div className="rounded-2xl bg-peach text-[#7a3305] p-5 flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold">{t.need_ktp}</span>
          <Link href="/akun#ktp" className="btn-blue">{t.go_verify}</Link>
        </div>
      </div>
    );
  const { cities, categories } = await getRefs(supabase);
  return (
    <div className="container-x py-6">
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.new_item_h}</h1>
      <NewItemForm lang={lang} userId={user.id} cities={cities} categories={categories} defaultCity={profile.city_id} />
    </div>
  );
}
