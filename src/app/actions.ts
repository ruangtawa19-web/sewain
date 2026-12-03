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
  (await cookies()).set("lang", lang === "en" ? "en" : "id", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function dismissKtpBanner() {
  const { cookies } = await import("next/headers");
  (await cookies()).set("ktp_ok_seen", "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
