import Link from "next/link";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { ResetForm } from "./ResetForm";

// Dibuka dari link "reset kata sandi" di email. Link itu sudah membuat sesi login sementara.
export default async function ResetPasswordPage() {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { user } = await getSession();
  return (
    <div className="container-x py-10 grid place-items-center">
      <div className="card w-full max-w-md">
        <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.reset_h}</h1>
        {user ? (
          <ResetForm lang={lang} />
        ) : (
          <>
            <p className="text-mute text-sm mb-4">{t.reset_expired}</p>
            <Link href="/masuk" className="btn-blue">{t.back_login}</Link>
          </>
        )}
      </div>
    </div>
  );
}
