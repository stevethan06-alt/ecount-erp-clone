import { createClient } from "@supabase/supabase-js";

/**
 * CHỈ DÙNG TRÊN SERVER (API Route / Server Action).
 * Không bao giờ import file này vào Client Component!
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Thiếu SUPABASE_SERVICE_ROLE_KEY trong .env.local. Vui lòng lấy secret/service_role key tại Supabase Dashboard → Project Settings → API Keys."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
