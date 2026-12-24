"""Fast offline smoke tests for DigestPDF (no live Gemini API calls)."""

from __future__ import annotations

from pathlib import Path

from pypdf import PdfWriter

from digestpdf.cli import write_reports
from digestpdf.config import MAX_PDF_SIZE_BYTES, redact_sensitive
from digestpdf.graph import run_summary_pipeline, verify_node
from digestpdf.retriever import inspect_pdf
from digestpdf.schemas import KeyTakeaway, PageCitation, PdfSummary
from scripts.make_sample_pdf import make_sample_pdf, write_simple_pdf


def test_missing_api_key_returns_friendly_error(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    pdf = make_sample_pdf(tmp_path / "sample.pdf")
    state = run_summary_pipeline(pdf_path=pdf)
    assert state["error"] is not None
    assert "GEMINI_API_KEY" in state["error"]


def test_invalid_pdf_guards(tmp_path: Path) -> None:
    txt_file = tmp_path / "notes.txt"
    txt_file.write_text("not a pdf", encoding="utf-8")
    try:
        inspect_pdf(txt_file)
        raise AssertionError("Expected ValueError for non-PDF extension")
    except ValueError as exc:
        assert ".pdf" in str(exc)

    empty_pdf = tmp_path / "empty.pdf"
    empty_pdf.write_bytes(b"")
    try:
        inspect_pdf(empty_pdf)
        raise AssertionError("Expected ValueError for empty file")
    except ValueError as exc:
        assert "empty" in str(exc).lower()

    oversized = tmp_path / "huge.pdf"
    oversized.write_bytes(b"%PDF-1.4\n" + (b"0" * (MAX_PDF_SIZE_BYTES + 1)))
    try:
        inspect_pdf(oversized)
        raise AssertionError("Expected ValueError for oversized file")
    except ValueError as exc:
        assert "20 MB" in str(exc)

    encrypted = tmp_path / "locked.pdf"
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt("secret123")
    with encrypted.open("wb") as fh:
        writer.write(fh)
    try:
        inspect_pdf(encrypted)
        raise AssertionError("Expected ValueError for encrypted PDF")
    except ValueError as exc:
        assert "encrypted" in str(exc).lower()


def test_redact_sensitive_masks_keys_and_pii() -> None:
    sample = (
        "key=AIzaSyDummyKey1234567890abcdef token=sk-DummySecretToken1234567890 "
        "email=user@example.com phone=555-234-5678"
    )
    keys_only = redact_sensitive(sample, redact_pii=False)
    assert "AIzaSyDummyKey" not in keys_only
    assert "sk-DummySecretToken" not in keys_only
    assert "user@example.com" in keys_only
    assert "555-234-5678" in keys_only

    with_pii = redact_sensitive(sample, redact_pii=True)
    assert "AIzaSyDummyKey" not in with_pii
    assert "sk-DummySecretToken" not in with_pii
    assert "user@example.com" not in with_pii
    assert "555-234-5678" not in with_pii


def test_verify_node_strips_bad_pages_and_downgrades() -> None:
    summary = PdfSummary(
        status="OK",
        confidence="high",
        title="Test",
        tldr="Short summary.",
        key_takeaways=[KeyTakeaway(topic="A", point="Point A.", pages=[1, 99])],
        key_terms=["Term"],
        action_items=[],
        focus_answer="",
        citations=[PageCitation(page=99, quote="bad page")],
        limitations=[],
    )
    out = verify_node(
        {
            "summary": summary,
            "total_pages": 3,
            "empty_pages": 0,
            "backend": "gemini",
            "warnings": [],
        }
    )
    verified = out["summary"]
    assert verified is not None
    assert verified.citations == []
    assert verified.key_takeaways[0].pages == [1]
    assert verified.status == "INSUFFICIENT_EVIDENCE"
    assert any("out-of-range" in w for w in out["warnings"])

    # Partial extraction in local mode downgrades OK -> PARTIAL.
    valid_summary = PdfSummary(
        status="OK",
        confidence="medium",
        title="Mixed",
        tldr="Partial text extracted.",
        key_takeaways=[KeyTakeaway(topic="A", point="Point A.", pages=[1])],
        key_terms=[],
        action_items=[],
        focus_answer="",
        citations=[PageCitation(page=1, quote="valid quote")],
        limitations=[],
    )
    partial_out = verify_node(
        {
            "summary": valid_summary,
            "total_pages": 2,
            "empty_pages": 1,
            "empty_page_numbers": [2],
            "backend": "local",
            "warnings": [],
        }
    )
    assert partial_out["summary"] is not None
    assert partial_out["summary"].status == "PARTIAL"
    assert any("page 2" in lim for lim in partial_out["summary"].limitations)


def test_mocked_end_to_end_pipeline_writes_reports(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-mock-key")
    sample_pdf = Path("sample_data/sample.pdf")
    if not sample_pdf.exists():
        sample_pdf = make_sample_pdf(tmp_path / "sample.pdf")

    def fake_summary(input_payload, model="gemini-helium", tools=None) -> PdfSummary:
        assert isinstance(input_payload, list)
        assert input_payload[1]["type"] == "document"
        return PdfSummary(
            status="OK",
            confidence="high",
            title="DigestPDF Demo Brief: Campus Energy Dashboard",
            tldr="Tracks campus electricity and solar output with a March 15, 2027 pilot.",
            key_takeaways=[
                KeyTakeaway(
                    topic="Overview",
                    point="Tracks six buildings to reduce peak demand.",
                    pages=[1],
                ),
                KeyTakeaway(
                    topic="SLA",
                    point="99.5% uptime with p95 latency under 250 ms.",
                    pages=[2],
                ),
            ],
            key_terms=["PLF", "SMG"],
            action_items=["Verify Building B breaker maps by February 10, 2027."],
            focus_answer="",
            citations=[
                PageCitation(page=1, quote="six academic buildings"),
                PageCitation(page=2, quote="p95 ingestion latency under 250 ms"),
            ],
            limitations=[],
        )

    state = run_summary_pipeline(
        pdf_path=sample_pdf,
        style="brief",
        mode="direct",
        backend="gemini",
        summarize_fn=fake_summary,
    )
    assert state["error"] is None
    assert state["summary"] is not None
    assert state["summary"].status == "OK"

    json_path, md_path = write_reports(state["summary"], state, tmp_path / "reports")
    assert json_path.exists()
    assert md_path.exists()
    reloaded = PdfSummary.model_validate_json(json_path.read_text(encoding="utf-8"))
    assert reloaded.title == state["summary"].title
    md_text = md_path.read_text(encoding="utf-8")
    assert "## TL;DR" in md_text
    assert "## Page Citations" in md_text


def test_local_empty_pdf_fails_gracefully(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-mock-key")
    blank = write_simple_pdf(tmp_path / "blank.pdf", [[]])
    state = run_summary_pipeline(pdf_path=blank, backend="local")
    assert state["error"] is not None
    assert "--backend gemini --mode direct" in state["error"]

