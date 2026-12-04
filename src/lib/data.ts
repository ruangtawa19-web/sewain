import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, City } from "./dict";

// Kota & kategori hampir tidak pernah berubah: simpan di memori server 10 menit
// supaya tidak perlu bertanya ke database di setiap halaman.
let refsCache: { at: number; value: { cities: City[]; categories: Category[] } } | null = null;

export async function getRefs(supabase: SupabaseClient) {
  if (refsCache && Date.now() - refsCache.at < 10 * 60 * 1000) return refsCache.value;
  const [{ data: cities }, { data: categories }] = await Promise.all([
    supabase.from("cities").select("id, slug, name").order("id"),
    supabase.from("categories").select("id, slug, name_id, name_en, icon").order("id"),
  ]);
  const value = { cities: (cities ?? []) as City[], categories: (categories ?? []) as Category[] };
  if (value.cities.length && value.categories.length) refsCache = { at: Date.now(), value };
  return value;
}

export const ITEM_CARD_SELECT =
  "id, title, area, price_per_day, deposit, is_available, city:cities(name, slug), category:categories(icon), photos:item_photos(path, position)";

export type ItemCardData = {
  id: string;
  title: string;
  area: string;
  price_per_day: number;
  deposit: number;
  is_available: boolean;
  city: { name: string; slug: string } | null;
  category: { icon: string } | null;
  photos: { path: string; position: number }[];
};

export const firstPhoto = (photos: { path: string; position: number }[] | null | undefined) =>
  photos && photos.length ? [...photos].sort((a, b) => a.position - b.position)[0].path : null;
