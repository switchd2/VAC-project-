import type { Metadata } from "next";
import Link from "next/link";
import { FileText, ShieldCheck } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = {
  title: "DigestPDF Portal — Page-Cited PDF Intelligence",
  description:
    "Upload PDFs, run grounded Gemini Interactions API summaries with verified page citations, and store every report safely in Supabase.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Link
              href="/"
              className="group flex items-center gap-2.5 text-[var(--text-primary)]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm transition-transform group-hover:scale-[1.03]">
                <FileText className="h-4 w-4" />
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
                  DigestPDF
                  <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-600">
                    Portal
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Page-cited summaries · Supabase storage
                </p>
              </div>
            </Link>

            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:flex">
                <ShieldCheck className="h-3.5 w-3.5" />
                Schema Verified
              </div>
              <Link
                href="/"
                className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
              >
                Library
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
          {children}
        </main>

        <footer className="mt-16 border-t border-[var(--border-hairline)] bg-white/60 py-6">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-zinc-500 sm:flex-row sm:px-6">
            <span>DigestPDF Portal · Built for Vercel &amp; Supabase</span>
            <span>Read-only PDF inspection · Strict Zod &amp; Pydantic parity</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

