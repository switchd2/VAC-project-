import { z } from "zod";

export const DEFAULT_MODEL = "gemini-helium";
export const FAST_MODEL = "gemini-3.5-flash-lite";

export const MODEL_OPTIONS = [
  {
    id: DEFAULT_MODEL,
    label: "Gemini Helium",
    description: "Default balanced model for grounded PDF summaries",
  },
  {
    id: FAST_MODEL,
    label: "Gemini 3.5 Flash-Lite",
    description: "Fast, lightweight model for quick briefs & high volume",
  },
] as const;

export const ALLOWED_MODELS: ReadonlySet<string> = new Set(
  MODEL_OPTIONS.map((m) => m.id)
);

export const STYLE_OPTIONS = [
  { id: "brief", label: "Brief", hint: "2–3 sentence TL;DR, up to 5 takeaways" },
  { id: "detailed", label: "Detailed", hint: "Section-by-section, 8–12 takeaways" },
  { id: "bullets", label: "Bullets", hint: "Crisp single-sentence revision notes" },
] as const;

export type SummaryStyle = (typeof STYLE_OPTIONS)[number]["id"];

export const MAX_PDF_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB cap matching Python MVP
export const INLINE_BASE64_LIMIT_BYTES = 15 * 1024 * 1024; // Files API above 15 MB
export const MAX_PDF_PAGES = 1000;
export const STORAGE_BUCKET = "digestpdf-files";

export const PageCitationSchema = z.object({
  page: z.number().int().describe("1-based page number from the PDF."),
  quote: z
    .string()
    .describe("Short verbatim phrase (<= 25 words) supporting the point."),
});

export const KeyTakeawaySchema = z.object({
  topic: z.string().describe("Short section or theme heading."),
  point: z.string().describe("Clear, concise takeaway grounded in the PDF."),
  pages: z
    .array(z.number().int())
    .describe("1-based page numbers supporting this takeaway."),
});

export const PdfSummarySchema = z.object({
  status: z
    .enum(["OK", "PARTIAL", "INSUFFICIENT_EVIDENCE"])
    .describe(
      "Use INSUFFICIENT_EVIDENCE if content is empty, unreadable, or lacks grounding."
    ),
  confidence: z
    .enum(["low", "medium", "high"])
    .describe("Confidence based purely on cited PDF content."),
  title: z
    .string()
    .describe("Document title inferred from the PDF (or filename if absent)."),
  tldr: z.string().describe("2-4 sentence executive summary."),
  key_takeaways: z
    .array(KeyTakeawaySchema)
    .describe("Main ideas ordered logically."),
  key_terms: z
    .array(z.string())
    .describe("Important concepts, acronyms, or definitions."),
  action_items: z
    .array(z.string())
    .describe("Next steps, deadlines, or tasks if present; else empty list."),
  focus_answer: z
    .string()
    .default("")
    .describe(
      "Direct grounded answer to the focus question; empty string if no focus was asked."
    ),
  citations: z
    .array(PageCitationSchema)
    .describe("Verbatim page citations backing the summary."),
  limitations: z
    .array(z.string())
    .describe("Unreadable pages, missing sections, or caveats."),
});

export type PageCitation = z.infer<typeof PageCitationSchema>;
export type KeyTakeaway = z.infer<typeof KeyTakeawaySchema>;
export type PdfSummary = z.infer<typeof PdfSummarySchema>;
export type SummaryStatus = PdfSummary["status"];
export type SummaryConfidence = PdfSummary["confidence"];

export interface SummaryRecord {
  id: string;
  pdf_filename: string;
  pdf_size_bytes: number;
  storage_path: string | null;
  total_pages: number;
  style: SummaryStyle;
  focus: string;
  mode: string;
  backend: string;
  model: string;
  status: SummaryStatus;
  confidence: SummaryConfidence;
  title: string;
  tldr: string;
  summary_json: PdfSummary;
  warnings: string[];
  markdown_report: string;
  created_at: string;
  signed_pdf_url?: string | null;
}

export const SummarizeRequestSchema = z.object({
  storagePath: z.string().min(1).max(512),
  filename: z.string().min(1).max(255),
  sizeBytes: z.number().int().positive().max(MAX_PDF_SIZE_BYTES),
  style: z.enum(["brief", "detailed", "bullets"]).default("brief"),
  focus: z.string().max(1000).optional().default(""),
  model: z.string().optional().default(DEFAULT_MODEL),
});

export const ImportSummaryRequestSchema = z.object({
  filename: z.string().min(1).max(255),
  totalPages: z.number().int().nonnegative().max(MAX_PDF_PAGES).optional().default(0),
  style: z.enum(["brief", "detailed", "bullets"]).optional().default("brief"),
  focus: z.string().max(1000).optional().default(""),
  model: z.string().max(100).optional().default(DEFAULT_MODEL),
  summary: PdfSummarySchema,
});

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function sanitizeStorageFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "document.pdf";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
  if (!cleaned) return "document.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

