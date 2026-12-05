"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function setLang(lang: "id" | "en") {
  const { cookies } = await import("next/headers");
  const l = lang === "en" ? "en" : "id";
  (await cookies()).set("lang", l, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  // Simpan juga di profil, supaya email ikut bahasa ini.
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) await supabase.from("profiles").update({ lang: l }).eq("id", data.claims.sub);
  revalidatePath("/", "layout");
}

export async function dismissKtpBanner() {
  const { cookies } = await import("next/headers");
  (await cookies()).set("ktp_ok_seen", "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
