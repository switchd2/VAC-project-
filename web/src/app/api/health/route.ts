import { NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { STORAGE_BUCKET } from "@/lib/schemas";
import { getServerSupabase, isSupabasePublicConfigured } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabaseConfigured = isSupabasePublicConfigured();
  const geminiConfigured = isGeminiConfigured();

  let dbReady = false;
  let storageReady = false;
  let message: string | null = null;

  if (supabaseConfigured) {
    try {
      const supabase = getServerSupabase();
      const { error: dbError } = await supabase
        .from("pdf_summaries")
        .select("id", { head: true, count: "exact" })
        .limit(1);

      if (dbError) {
        message =
          dbError.code === "42P01" || dbError.message.includes("pdf_summaries")
            ? "Database table `pdf_summaries` not found yet. Run the SQL migration in supabase/migrations/."
            : dbError.message;
      } else {
        dbReady = true;
      }

      const { error: storageError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .list("", { limit: 1 });

      if (!storageError) {
        storageReady = true;
      } else if (!message) {
        message = `Storage bucket \`${STORAGE_BUCKET}\` is not ready yet. Run the SQL migration to create it.`;
      }
    } catch (err) {
      message = err instanceof Error ? err.message : "Failed to reach Supabase.";
    }
  } else {
    message =
      "Supabase environment variables are missing. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.";
  }

  return NextResponse.json({
    ok: supabaseConfigured && dbReady && storageReady,
    supabaseConfigured,
    dbReady,
    storageReady,
    geminiConfigured,
    storageBucket: STORAGE_BUCKET,
    message,
  });
}

