import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

// Kunci rahasia Supabase (secret / service_role). HANYA dipakai di server,
// misalnya untuk webhook Midtrans. Jangan pernah diberi awalan NEXT_PUBLIC_.
const SECRET_KEY = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export const hasSecretKey = Boolean(SECRET_KEY);

export function createAdminClient() {
  if (!SECRET_KEY || !SUPABASE_URL) throw new Error("SUPABASE_SECRET_KEY belum diisi");
  return createClient(SUPABASE_URL, SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
