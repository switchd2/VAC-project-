"""PDF validation, pure-Python pypdf extraction, and Track A / Track B context builders."""

from __future__ import annotations

import base64
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from pypdf import PdfReader

from digestpdf.config import (
    CHUNK_OVERLAP,
    CHUNK_SIZE,
    INLINE_BASE64_LIMIT_BYTES,
    LOCAL_FULL_TEXT_CHAR_LIMIT,
    MAX_PDF_PAGES,
    MAX_PDF_SIZE_BYTES,
    MULTIMODAL_EMBEDDING_MODEL,
    TOP_K,
    redact_sensitive,
    wrap_untrusted,
)


@dataclass(frozen=True)
class PdfMeta:
    """Validated PDF metadata and redacted 1-based page text."""

    path: Path
    size_bytes: int
    total_pages: int
    text_pages: int
    empty_pages: int
    extracted_pages: list[tuple[int, str]] = field(default_factory=list)
    empty_page_numbers: list[int] = field(default_factory=list)


def inspect_pdf(pdf_path: Path, *, redact_pii: bool = False) -> PdfMeta:
    """Validate file safety caps and extract redacted per-page text with pypdf."""
    if not pdf_path.exists() or not pdf_path.is_file():
        raise ValueError(f"PDF file not found: {pdf_path}")
    if pdf_path.suffix.lower() != ".pdf":
        raise ValueError(f"Expected a .pdf file, got: {pdf_path.name}")

    size_bytes = pdf_path.stat().st_size
    if size_bytes == 0:
        raise ValueError(f"PDF file is empty (0 bytes): {pdf_path.name}")
    if size_bytes > MAX_PDF_SIZE_BYTES:
        mb = size_bytes / (1024 * 1024)
        cap_mb = MAX_PDF_SIZE_BYTES / (1024 * 1024)
        raise ValueError(
            f"PDF exceeds the {cap_mb:.0f} MB MVP limit ({mb:.1f} MB): {pdf_path.name}"
        )

    try:
        reader = PdfReader(str(pdf_path))
    except Exception as exc:
        raise ValueError(f"Failed to read PDF '{pdf_path.name}': {exc}") from exc

    if reader.is_encrypted:
        raise ValueError(
            f"Encrypted PDFs are not supported: {pdf_path.name}. Provide an unencrypted copy."
        )

    total_pages = len(reader.pages)
    if total_pages == 0:
        raise ValueError(f"PDF has 0 pages: {pdf_path.name}")
    if total_pages > MAX_PDF_PAGES:
        raise ValueError(
            f"PDF has {total_pages} pages, exceeding the {MAX_PDF_PAGES}-page limit."
        )

    extracted_pages: list[tuple[int, str]] = []
    empty_page_numbers: list[int] = []
    for index, page in enumerate(reader.pages, start=1):
        try:
            raw_text = page.extract_text() or ""
        except Exception:
            raw_text = ""
        cleaned = redact_sensitive(raw_text, redact_pii=redact_pii)
        extracted_pages.append((index, cleaned))
        if not cleaned.strip():
            empty_page_numbers.append(index)

    empty_pages = len(empty_page_numbers)
    text_pages = total_pages - empty_pages
    return PdfMeta(
        path=pdf_path,
        size_bytes=size_bytes,
        total_pages=total_pages,
        text_pages=text_pages,
        empty_pages=empty_pages,
        extracted_pages=extracted_pages,
        empty_page_numbers=empty_page_numbers,
    )


