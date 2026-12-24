import { AlertTriangle, CheckCircle2, HelpCircle } from "lucide-react";
import type { SummaryConfidence, SummaryStatus } from "@/lib/schemas";

export function StatusBadge({ status }: { status: SummaryStatus }) {
  if (status === "OK") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        Verified OK
      </span>
    );
  }
  if (status === "PARTIAL") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700">
        <AlertTriangle className="h-3 w-3" />
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
      <HelpCircle className="h-3 w-3" />
      Insufficient Evidence
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: SummaryConfidence }) {
  const styles: Record<SummaryConfidence, string> = {
    high: "bg-zinc-900 text-white",
    medium: "bg-zinc-100 text-zinc-700 border border-zinc-200",
    low: "bg-rose-50 text-rose-700 border border-rose-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${styles[confidence]}`}
    >
      {confidence} conf.
    </span>
  );
}

