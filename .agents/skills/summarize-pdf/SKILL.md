---
name: summarize-pdf
description: >-
  Summarizes a PDF into a structured, page-cited Markdown and JSON report using
  DigestPDF, checks page-citation validity, and saves output to reports/. Use
  when summarizing papers, lecture notes, reports, or syllabi. Don't use for
  editing PDFs, formatting code, or deploying services.
---
# Summarize PDF Procedure

1. Confirm `.env` exists or `GEMINI_API_KEY` is set (never print the key).
2. Confirm the PDF exists, ends with `.pdf`, and is under 20 MB.
3. Run:
   `python -m digestpdf.cli summarize --pdf <path> --style brief`
   (Optional flags: `--style detailed|bullets`, `--focus "<question>"`, `--mode rag`, `--multimodal`, or `--backend local`.)
4. Open the generated report in `reports/` and verify:
   - `status` is `OK`, `PARTIAL`, or `INSUFFICIENT_EVIDENCE`.
   - Every takeaway is backed by valid page citations within the PDF's actual page count.
5. Present the TL;DR, top takeaways, and any limitations/warnings clearly. Never edit source PDFs.

