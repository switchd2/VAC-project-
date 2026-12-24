---
trigger: always_on
description: Python 3.13, modular imports, and local RAG standards for DigestPDF.
---
# Python Stack Rules

- Target Python 3.13 with type hints and concise docstrings explaining why each step exists.
- Avoid `dict[str, Any]` inside Pydantic response schemas (model structured fields explicitly).
- Use `pypdf` for PDF inspection and text extraction; keep `fastembed==0.10.0` and `chromadb` lazily imported for Track B only.
- Run `pytest` after editing any file in `src/digestpdf/`.