def chunk_text(
    text: str,
    *,
    chunk_size: int = CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[str]:
    """Split page text into overlapping character chunks while preserving page boundaries."""
    stripped = text.strip()
    if not stripped:
        return []
    if len(stripped) <= chunk_size:
        return [stripped]
    step = max(1, chunk_size - overlap)
    chunks: list[str] = []
    for start in range(0, len(stripped), step):
        chunk = stripped[start : start + chunk_size].strip()
        if chunk:
            chunks.append(chunk)
        if start + chunk_size >= len(stripped):
            break
    return chunks


def format_pages(pages: list[tuple[int, str]]) -> str:
    """Format 1-based extracted pages with explicit [Page N] headers."""
    sections = [
        f"[Page {page_num}]\n{text.strip()}"
        for page_num, text in pages
        if text.strip()
    ]
    return "\n\n".join(sections)


def prepare_direct_input(
    pdf_path: Path,
    prompt: str,
    *,
    size_bytes: int,
) -> tuple[list[dict[str, Any]], str | None]:
    """Build Track A --mode direct payload (inline base64 <= 15 MB, Files API above)."""
    if size_bytes <= INLINE_BASE64_LIMIT_BYTES:
        encoded = base64.b64encode(pdf_path.read_bytes()).decode("ascii")
        payload: list[dict[str, Any]] = [
            {"type": "text", "text": prompt},
            {
                "type": "document",
                "data": encoded,
                "mime_type": "application/pdf",
            },
        ]
        return payload, None

    from google import genai

    with genai.Client() as client:
        uploaded = client.files.upload(file=str(pdf_path))
    payload = [
        {"type": "text", "text": prompt},
        {
            "type": "document",
            "uri": uploaded.uri,
            "mime_type": uploaded.mime_type or "application/pdf",
        },
    ]
    return payload, uploaded.name


def cleanup_uploaded_file(file_name: str) -> None:
    """Delete a temporary Gemini Files API upload (best effort)."""
    from google import genai

    with genai.Client() as client:
        client.files.delete(name=file_name)


def prepare_file_search_tools(
    pdf_path: Path,
    *,
    multimodal: bool = False,
    timeout_seconds: int = 120,
) -> tuple[list[dict[str, Any]], str]:
    """Upload PDF to a managed Gemini File Search Store and return Interactions API tools."""
    from google import genai

    store_config: dict[str, Any] = {
        "display_name": f"digestpdf-{pdf_path.stem[:40]}",
    }
    if multimodal:
        store_config["embedding_model"] = MULTIMODAL_EMBEDDING_MODEL

    with genai.Client() as client:
        store = client.file_search_stores.create(config=store_config)
        operation = client.file_search_stores.upload_to_file_search_store(
            file=str(pdf_path),
            file_search_store_name=store.name,
        )
        deadline = time.monotonic() + timeout_seconds
        while not getattr(operation, "done", False):
            if time.monotonic() >= deadline:
                raise TimeoutError(
                    f"File Search indexing timed out after {timeout_seconds}s for {pdf_path.name}."
                )
            time.sleep(2)
            operation = client.operations.get(operation)

    tools: list[dict[str, Any]] = [
        {
            "type": "file_search",
            "file_search_store_names": [store.name],
            "top_k": TOP_K,
        }
    ]
    return tools, store.name


def prepare_local_context(
    pdf_name: str,
    extracted_pages: list[tuple[int, str]],
    *,
    focus: str = "",
    top_k: int = TOP_K,
) -> str:
    """Build Track B context: full text for short PDFs or lazy FastEmbed+ChromaDB RAG."""
    non_empty = [(p, t) for p, t in extracted_pages if t.strip()]
    if not non_empty:
        raise ValueError(
            "No extractable text found (likely a scanned PDF). "
            "Rerun with --backend gemini --mode direct."
        )

    full_text = format_pages(non_empty)
    if len(full_text) <= LOCAL_FULL_TEXT_CHAR_LIMIT and not focus.strip():
        return wrap_untrusted(pdf_name, full_text)

    # Track B dependencies are lazily imported so core Track A needs no ONNX/ChromaDB.
    import chromadb
    from fastembed import TextEmbedding

    documents: list[str] = []
    metadatas: list[dict[str, Any]] = []
    ids: list[str] = []
    intro_chunk: tuple[int, str] | None = None

    for page_num, text in non_empty:
        for chunk_idx, chunk in enumerate(chunk_text(text)):
            if page_num == 1 and chunk_idx == 0:
                intro_chunk = (page_num, chunk)
            documents.append(chunk)
            metadatas.append({"page": page_num})
            ids.append(f"p{page_num}-c{chunk_idx}")

    embedder = TextEmbedding(model_name="BAAI/bge-small-en-v1.5")
    embeddings = [vec.tolist() for vec in embedder.embed(documents)]

    chroma = chromadb.Client()
    collection = chroma.create_collection(name="digestpdf_temp")
    collection.add(ids=ids, documents=documents, metadatas=metadatas, embeddings=embeddings)

    query_text = focus.strip() or "document overview, main takeaways, key terms, risks, action items"
    query_vec = next(iter(embedder.embed([query_text]))).tolist()
    n_results = min(top_k, len(documents))
    result = collection.query(query_embeddings=[query_vec], n_results=n_results)

    selected: list[tuple[int, str]] = []
    seen: set[tuple[int, str]] = set()
    if intro_chunk is not None:
        selected.append(intro_chunk)
        seen.add(intro_chunk)

    retrieved_docs = result.get("documents", [[]])[0]
    retrieved_metas = result.get("metadatas", [[]])[0]
    for doc, meta in zip(retrieved_docs, retrieved_metas):
        pair = (int(meta["page"]), doc)
        if pair not in seen:
            selected.append(pair)
            seen.add(pair)

    selected.sort(key=lambda item: item[0])
    return wrap_untrusted(pdf_name, format_pages(selected))

