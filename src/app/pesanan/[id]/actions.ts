"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { notify } from "@/lib/email";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";
import { getOrigin } from "@/lib/origin";
import { SNAP_POPUP, paymentsReady, startPayment, syncBookingPayment, tryAutoRefund } from "@/lib/payments";

function back(id: string, e?: string): never {
  redirect(`/pesanan/${id}${e ? `?e=${encodeURIComponent(e)}` : ""}`);
}
const codeOf = (msg?: string) => msg?.match(/[a-z_]+/)?.[0] ?? "generic";

export type PayState = { error?: string; pay?: { token: string; url: string; prod: boolean } };

export async function payBooking(_prev: PayState, formData: FormData): Promise<PayState> {
  const id = String(formData.get("id") ?? "");
  const { supabase, user, profile } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const { data: b } = await supabase.from("bookings").select("id, renter_id, status").eq("id", id).maybeSingle();
  if (!b || b.renter_id !== user.id) back(id);
  if (!paymentsReady) back(id, "pay_not_ready");
  let pay: { url: string; token: string; prod: boolean } | null = null;
  try {
    pay = await startPayment(id, { name: profile?.full_name || user.email || "Penyewa", email: user.email, phone: profile?.phone }, await getOrigin());
  } catch {
    back(id, "pay_failed");
  }
  if (!pay) back(id);
  if (SNAP_POPUP) return { pay };
  redirect(pay.url);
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

export async function markReturned(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const { error } = await supabase.rpc("mark_returned", { p_id: id });
  if (error) back(id, codeOf(error.message));
  after(() => notify("returned", id));
  revalidatePath("/pesanan");
  back(id);
}

export async function reportProblem(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/pesanan/${id}`);
  const note = String(formData.get("note") ?? "").slice(0, 500);
  const { error } = await supabase.rpc("report_problem", { p_id: id, p_note: note });
  if (error) back(id, codeOf(error.message));
  after(() => notify("problem", id));
  revalidatePath("/pesanan");
  back(id);
}
