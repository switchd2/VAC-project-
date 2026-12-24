"""Strict Pydantic v2 schemas for DigestPDF structured outputs."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PageCitation(BaseModel):
    """Exact 1-based page reference with a short verbatim supporting quote."""

    page: int = Field(description="1-based page number from the PDF.")
    quote: str = Field(description="Short verbatim phrase (<= 25 words) supporting the point.")


class KeyTakeaway(BaseModel):
    """Single grounded takeaway linked to supporting page numbers."""

    topic: str = Field(description="Short section or theme heading.")
    point: str = Field(description="Clear, concise takeaway grounded in the PDF.")
    pages: list[int] = Field(description="1-based page numbers supporting this takeaway.")


class PdfSummary(BaseModel):
    """Validated structured summary returned by the Gemini Interactions API."""

    status: Literal["OK", "PARTIAL", "INSUFFICIENT_EVIDENCE"] = Field(
        description="Use INSUFFICIENT_EVIDENCE if content is empty, unreadable, or lacks grounding."
    )
    confidence: Literal["low", "medium", "high"] = Field(
        description="Confidence based purely on cited PDF content."
    )
    title: str = Field(description="Document title inferred from the PDF (or filename if absent).")
    tldr: str = Field(description="2-4 sentence executive summary.")
    key_takeaways: list[KeyTakeaway] = Field(description="Main ideas ordered logically.")
    key_terms: list[str] = Field(description="Important concepts, acronyms, or definitions.")
    action_items: list[str] = Field(
        description="Next steps, deadlines, or tasks if present; else empty list."
    )
    focus_answer: str = Field(
        default="",
        description="Direct grounded answer to --focus question; empty string if no focus was asked.",
    )
    citations: list[PageCitation] = Field(
        description="Verbatim page citations backing the summary."
    )
    limitations: list[str] = Field(
        description="Unreadable pages, missing sections, or caveats."
    )

