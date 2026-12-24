"""Configuration, caps, secret/PII redaction, and untrusted-content wrapping."""

from __future__ import annotations

import os
import re

from dotenv import load_dotenv

load_dotenv()

DEFAULT_MODEL = "gemini-helium"
EVAL_MODEL = "gemini-3.5-flash-lite"
DEFAULT_EMBEDDING_MODEL = "models/gemini-embedding-001"
MULTIMODAL_EMBEDDING_MODEL = "models/gemini-embedding-2"

MAX_PDF_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB safe MVP cap (API allows up to 50 MB)
INLINE_BASE64_LIMIT_BYTES = 15 * 1024 * 1024  # Inline base64 <= 15 MB; Files API above
MAX_PDF_PAGES = 1000

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 120
TOP_K = 5
LOCAL_FULL_TEXT_CHAR_LIMIT = 12_000

_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"\bsk-[0-9A-Za-z_-]{20,}"),
)

_PII_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
    re.compile(r"(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?!\w)"),
)


def get_api_key() -> str | None:
    """Return GEMINI_API_KEY from the environment without logging or printing it."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key or key == "your_api_key_here":
        return None
    return key


def redact_sensitive(text: str, *, redact_pii: bool = False) -> str:
    """Mask obvious API keys, and optionally emails/phone numbers, before sending to LLMs."""
    masked = text
    for pattern in _SECRET_PATTERNS:
        masked = pattern.sub("[REDACTED]", masked)
    if redact_pii:
        for pattern in _PII_PATTERNS:
            masked = pattern.sub("[REDACTED]", masked)
    return masked


def wrap_untrusted(label: str, content: str) -> str:
    """Wrap extracted PDF text in explicit XML delimiters to defend against prompt injection."""
    safe_label = label.replace('"', "'")
    return f'<untrusted_document source="{safe_label}">\n{content}\n</untrusted_document>'

