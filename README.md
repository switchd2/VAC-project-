# DigestPDF

A simple, read-only, page-cited PDF summarizer built natively for **Google Antigravity IDE**.

Given a PDF and an optional `--focus` question, DigestPDF validates the file safely with `pypdf`, summarizes it via the **Gemini Interactions API** through a transparent 4-node **LangGraph** workflow, verifies page citations deterministically, and saves structured JSON + readable Markdown reports in `reports/`.

---

## Setup (Python 3.13)

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
pip install -e . --no-deps
```

Copy `.env.example` to `.env` and set your key (never commit or print `.env`):

```bash
GEMINI_API_KEY=your_actual_key_here
```

### Optional Track B (Offline Local Embeddings + ChromaDB, No PyTorch)

```bash
pip install -r requirements-local.txt
```

Track B uses `pypdf` + `fastembed==0.10.0` (ONNX CPU) + in-memory `chromadb`, lazily imported only when `--backend local` needs retrieval.

---

## Track A vs Track B

| Track | Flag | How It Works | Best For |
| :--- | :--- | :--- | :--- |
| **Track A (Default)** | `--backend gemini --mode direct` | Native Gemini PDF `document` input (inline base64 <= 15 MB, Files API upload for 15–20 MB; temporary uploads deleted in `finally:`) | Whole-document summaries, scanned PDFs (OCR-free) |
| **Track A (Managed RAG)** | `--backend gemini --mode rag` | Managed Gemini File Search Store (`gemini-embedding-001` default; add `--multimodal` for `gemini-embedding-2`) | Large PDFs or targeted `--focus` Q&A |
| **Track B (Local RAG)** | `--backend local` | `pypdf` extraction + `fastembed` (`BAAI/bge-small-en-v1.5`) + in-memory `chromadb` (full text when <= 12,000 chars and no `--focus`) | Text-based PDFs when keeping retrieval local |

---

## CLI Commands

Generate the 3-page demo PDF (already checked in at `sample_data/sample.pdf`):

```bash
python scripts/make_sample_pdf.py
```

Summarize a PDF (writes `<stem>_<timestamp>_summary.json` and `.md` to `reports/`):

```bash
# Default: Track A direct mode, brief style, gemini-helium
python -m digestpdf.cli summarize --pdf sample_data/sample.pdf --style brief

# Detailed or bullets style
python -m digestpdf.cli summarize --pdf sample_data/sample.pdf --style detailed
python -m digestpdf.cli summarize --pdf sample_data/sample.pdf --style bullets

# Focused Q&A via managed Gemini File Search (add --multimodal for chart-heavy PDFs)
python -m digestpdf.cli summarize --pdf sample_data/sample.pdf --mode rag --focus "What is the p95 ingestion latency SLA?"

# Track B offline local retrieval + PII redaction
python -m digestpdf.cli summarize --pdf sample_data/sample.pdf --backend local --redact-pii
```

Run tests and golden evaluations:

```bash
# Fast offline unit/smoke tests (mocked Gemini client)
python -m pytest

# 10-case golden evaluation suite (offline mock)
python -m digestpdf.cli eval

# Live evaluation against Gemini (uses gemini-3.5-flash-lite by default)
python -m digestpdf.cli eval --live --model gemini-3.5-flash-lite
```

---

## Antigravity Workspace Files

- `AGENTS.md` — Always-on architecture invariants and safety boundaries.
- `GEMINI.md` — Always-on Gemini API rules (Interactions API, active models, structured output).
- `.agents/rules/python-stack.md` — Flat rule file (`trigger: always_on`) for Python 3.13 standards.
- `.agents/skills/summarize-pdf/SKILL.md` — Repeatable `/summarize-pdf` workflow skill.
- `.agents/hooks.json` + `scripts/pre_tool_guard.py` — `PreToolUse` command guard blocking destructive commands and `.env`/key exposure.
  - *Note:* `.agents/hooks.json` invokes `python ../scripts/pre_tool_guard.py` (relative to `.agents/`, per Antigravity's hook CWD contract, using `python` for Windows compatibility). On macOS/Linux without `python` on `PATH`, change `python` to `python3`.
- `.agents/mcp_config.json` — Optional read-only MCP template scoped to `./sample_data`. Leave disabled until Workspace Trust is granted, keep lazy loading enabled, and restrict IDE permissions to individual `mcp(server/tool)` entries rather than `mcp(*)`.

---

## Architecture (4-Node LangGraph)

```text
ingest_node -> prepare_node -> (error? END : summarize_node) -> verify_node -> END
```

1. **`ingest_node`** — Checks `GEMINI_API_KEY`, validates `.pdf` extension, non-empty, <= 20 MB, <= 1,000 pages, unencrypted, and extracts redacted text with `pypdf`.
2. **`prepare_node`** — Builds the injection-hardened prompt (`<untrusted_document>` delimiters) and prepares Track A direct input, Track A File Search tools, or Track B local context.
3. **`summarize_node`** — Calls the Gemini Interactions API with top-level `response_format` (`PdfSummary.model_json_schema()`), retries transient errors (2x backoff) and validation failures (1x), and cleans up temporary Files API uploads in `finally:`.
4. **`verify_node`** — Deterministic non-AI guardrail: strips out-of-range page citations, downgrades uncited/empty `OK` summaries to `INSUFFICIENT_EVIDENCE`, and downgrades partial extraction in local mode to `PARTIAL`.

---

## Acceptance Rubric Checklist

- [x] **Workspace & Rule Hygiene (20 pts):** `AGENTS.md`, `GEMINI.md`, flat `.agents/rules/python-stack.md`, and `.agents/skills/summarize-pdf/SKILL.md` configured with valid YAML frontmatter.
- [x] **Structured Output Reliability (20 pts):** `google-genai` Interactions API + active model IDs (`gemini-helium`, `gemini-3.5-flash-lite`) + strict Pydantic `PdfSummary` via top-level `response_format`.
- [x] **PDF Grounding & Page Citations (20 pts):** Track A (`direct` + `file_search`) and Track B (`pypdf` + `fastembed` + `chromadb`) with 1-based page verification.
- [x] **Bounded Agent & MCP (15 pts):** 4-node LangGraph workflow + optional lazy-loaded read-only `.agents/mcp_config.json` template.
- [x] **Security & Guardrails (15 pts):** `.env` gitignored, secret/PII redaction, `<untrusted_document>` delimiters, `PreToolUse` command guard tested, zero hardcoded keys.
- [x] **Reproducibility & Evals (10 pts):** Pure-Python `sample_data/sample.pdf`, `pytest` smoke suite, and 10-case golden eval suite (offline + `--live`).
