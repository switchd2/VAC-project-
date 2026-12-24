import { NextRequest, NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/schemas";
import { getServerSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: "Invalid summary ID." }, { status: 400 });
    }

    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from("pdf_summaries")
      .select("*")
      .eq("id", id)
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Summary not found." },
        { status: 404 }
      );
    }

    let signedPdfUrl: string | null = null;
    if (data.storage_path) {
      const { data: signedData } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(data.storage_path, 3600);
      signedPdfUrl = signedData?.signedUrl ?? null;
    }

    return NextResponse.json({
      item: {
        ...data,
        signed_pdf_url: signedPdfUrl,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch summary." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: "Invalid summary ID." }, { status: 400 });
    }

    const supabase = getServerSupabase();
    const { data: existing } = await supabase
      .from("pdf_summaries")
      .select("storage_path")
      .eq("id", id)
      .maybeSingle();

    const { error: deleteError } = await supabase
      .from("pdf_summaries")
      .delete()
      .eq("id", id);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    if (existing?.storage_path) {
      await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([existing.storage_path]);
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete summary." },
      { status: 500 }
    );
  }
}

