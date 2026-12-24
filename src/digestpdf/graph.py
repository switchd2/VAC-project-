"""Bounded 4-node LangGraph workflow with deterministic page-citation verification."""

from __future__ import annotations

from pathlib import Path
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from digestpdf.config import DEFAULT_MODEL, get_api_key
from digestpdf.retriever import (
    cleanup_uploaded_file,
    inspect_pdf,
    prepare_direct_input,
    prepare_file_search_tools,
    prepare_local_context,
)
from digestpdf.schemas import KeyTakeaway, PageCitation, PdfSummary
from digestpdf.summarizer import SummarizeFn, build_prompt, call_gemini_summary


class SummaryState(TypedDict, total=False):
    """Explicit state passed between the 4 DigestPDF LangGraph nodes."""

    pdf_path: str
    style: str
    focus: str
    mode: str
    backend: str
    multimodal: bool
    redact_pii: bool
    model: str
    size_bytes: int
    total_pages: int
    empty_pages: int
    empty_page_numbers: list[int]
    extracted_pages: list[tuple[int, str]]
    input_payload: str | list[dict[str, Any]]
    tools: list[dict[str, Any]] | None
    uploaded_file_name: str | None
    summary: PdfSummary | None
    warnings: list[str]
    error: str | None


def ingest_node(state: SummaryState) -> dict[str, Any]:
    """Validate API key presence and safely inspect the input PDF with pypdf."""
    warnings = list(state.get("warnings", []))
    if not get_api_key():
        return {
            "warnings": warnings,
            "error": (
                "GEMINI_API_KEY is missing or still set to the placeholder value. "
                "Copy .env.example to .env and add your key."
            ),
        }

    pdf_path = Path(state["pdf_path"])
    try:
        meta = inspect_pdf(pdf_path, redact_pii=bool(state.get("redact_pii", False)))
    except ValueError as exc:
        return {"warnings": warnings, "error": str(exc)}

    if meta.empty_pages > 0:
        pages_label = ", ".join(str(p) for p in meta.empty_page_numbers)
        if state.get("backend", "gemini") == "gemini" and state.get("mode", "direct") == "direct":
            warnings.append(
                f"{meta.empty_pages} page(s) had no extractable text (page {pages_label}); "
                "OCR-free multimodal Gemini processing will inspect them directly."
            )
        else:
            warnings.append(
                f"{meta.empty_pages} page(s) had no extractable text (page {pages_label})."
            )

    return {
        "size_bytes": meta.size_bytes,
        "total_pages": meta.total_pages,
        "empty_pages": meta.empty_pages,
        "empty_page_numbers": meta.empty_page_numbers,
        "extracted_pages": meta.extracted_pages,
        "warnings": warnings,
        "error": None,
    }


def prepare_node(state: SummaryState) -> dict[str, Any]:
    """Assemble hardened prompt and Track A (direct / File Search) or Track B payload."""
    if state.get("error"):
        return {}

    pdf_path = Path(state["pdf_path"])
    backend = state.get("backend", "gemini")
    mode = state.get("mode", "direct")
    style = state.get("style", "brief")
    focus = state.get("focus", "")
    total_pages = int(state.get("total_pages", 0))
    warnings = list(state.get("warnings", []))

    try:
        if backend == "local":
            wrapped_context = prepare_local_context(
                pdf_path.name,
                state.get("extracted_pages", []),
                focus=focus,
            )
            prompt = build_prompt(
                pdf_name=pdf_path.name,
                total_pages=total_pages,
                style=style,
                focus=focus,
                wrapped_context=wrapped_context,
            )
            return {"input_payload": prompt, "tools": None, "uploaded_file_name": None, "warnings": warnings}

        if mode == "rag":
            tools, _store_name = prepare_file_search_tools(
                pdf_path,
                multimodal=bool(state.get("multimodal", False)),
            )
            prompt = build_prompt(
                pdf_name=pdf_path.name,
                total_pages=total_pages,
                style=style,
                focus=focus,
                note="Use the attached file_search tool to retrieve relevant passages and cite exact pages.",
            )
            return {"input_payload": prompt, "tools": tools, "uploaded_file_name": None, "warnings": warnings}

        prompt = build_prompt(
            pdf_name=pdf_path.name,
            total_pages=total_pages,
            style=style,
            focus=focus,
        )
        payload, uploaded_name = prepare_direct_input(
            pdf_path,
            prompt,
            size_bytes=int(state.get("size_bytes", 0)),
        )
        return {
            "input_payload": payload,
            "tools": None,
            "uploaded_file_name": uploaded_name,
            "warnings": warnings,
        }
    except Exception as exc:
        return {"warnings": warnings, "error": str(exc)}


def _route_after_prepare(state: SummaryState) -> str:
    return END if state.get("error") else "summarize_node"


