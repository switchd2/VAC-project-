import type { PdfSummary, SummaryStyle } from "./schemas";

/**
 * Deterministic non-AI citation guardrail mirroring Python `verify_node`.
 * Strips out-of-range page numbers and downgrades uncited OK summaries.
 */
export function verifySummary(
  summary: PdfSummary,
  totalPages: number,
  initialWarnings: string[] = []
): { summary: PdfSummary; warnings: string[] } {
  const warnings = [...initialWarnings];

  const validCitations = [];
  const removedCitations: number[] = [];
  for (const cite of summary.citations) {
    if (totalPages > 0 && cite.page >= 1 && cite.page <= totalPages) {
      validCitations.push(cite);
    } else if (totalPages === 0 && cite.page >= 1) {
      validCitations.push(cite);
    } else {
      removedCitations.push(cite.page);
    }
  }
  if (removedCitations.length > 0) {
    warnings.push(
      `Removed out-of-range citation page(s) [${removedCitations.join(", ")}] (valid range: 1..${totalPages}).`
    );
  }

  const removedTakeawayPages: number[] = [];
  const validTakeaways = summary.key_takeaways.map((takeaway) => {
    const kept: number[] = [];
    for (const p of takeaway.pages) {
      if ((totalPages > 0 && p >= 1 && p <= totalPages) || (totalPages === 0 && p >= 1)) {
        kept.push(p);
      } else {
        removedTakeawayPages.push(p);
      }
    }
    return { ...takeaway, pages: kept };
  });
  if (removedTakeawayPages.length > 0) {
    warnings.push(
      `Removed out-of-range takeaway page reference(s) [${removedTakeawayPages.join(", ")}] (valid range: 1..${totalPages}).`
    );
  }

  let status = summary.status;
  if (status === "OK" && validCitations.length === 0) {
    status = "INSUFFICIENT_EVIDENCE";
    warnings.push("Downgraded status from OK to INSUFFICIENT_EVIDENCE (no valid citations).");
  }
  if (status === "OK" && validTakeaways.length === 0) {
    status = "INSUFFICIENT_EVIDENCE";
    warnings.push("Downgraded status from OK to INSUFFICIENT_EVIDENCE (no key takeaways).");
  }

  return {
    summary: {
      ...summary,
      status,
      citations: validCitations,
      key_takeaways: validTakeaways,
    },
    warnings,
  };
}

/**
 * Render a validated PdfSummary as Markdown matching `src/digestpdf/cli.py`.
 */
export function renderMarkdown(
  summary: PdfSummary,
  meta: {
    pdfFilename: string;
    totalPages: number;
    style: SummaryStyle;
    model: string;
    backend?: string;
    mode?: string;
    warnings?: string[];
  }
): string {
  const lines: string[] = [
    `# ${summary.title}`,
    "",
    "| Field | Value |",
    "| :--- | :--- |",
    `| Source PDF | \`${meta.pdfFilename}\` |`,
    `| Pages | ${meta.totalPages} |`,
    `| Status | \`${summary.status}\` |`,
    `| Confidence | \`${summary.confidence}\` |`,
    `| Backend / Mode | \`${meta.backend ?? "gemini"}\` / \`${meta.mode ?? "direct"}\` |`,
    `| Style | \`${meta.style}\` |`,
    `| Model | \`${meta.model}\` |`,
    "",
    "## TL;DR",
    "",
    summary.tldr,
    "",
  ];

  if (summary.focus_answer) {
    lines.push("## Focus Answer", "", summary.focus_answer, "");
  }

  lines.push("## Key Takeaways", "");
  if (summary.key_takeaways.length > 0) {
    for (const item of summary.key_takeaways) {
      const refs =
        item.pages.length > 0
          ? item.pages.map((p) => `p. ${p}`).join(", ")
          : "no page ref";
      lines.push(`- **${item.topic}:** ${item.point} *(${refs})*`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("");

  lines.push("## Key Terms", "");
  if (summary.key_terms.length > 0) {
    for (const term of summary.key_terms) {
      lines.push(`- ${term}`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("");

  lines.push("## Action Items", "");
  if (summary.action_items.length > 0) {
    for (const action of summary.action_items) {
      lines.push(`- [ ] ${action}`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("");

  lines.push("## Page Citations", "");
  if (summary.citations.length > 0) {
    for (const cite of summary.citations) {
      lines.push(`- **Page ${cite.page}:** "${cite.quote}"`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("");

  lines.push("## Limitations", "");
  if (summary.limitations.length > 0) {
    for (const lim of summary.limitations) {
      lines.push(`- ${lim}`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("");

  if (meta.warnings && meta.warnings.length > 0) {
    lines.push("## Verification Warnings", "");
    for (const warning of meta.warnings) {
      lines.push(`- ${warning}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

