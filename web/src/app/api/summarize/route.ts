import { NextRequest, NextResponse } from "next/server";
import { summarizePdfWithGemini } from "@/lib/gemini";
import { inspectPdfBytes } from "@/lib/pdf-inspect";
import {
  ALLOWED_MODELS,
  DEFAULT_MODEL,
  STORAGE_BUCKET,
  SummarizeRequestSchema,
} from "@/lib/schemas";
import { getServerSupabase } from "@/lib/supabase";
import { renderMarkdown, verifySummary } from "@/lib/verify";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const parsed = SummarizeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid summarize request.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { storagePath, filename, style, focus, model: requestedModel } = parsed.data;
    if (storagePath.includes("..") || storagePath.startsWith("/")) {
      return NextResponse.json({ error: "Invalid storage path." }, { status: 400 });
    }

    const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;
    const supabase = getServerSupabase();

    // 1. Download the PDF that the browser uploaded directly to Supabase Storage
    // (keeps Vercel request bodies tiny and avoids the 4.5 MB serverless limit).
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(storagePath);

    if (downloadError || !fileBlob) {
      return NextResponse.json(
        { error: downloadError?.message ?? "Could not read uploaded PDF from Supabase Storage." },
        { status: 404 }
      );
    }

    const pdfBytes = new Uint8Array(await fileBlob.arrayBuffer());

    // 2. Validate PDF structure, size, encryption, and page count safely.
    let meta: { totalPages: number; sizeBytes: number };
    try {
      meta = await inspectPdfBytes(pdfBytes);
    } catch (inspectErr) {
      // Remove invalid uploads from storage so failed files don't pile up.
      await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
      return NextResponse.json(
        { error: inspectErr instanceof Error ? inspectErr.message : "Invalid PDF file." },
        { status: 400 }
      );
    }

    // 3. Call the Gemini Interactions API (single-turn, structured JSON output).
    const rawSummary = await summarizePdfWithGemini({
      pdfBytes,
      pdfFilename: filename,
      totalPages: meta.totalPages,
      style,
      focus,
      model,
    });

    // 4. Deterministic non-AI page citation verification guardrail.
    const { summary: verified, warnings } = verifySummary(rawSummary, meta.totalPages);

    const markdownReport = renderMarkdown(verified, {
      pdfFilename: filename,
      totalPages: meta.totalPages,
      style,
      model,
      backend: "gemini",
      mode: "direct",
      warnings,
    });

    // 5. Persist validated summary in Supabase Postgres.
    const { data: inserted, error: insertError } = await supabase
      .from("pdf_summaries")
      .insert({
        pdf_filename: filename,
        pdf_size_bytes: meta.sizeBytes,
        storage_path: storagePath,
        total_pages: meta.totalPages,
        style,
        focus,
        mode: "direct",
        backend: "gemini",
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

    if (insertError) {
      return NextResponse.json(
        { error: `Failed to save summary to Supabase: ${insertError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ item: inserted }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected summarization error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

