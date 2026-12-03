import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: PageProps<"/masuk">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const sp = await searchParams;
  const raw = typeof sp.next === "string" ? sp.next : "/akun";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/akun";
  const { user } = await getSession();
  if (user) redirect(next);
  return (
    <div className="container-x py-10 grid place-items-center">
      <LoginForm lang={lang} next={next} initialError={sp.error === "1"} />
    </div>
  );
}
