"use server";
import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { getSession } from "@/lib/supabase/server";
import { bookingError } from "@/lib/booking";
import { getOrigin } from "@/lib/origin";
import { SNAP_POPUP, paymentsReady, startPayment } from "@/lib/payments";

export type BookState = { error?: string; pay?: { bookingId: string; token: string; url: string; prod: boolean } };

export async function createBooking(_prev: BookState, formData: FormData): Promise<BookState> {
  const { t } = await getT();
  const itemId = String(formData.get("item_id") ?? "");
  const { supabase, user, profile } = await getSession();
  if (!user) redirect(`/masuk?next=/barang/${itemId}`);

  const days = Number(formData.get("days"));
  const { data, error } = await supabase.rpc("create_booking", {
    p_item: itemId,
    p_start: String(formData.get("start") ?? ""),
    p_days: Number.isFinite(days) ? days : 0,
    p_pickup: String(formData.get("pickup") ?? "10:00"),
  });
  if (error || !data) return { error: bookingError(t, error?.message) };
  const booking = data as { id: string };

  if (!paymentsReady) redirect(`/pesanan/${booking.id}?e=pay_not_ready`);
  let pay: { url: string; token: string; prod: boolean } | null = null;
  try {
    pay = await startPayment(
      booking.id,
      { name: profile?.full_name || user.email || "Penyewa", email: user.email, phone: profile?.phone },
      await getOrigin()
    );
  } catch {
    redirect(`/pesanan/${booking.id}?e=pay_failed`);
  }
  if (pay && SNAP_POPUP) return { pay: { bookingId: booking.id, ...pay } }; // popup di halaman ini
  redirect(pay?.url ?? `/pesanan/${booking.id}`);
}

export async function startChat(formData: FormData) {
  const itemId = String(formData.get("item_id") ?? "");
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/barang/${itemId}`);
  const { data, error } = await supabase.rpc("start_conversation", { p_item: itemId });
  if (error || !data) redirect(`/barang/${itemId}`);
  redirect(`/chat/${data}`);
}
