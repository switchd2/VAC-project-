import { NextRequest, NextResponse } from "next/server";
import { ImportSummaryRequestSchema } from "@/lib/schemas";
import { getServerSupabase } from "@/lib/supabase";
import { renderMarkdown, verifySummary } from "@/lib/verify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const supabase = getServerSupabase();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status")?.trim();
    const style = searchParams.get("style")?.trim();
    const queryText = searchParams.get("q")?.trim();

    let dbQuery = supabase
      .from("pdf_summaries")
      .select(
        "id, pdf_filename, pdf_size_bytes, storage_path, total_pages, style, focus, mode, backend, model, status, confidence, title, tldr, summary_json, warnings, markdown_report, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (status && ["OK", "PARTIAL", "INSUFFICIENT_EVIDENCE"].includes(status)) {
      dbQuery = dbQuery.eq("status", status);
    }
    if (style && ["brief", "detailed", "bullets"].includes(style)) {
      dbQuery = dbQuery.eq("style", style);
    }
    if (queryText) {
      const escaped = queryText.replace(/[%_,]/g, " ").trim();
      if (escaped) {
        dbQuery = dbQuery.or(
          `title.ilike.%${escaped}%,pdf_filename.ilike.%${escaped}%,tldr.ilike.%${escaped}%`
        );
      }
    }

    const { data, error } = await dbQuery;
    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ items: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load summaries." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = ImportSummaryRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid summary JSON format.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { filename, totalPages, style, focus, model, summary } = parsed.data;
    const { summary: verified, warnings } = verifySummary(summary, totalPages, [
      "Imported from local DigestPDF CLI JSON report.",
    ]);
    const markdownReport = renderMarkdown(verified, {
      pdfFilename: filename,
      totalPages,
      style,
      model,
      backend: "cli-import",
      mode: "json",
      warnings,
    });

    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from("pdf_summaries")
      .insert({
        pdf_filename: filename,
        pdf_size_bytes: 0,
        storage_path: null,
        total_pages: totalPages,
        style,
        focus,
        mode: "json",
        backend: "cli-import",
        model,
        status: verified.status,
        confidence: verified.confidence,
        title: verified.title,
        tldr: verified.tldr,
        summary_json: verified,
        warnings,
        markdown_report: markdownReport,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ item: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import summary." },
      { status: 500 }
    );
  }
}

