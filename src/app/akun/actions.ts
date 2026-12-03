"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/masuk?next=/akun");
  const cityId = Number(formData.get("city_id")) || null;
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: String(formData.get("full_name") ?? "").trim().slice(0, 100),
      phone: String(formData.get("phone") ?? "").trim().slice(0, 20) || null,
      city_id: cityId,
    })
    .eq("id", user.id);
  if (error) redirect(`/akun?err=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect("/akun?saved=1");
}
