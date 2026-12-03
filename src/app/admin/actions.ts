"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";

export async function reviewKtp(formData: FormData) {
  const { supabase, user, isAdmin } = await getSession();
  if (!user || !isAdmin) return;
  const decision = formData.get("decision") === "approved" ? "approved" : "rejected";
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  if (decision === "rejected" && !note) return; // alasan wajib supaya pengguna tahu apa yang harus diperbaiki
  await supabase
    .from("ktp_verifications")
    .update({ status: decision, admin_note: decision === "rejected" ? note : null, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", String(formData.get("id")));
  revalidatePath("/admin");
}
