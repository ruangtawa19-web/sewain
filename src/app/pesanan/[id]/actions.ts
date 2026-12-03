"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";
import { getOrigin } from "@/lib/origin";
import { paymentsReady, startPayment, syncBookingPayment, tryAutoRefund } from "@/lib/payments";

function back(id: string, e?: string): never {
  redirect(`/pesanan/${id}${e ? `?e=${encodeURIComponent(e)}` : ""}`);
}
const codeOf = (msg?: string) => msg?.match(/[a-z_]+/)?.[0] ?? "generic";

export async function payBooking(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase, user, profile } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const { data: b } = await supabase.from("bookings").select("id, renter_id, status").eq("id", id).maybeSingle();
  if (!b || b.renter_id !== user.id) back(id);
  if (!paymentsReady) back(id, "pay_not_ready");
  let url: string | null = null;
  try {
    url = await startPayment(id, { name: profile?.full_name || user.email || "Penyewa", email: user.email, phone: profile?.phone }, await getOrigin());
  } catch {
    back(id, "pay_failed");
  }
  redirect(url ?? `/pesanan/${id}`);
}

export async function checkPayment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase } = await getSession();
  const { data: b } = await supabase.from("bookings").select("code").eq("id", id).maybeSingle();
  if (b) await syncBookingPayment(b.code);
  revalidatePath(`/pesanan/${id}`);
  back(id);
}

export async function cancelBooking(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const { data, error } = await supabase.rpc("cancel_booking", { p_id: id });
  if (error) back(id, codeOf(error.message));
  await tryAutoRefund((data as { refund_id: string | null } | null)?.refund_id);
  revalidatePath("/pesanan");
  back(id);
}

export async function completeBooking(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const { data, error } = await supabase.rpc("complete_booking", { p_id: id });
  if (error) back(id, codeOf(error.message));
  await tryAutoRefund((data as { refund_id: string | null } | null)?.refund_id);
  revalidatePath("/pesanan");
  back(id);
}