def _make_summarize_node(summarize_fn: SummarizeFn):
    def summarize_node(state: SummaryState) -> dict[str, Any]:
        """Run the summarizer and always delete any temporary Files API upload."""
        warnings = list(state.get("warnings", []))
        uploaded_name = state.get("uploaded_file_name")
        try:
            summary = summarize_fn(
                state["input_payload"],
                model=state.get("model", DEFAULT_MODEL),
                tools=state.get("tools"),
            )
            return {"summary": summary, "warnings": warnings}
        except Exception as exc:
            return {"summary": None, "warnings": warnings, "error": str(exc)}
        finally:
            if uploaded_name:
                try:
                    cleanup_uploaded_file(uploaded_name)
                except Exception as cleanup_exc:
                    warnings.append(
                        f"Could not delete temporary remote upload '{uploaded_name}': {cleanup_exc}"
                    )

    return summarize_node


def verify_node(state: SummaryState) -> dict[str, Any]:
    """Deterministically enforce page ranges, citation presence, and partial-extraction flags."""
    summary = state.get("summary")
    warnings = list(state.get("warnings", []))
    if summary is None:
        return {"warnings": warnings}

    total_pages = int(state.get("total_pages", 0))
    empty_pages = int(state.get("empty_pages", 0))
    backend = state.get("backend", "gemini")

    valid_citations: list[PageCitation] = []
    removed_citations: list[int] = []
    for citation in summary.citations:
        if 1 <= citation.page <= total_pages:
            valid_citations.append(citation)
        else:
            removed_citations.append(citation.page)
    if removed_citations:
        warnings.append(
            f"Removed out-of-range citation page(s) {removed_citations} (valid range: 1..{total_pages})."
        )

    valid_takeaways: list[KeyTakeaway] = []
    removed_takeaway_pages: list[int] = []
    for takeaway in summary.key_takeaways:
        kept_pages = [p for p in takeaway.pages if 1 <= p <= total_pages]
        dropped_pages = [p for p in takeaway.pages if not (1 <= p <= total_pages)]
        if dropped_pages:
            removed_takeaway_pages.extend(dropped_pages)
        valid_takeaways.append(takeaway.model_copy(update={"pages": kept_pages}))
    if removed_takeaway_pages:
        warnings.append(
            f"Removed out-of-range takeaway page reference(s) {removed_takeaway_pages} "
            f"(valid range: 1..{total_pages})."
        )

    status = summary.status
    limitations = list(summary.limitations)

    if status == "OK" and len(valid_citations) == 0:
        status = "INSUFFICIENT_EVIDENCE"
        warnings.append("Downgraded status from OK to INSUFFICIENT_EVIDENCE (no valid citations).")

    if status == "OK" and len(valid_takeaways) == 0:
        status = "INSUFFICIENT_EVIDENCE"
        warnings.append("Downgraded status from OK to INSUFFICIENT_EVIDENCE (no key takeaways).")

    if backend == "local" and empty_pages > 0 and status == "OK":
        status = "PARTIAL"
        skipped = ", ".join(str(p) for p in state.get("empty_page_numbers", []))
        note = f"Skipped {empty_pages} page(s) with no extractable text in local mode (page {skipped})."
        if note not in limitations:
            limitations.append(note)
        warnings.append("Downgraded status from OK to PARTIAL due to unreadable pages in local mode.")

    verified = summary.model_copy(
        update={
            "status": status,
            "citations": valid_citations,
            "key_takeaways": valid_takeaways,
            "limitations": limitations,
        }
    )
    return {"summary": verified, "warnings": warnings}


def build_graph(summarize_fn: SummarizeFn | None = None):
    """Compile the 4-node DigestPDF LangGraph workflow."""
    fn = summarize_fn or call_gemini_summary
    workflow = StateGraph(SummaryState)
    workflow.add_node("ingest_node", ingest_node)
    workflow.add_node("prepare_node", prepare_node)
    workflow.add_node("summarize_node", _make_summarize_node(fn))
    workflow.add_node("verify_node", verify_node)

    workflow.set_entry_point("ingest_node")
    workflow.add_edge("ingest_node", "prepare_node")
    workflow.add_conditional_edges(
        "prepare_node",
        _route_after_prepare,
        {"summarize_node": "summarize_node", END: END},
    )
    workflow.add_edge("summarize_node", "verify_node")
    workflow.add_edge("verify_node", END)
    return workflow.compile()


def run_summary_pipeline(
    *,
    pdf_path: Path,
    style: str = "brief",
    focus: str = "",
    mode: str = "direct",
    backend: str = "gemini",
    multimodal: bool = False,
    redact_pii: bool = False,
    model: str = DEFAULT_MODEL,
    summarize_fn: SummarizeFn | None = None,
) -> SummaryState:
    """Execute the compiled 4-node workflow and return the final SummaryState."""
    graph = build_graph(summarize_fn=summarize_fn)
    initial_state: SummaryState = {
        "pdf_path": str(pdf_path),
        "style": style,
        "focus": focus,
        "mode": mode,
        "backend": backend,
        "multimodal": multimodal,
        "redact_pii": redact_pii,
        "model": model,
        "warnings": [],
        "error": None,
    }
    return graph.invoke(initial_state)

