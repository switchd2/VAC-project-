"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Database,
  FileText,
  HardDrive,
  Loader2,
  Plus,
  Quote,
  RefreshCw,
  Search,
} from "lucide-react";
import { formatBytes, type SummaryRecord } from "@/lib/schemas";
import { ConfidenceBadge, StatusBadge } from "./StatusBadge";
import { UploadPanel } from "./UploadPanel";

interface HealthResponse {
  ok: boolean;
  supabaseConfigured: boolean;
  dbReady: boolean;
  storageReady: boolean;
  geminiConfigured: boolean;
  storageBucket: string;
  message: string | null;
}

const STATUS_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "OK", label: "Verified OK" },
  { value: "PARTIAL", label: "Partial" },
  { value: "INSUFFICIENT_EVIDENCE", label: "Insufficient" },
] as const;

export function PortalDashboard() {
  const router = useRouter();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [items, setItems] = useState<SummaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, listRes] = await Promise.all([
        fetch("/api/health", { cache: "no-store" }),
        fetch("/api/summaries", { cache: "no-store" }),
      ]);

      const healthJson = (await healthRes.json()) as HealthResponse;
      setHealth(healthJson);

      if (listRes.ok) {
        const listJson = (await listRes.json()) as { items?: SummaryRecord[] };
        setItems(listJson.items ?? []);
      } else {
        const errJson = (await listRes.json()) as { error?: string };
        setItems([]);
        if (healthJson.ok) {
          setError(errJson.error ?? "Could not load stored summaries.");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to portal API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.pdf_filename.toLowerCase().includes(q) ||
        item.tldr.toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  const stats = useMemo(() => {
    const okCount = items.filter((i) => i.status === "OK").length;
    const totalPages = items.reduce((sum, i) => sum + (i.total_pages || 0), 0);
    const totalBytes = items.reduce((sum, i) => sum + (i.pdf_size_bytes || 0), 0);
    return { total: items.length, okCount, totalPages, totalBytes };
  }, [items]);

  const setupBlocked = health !== null && (!health.dbReady || !health.storageReady);

  return (
    <div className="space-y-8">
      {/* Hero Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
            Document Summary Portal
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-600">
            Upload PDFs directly to Supabase Storage, generate strictly grounded
            page-cited summaries with Gemini, and browse your verified report library.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {showUpload ? "Hide Uploader" : "New Summary"}
          </button>
        </div>
      </div>

      {/* Supabase Health / One-Time Migration Callout */}
      {health && (
        <div
          className={`flex flex-col gap-3 rounded-2xl border px-5 py-4 text-xs sm:flex-row sm:items-center sm:justify-between ${
            health.ok
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
              : "border-amber-200 bg-amber-50/80 text-amber-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {health.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            )}
            <div>
              <p className="font-medium">
                {health.ok
                  ? `Connected to Supabase · Storage bucket "${health.storageBucket}" ready`
                  : "Supabase setup required before saving reports"}
              </p>
              {health.message && (
                <p className="mt-0.5 opacity-90">{health.message}</p>
              )}
              {!health.ok && (
                <p className="mt-1.5 font-mono text-[11px] opacity-85">
                  Run:{" "}
                  <span className="rounded bg-amber-100 px-1.5 py-0.5">
                    npx supabase login &amp;&amp; npx supabase link --project-ref icftlaitoudqpdlvhxzw &amp;&amp; npx supabase db push
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-[11px] font-medium">
            <span
              className={`rounded-full px-2.5 py-1 ${
                health.dbReady
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              DB: {health.dbReady ? "Ready" : "Pending"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 ${
                health.storageReady
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              Storage: {health.storageReady ? "Ready" : "Pending"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 ${
                health.geminiConfigured
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-zinc-200 text-zinc-700"
              }`}
            >
              Gemini: {health.geminiConfigured ? "Configured" : "Key Missing"}
            </span>
          </div>
        </div>
      )}

      {/* Upload & Import Panel */}
      {showUpload && (
        <UploadPanel
          disabledReason={setupBlocked ? health?.message ?? "Run Supabase migration first." : null}
          geminiConfigured={health?.geminiConfigured ?? true}
          onClose={() => setShowUpload(false)}
          onSuccess={(record) => {
            setItems((prev) => [record, ...prev]);
            router.push(`/summaries/${record.id}`);
          }}
        />
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-medium">Stored Reports</span>
            <Database className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900">
            {stats.total}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-medium">Verified OK</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-700">
            {stats.okCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-medium">Pages Indexed</span>
            <BookOpen className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900">
            {stats.totalPages}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-white p-4">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-medium">PDF Storage</span>
            <HardDrive className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900">
            {formatBytes(stats.totalBytes)}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, filename, or TL;DR…"
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-white py-2 pr-3 pl-9 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none focus:border-zinc-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                statusFilter === f.value
                  ? "bg-zinc-900 text-white"
                  : "border border-[var(--border-hairline)] bg-white text-zinc-600 hover:bg-zinc-50"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Library Grid */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-white py-16 text-sm text-zinc-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading summaries from Supabase…
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 px-6 py-14 text-center">
          <FileText className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-medium text-zinc-800">
            {items.length === 0
              ? "No summaries stored yet"
              : "No summaries match your filters"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {items.length === 0
              ? "Upload a PDF above or import a CLI *_summary.json report to get started."
              : "Try clearing the search query or switching the status filter."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {filteredItems.map((item) => {
            const takeawaysCount = item.summary_json?.key_takeaways?.length ?? 0;
            const citationsCount = item.summary_json?.citations?.length ?? 0;
            return (
              <Link
                key={item.id}
                href={`/summaries/${item.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-white p-5 transition hover:border-zinc-400 hover:shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={item.status} />
                      <ConfidenceBadge confidence={item.confidence} />
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-700" />
                  </div>

                  <h2 className="mt-3 line-clamp-2 text-base font-semibold tracking-tight text-zinc-900">
                    {item.title}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-zinc-500">
                    {item.pdf_filename}
                    {item.total_pages > 0 ? ` · ${item.total_pages} pages` : ""}
                  </p>
                  <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-zinc-600">
                    {item.tldr}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-[11px] text-zinc-500">
                  <div className="flex items-center gap-3">
                    <span>{takeawaysCount} takeaways</span>
                    <span className="inline-flex items-center gap-1">
                      <Quote className="h-3 w-3" />
                      {citationsCount} citations
                    </span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] uppercase">
                      {item.style}
                    </span>
                  </div>
                  <time dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </time>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

