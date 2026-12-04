"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function toggleItem(formData: FormData) {
  const supabase = await createClient();
  const id = String(formData.get("id"));
  const next = formData.get("next") === "true";
  await supabase.from("items").update({ is_available: next }).eq("id", id);
  revalidatePath("/barang-saya");
}

export async function deleteItem(formData: FormData) {
  const supabase = await createClient();
  const id = String(formData.get("id"));
  const { data: photos } = await supabase.from("item_photos").select("path").eq("item_id", id);
  const { error } = await supabase.from("items").delete().eq("id", id);
  // Barang yang punya riwayat pesanan tidak bisa dihapus: nonaktifkan saja.
  if (error) await supabase.from("items").update({ is_available: false }).eq("id", id);
  if (!error && photos?.length) await supabase.storage.from("item-photos").remove(photos.map((p) => p.path));
  revalidatePath("/barang-saya");
}

export async function setGap(formData: FormData) {
  const supabase = await createClient();
  const h = Number(formData.get("gap_hours"));
  if (!Number.isInteger(h) || h < 0 || h > 72) return;
  await supabase.from("items").update({ gap_hours: h }).eq("id", String(formData.get("id")));
  revalidatePath("/barang-saya");
}
