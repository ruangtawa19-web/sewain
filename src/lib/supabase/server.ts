import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Dipanggil dari Server Component: aman diabaikan, proxy yang memperbarui sesi.
        }
      },
    },
  });
}

/**
 * User yang sedang login (atau null) + profilnya + apakah admin.
 * Dibungkus cache(): Header, banner, dan halaman memakai hasil yang sama dalam satu
 * request, jadi Supabase cukup ditanya sekali (sebelumnya 3x per pindah halaman).
 * getClaims() memeriksa login secara lokal (tanpa bolak-balik ke server Auth).
 */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, user: null, profile: null, isAdmin: false };
  const user = { id: claims.sub, email: (claims.email as string | undefined) ?? null };
  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, phone, city_id, ktp_status").eq("id", user.id).maybeSingle(),
    supabase.rpc("is_admin"),
  ]);
  return { supabase, user, profile: profile as Profile | null, isAdmin: Boolean(isAdmin) };
});

export type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  city_id: number | null;
  ktp_status: "none" | "pending" | "approved" | "rejected";
};
