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

/** User yang sedang login (atau null) + profilnya + apakah admin. */
export async function getSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null, isAdmin: false };
  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, phone, city_id, ktp_status").eq("id", user.id).maybeSingle(),
    supabase.rpc("is_admin"),
  ]);
  return { supabase, user, profile: profile as Profile | null, isAdmin: Boolean(isAdmin) };
}

export type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  city_id: number | null;
  ktp_status: "none" | "pending" | "approved" | "rejected";
};
