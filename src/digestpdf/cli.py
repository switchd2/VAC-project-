"""CLI entry point for DigestPDF (`python -m digestpdf.cli summarize|eval`)."""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from pathlib import Path

from digestpdf.config import DEFAULT_MODEL, EVAL_MODEL
from digestpdf.graph import SummaryState, run_summary_pipeline
from digestpdf.schemas import PdfSummary


def render_markdown(summary: PdfSummary, state: SummaryState) -> str:
    """Render a validated PdfSummary and run metadata as a readable Markdown report."""
    pdf_name = Path(state["pdf_path"]).name
    warnings = state.get("warnings", [])
    lines: list[str] = [
        f"# {summary.title}",
        "",
        "| Field | Value |",
        "| :--- | :--- |",
        f"| Source PDF | `{pdf_name}` |",
        f"| Pages | {state.get('total_pages', 0)} |",
        f"| Status | `{summary.status}` |",
        f"| Confidence | `{summary.confidence}` |",
        f"| Backend / Mode | `{state.get('backend', 'gemini')}` / `{state.get('mode', 'direct')}` |",
        f"| Style | `{state.get('style', 'brief')}` |",
        f"| Model | `{state.get('model', DEFAULT_MODEL)}` |",
        "",
        "## TL;DR",
        "",
        summary.tldr,
        "",
    ]

    if summary.focus_answer:
        lines.extend(["## Focus Answer", "", summary.focus_answer, ""])

    lines.extend(["## Key Takeaways", ""])
    if summary.key_takeaways:
        for item in summary.key_takeaways:
            page_refs = ", ".join(f"p. {p}" for p in item.pages) if item.pages else "no page ref"
            lines.append(f"- **{item.topic}:** {item.point} *({page_refs})*")
    else:
        lines.append("- None")
    lines.append("")

    lines.extend(["## Key Terms", ""])
    if summary.key_terms:
        for term in summary.key_terms:
            lines.append(f"- {term}")
    else:
        lines.append("- None")
    lines.append("")

    lines.extend(["## Action Items", ""])
    if summary.action_items:
        for action in summary.action_items:
            lines.append(f"- [ ] {action}")
    else:
        lines.append("- None")
    lines.append("")

    lines.extend(["## Page Citations", ""])
    if summary.citations:
        for cite in summary.citations:
            lines.append(f'- **Page {cite.page}:** "{cite.quote}"')
    else:
        lines.append("- None")
    lines.append("")

    lines.extend(["## Limitations", ""])
    if summary.limitations:
        for lim in summary.limitations:
            lines.append(f"- {lim}")
    else:
        lines.append("- None")
    lines.append("")

    if warnings:
        lines.extend(["## Verification Warnings", ""])
        for warning in warnings:
            lines.append(f"- {warning}")
        lines.append("")

    return "\n".join(lines)


def write_reports(
    summary: PdfSummary,
    state: SummaryState,
    out_dir: Path,
) -> tuple[Path, Path]:
    """Write validated JSON and Markdown reports into out_dir without touching the input PDF."""
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(state["pdf_path"]).stem
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    json_path = out_dir / f"{stem}_{timestamp}_summary.json"
    md_path = out_dir / f"{stem}_{timestamp}_summary.md"

    json_path.write_text(summary.model_dump_json(indent=2), encoding="utf-8")
    md_path.write_text(render_markdown(summary, state), encoding="utf-8")
    return json_path, md_path


def _cmd_summarize(args: argparse.Namespace) -> int:
    pdf_path = Path(args.pdf)
    out_dir = Path(args.out)

    state = run_summary_pipeline(
        pdf_path=pdf_path,
        style=args.style,
        focus=args.focus or "",
        mode=args.mode,
        backend=args.backend,
        multimodal=args.multimodal,
        redact_pii=args.redact_pii,
        model=args.model,
    )

    if state.get("error"):
        print(f"Error: {state['error']}", file=sys.stderr)
        return 1

    summary = state.get("summary")
    if summary is None:
        print("Error: Summarizer did not produce a summary.", file=sys.stderr)
        return 1

    json_path, md_path = write_reports(summary, state, out_dir)
    print(f"Title:      {summary.title}")
    print(f"Status:     {summary.status} (confidence: {summary.confidence})")
    print(f"Pages:      {state.get('total_pages', 0)}")
    print(f"TL;DR:      {summary.tldr}")
    print(f"Takeaways:  {len(summary.key_takeaways)}")
    print(f"Citations:  {len(summary.citations)}")
    for warning in state.get("warnings", []):
        print(f"Warning:    {warning}")
    print(f"JSON:       {json_path}")
    print(f"Markdown:   {md_path}")
    return 0


def _cmd_eval(args: argparse.Namespace) -> int:
    # Ensure repo root is importable when running as `python -m digestpdf.cli eval`.
    repo_root = Path(__file__).resolve().parents[2]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from evals.run_eval import run_eval

    return run_eval(live=args.live, model=args.model)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="digestpdf",
        description="Read-only, page-cited PDF summarizer built for Google Antigravity.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    summarize_p = subparsers.add_parser("summarize", help="Summarize a single PDF file.")
    summarize_p.add_argument("--pdf", required=True, help="Path to the input .pdf file.")
    summarize_p.add_argument(
        "--style",
        choices=["brief", "detailed", "bullets"],
        default="brief",
        help="Summary style preset.",
    )
    summarize_p.add_argument("--focus", default="", help="Optional focused question to answer.")
    summarize_p.add_argument(
        "--mode",
        choices=["direct", "rag"],
        default="direct",
        help="Track A mode: direct native PDF input or managed File Search RAG.",
    )
    summarize_p.add_argument(
        "--backend",
        choices=["gemini", "local"],
        default="gemini",
        help="gemini (Track A default) or local (Track B FastEmbed + ChromaDB).",
    )
    summarize_p.add_argument(
        "--multimodal",
        action="store_true",
        help="Use gemini-embedding-2 in Track A --mode rag for chart/diagram-heavy PDFs.",
    )
    summarize_p.add_argument(
        "--redact-pii",
        action="store_true",
        help="Mask simple emails and phone numbers on extracted text.",
    )
    summarize_p.add_argument("--model", default=DEFAULT_MODEL, help="Gemini model ID.")
    summarize_p.add_argument("--out", default="reports", help="Output directory for reports.")
    summarize_p.set_defaults(func=_cmd_summarize)

    eval_p = subparsers.add_parser("eval", help="Run the 10-case golden evaluation suite.")
    eval_p.add_argument("--live", action="store_true", help="Call live Gemini API instead of offline mocks.")
    eval_p.add_argument("--model", default=EVAL_MODEL, help="Gemini model ID for live evals.")
    eval_p.set_defaults(func=_cmd_eval)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())

