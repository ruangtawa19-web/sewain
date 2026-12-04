"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";
import { tryAutoRefund } from "@/lib/payments";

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

export async function markRefundDone(formData: FormData) {
  const { supabase, isAdmin } = await getSession();
  if (!isAdmin) return;
  await supabase.rpc("admin_refund_done", { p_id: String(formData.get("id")), p_note: String(formData.get("note") ?? "").slice(0, 200) });
  revalidatePath("/admin");
}

export async function markPayoutPaid(formData: FormData) {
  const { supabase, isAdmin } = await getSession();
  if (!isAdmin) return;
  await supabase.rpc("admin_payout_paid", { p_id: String(formData.get("id")), p_note: String(formData.get("note") ?? "").slice(0, 200) });
  revalidatePath("/admin");
}

export async function adminFinishBooking(formData: FormData) {
  const { supabase, isAdmin } = await getSession();
  if (!isAdmin) return;
  const { data } = await supabase.rpc("complete_booking", { p_id: String(formData.get("id")) });
  await tryAutoRefund((data as { refund_id: string | null } | null)?.refund_id);
  revalidatePath("/admin");
}

export async function resolveLateFee(formData: FormData) {
  const { supabase, isAdmin } = await getSession();
  if (!isAdmin) return;
  const raw = String(formData.get("return_at") ?? "").trim(); // "YYYY-MM-DDTHH:mm" dalam WIB
  const ret = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? new Date(`${raw}:00+07:00`).toISOString() : null;
  const { data } = await supabase.rpc("admin_resolve_late_fee", { p_id: String(formData.get("id")), p_return: ret });
  await tryAutoRefund(data as string | null);
  revalidatePath("/admin");
}

export async function markDebtPaid(formData: FormData) {
  const { supabase, isAdmin } = await getSession();
  if (!isAdmin) return;
  await supabase.rpc("admin_debt_paid", { p_id: String(formData.get("id")) });
  revalidatePath("/admin");
}
