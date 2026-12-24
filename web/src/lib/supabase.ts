import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function readPublicEnv(): { url: string; publishableKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ??
    "";
  return { url, publishableKey };
}

export function isSupabasePublicConfigured(): boolean {
  const { url, publishableKey } = readPublicEnv();
  return Boolean(url && publishableKey);
}

let cachedBrowserClient: SupabaseClient | null = null;

/**
 * Browser-safe Supabase client using only the publishable key (enforced by RLS).
 */
export function getBrowserSupabase(): SupabaseClient {
  if (cachedBrowserClient) return cachedBrowserClient;
  const { url, publishableKey } = readPublicEnv();
  if (!url || !publishableKey) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }
  cachedBrowserClient = createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return cachedBrowserClient;
}

/**
 * Server-side Supabase client. Uses SUPABASE_SECRET_KEY if configured,
 * otherwise falls back to the publishable key with RLS policies.
 */
export function getServerSupabase(): SupabaseClient {
  const { url, publishableKey } = readPublicEnv();
  const serverKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    publishableKey;

  if (!url || !serverKey) {
    throw new Error(
      "Supabase environment variables are missing. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }

  return createClient(url, serverKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

