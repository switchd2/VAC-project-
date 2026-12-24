"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Loader2,
  Quote,
  Trash2,
} from "lucide-react";
import { formatBytes, type SummaryRecord } from "@/lib/schemas";
import { ConfidenceBadge, StatusBadge } from "./StatusBadge";

export function SummaryDetailView({ id }: { id: string }) {
  const router = useRouter();
  const [record, setRecord] = useState<SummaryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/summaries/${id}`, { cache: "no-store" });
        const data = (await res.json()) as { item?: SummaryRecord; error?: string };
        if (!res.ok || !data.item) {
          throw new Error(data.error ?? "Summary not found.");
        }
        if (active) setRecord(data.item);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load report.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  function downloadFile(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyMarkdown() {
    if (!record) return;
    await navigator.clipboard.writeText(record.markdown_report);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleDelete() {
    if (!record) return;
    const confirmed = window.confirm(
      `Delete "${record.title}" and its stored PDF from Supabase?`
    );
    if (!confirmed) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/summaries/${record.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "Failed to delete summary.");
      }
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-white py-24 text-sm text-zinc-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading report…
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Library
        </Link>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error ?? "Report not found."}
        </div>
      </div>
    );
  }

  const summary = record.summary_json;
  const stem = record.pdf_filename.replace(/\.pdf$/i, "");

  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 transition hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Library
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {record.signed_pdf_url && (
            <a
              href={record.signed_pdf_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open PDF
            </a>
          )}
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy MD"}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                record.markdown_report,
                `${stem}_summary.md`,
                "text/markdown;charset=utf-8"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5" />
            Markdown
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                JSON.stringify(summary, null, 2),
                `${stem}_summary.json`,
                "application/json;charset=utf-8"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Report Header Card */}
      <header className="rounded-2xl border border-[var(--border-hairline)] bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={record.status} />
          <ConfidenceBadge confidence={record.confidence} />
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 font-mono text-[10px] uppercase text-zinc-600">
            {record.style}
          </span>
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 font-mono text-[10px] text-zinc-600">
            {record.model}
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
          {record.title}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
          <span className="inline-flex items-center gap-1 font-mono">
            <FileText className="h-3.5 w-3.5" />
            {record.pdf_filename}
          </span>
          {record.total_pages > 0 && <span>{record.total_pages} pages</span>}
          {record.pdf_size_bytes > 0 && <span>{formatBytes(record.pdf_size_bytes)}</span>}
          <span>
            Created{" "}
            {new Date(record.created_at).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </span>
        </div>

        <div className="mt-6 rounded-xl bg-[var(--surface-canvas)] p-4 sm:p-5">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            TL;DR Executive Summary
          </p>
          <p className="text-sm leading-relaxed text-zinc-800">{summary.tldr}</p>
        </div>

        {summary.focus_answer && (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
              Focus Answer{record.focus ? ` — "${record.focus}"` : ""}
            </p>
            <p className="text-sm leading-relaxed text-indigo-950">
              {summary.focus_answer}
            </p>
          </div>
        )}
      </header>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Key Takeaways */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-6">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-900">
              Key Takeaways ({summary.key_takeaways.length})
            </h2>
            {summary.key_takeaways.length > 0 ? (
              <ul className="mt-4 divide-y divide-zinc-100">
                {summary.key_takeaways.map((item, idx) => (
                  <li key={`${item.topic}-${idx}`} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-medium text-zinc-900">
                        {item.topic}
                      </h3>
                      <div className="flex flex-wrap gap-1">
                        {item.pages.length > 0 ? (
                          item.pages.map((p) => (
                            <span
                              key={p}
                              className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600"
                            >
                              p. {p}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-zinc-400">no page ref</span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                      {item.point}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-zinc-500">No takeaways extracted.</p>
            )}
          </section>

          {/* Verbatim Page Citations */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-6">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-zinc-900">
              <Quote className="h-4 w-4 text-zinc-500" />
              Verified Page Citations ({summary.citations.length})
            </h2>
            {summary.citations.length > 0 ? (
              <div className="mt-4 space-y-3">
                {summary.citations.map((cite, idx) => (
                  <blockquote
                    key={`${cite.page}-${idx}`}
                    className="rounded-xl border-l-2 border-zinc-900 bg-[var(--surface-canvas)] px-4 py-3"
                  >
                    <p className="text-xs italic leading-relaxed text-zinc-800">
                      &ldquo;{cite.quote}&rdquo;
                    </p>
                    <footer className="mt-1.5 font-mono text-[10px] font-medium text-zinc-500">
                      Page {cite.page}
                    </footer>
                  </blockquote>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-zinc-500">No verbatim citations recorded.</p>
            )}
          </section>
        </div>

        {/* Sidebar */}
        <aside className="space-y-6">
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-900">
              Key Terms
            </h2>
            {summary.key_terms.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {summary.key_terms.map((term, idx) => (
                  <span
                    key={`${term}-${idx}`}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs text-zinc-700"
                  >
                    {term}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">None listed.</p>
            )}
          </section>

          <section className="rounded-2xl border border-[var(--border-hairline)] bg-white p-5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-zinc-900">
              <CheckSquare className="h-4 w-4 text-zinc-500" />
              Action Items
            </h2>
            {summary.action_items.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {summary.action_items.map((action, idx) => (
                  <li
                    key={`${idx}-${action.slice(0, 12)}`}
                    className="flex items-start gap-2 text-xs leading-relaxed text-zinc-700"
                  >
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
                    {action}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">No action items found.</p>
            )}
          </section>

          {(summary.limitations.length > 0 || record.warnings.length > 0) && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Limitations &amp; Verification
              </h2>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-amber-900/90">
                {summary.limitations.map((lim, idx) => (
                  <li key={`lim-${idx}`}>• {lim}</li>
                ))}
                {record.warnings.map((w, idx) => (
                  <li key={`warn-${idx}`} className="font-medium">
                    • {w}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </article>
  );
}

