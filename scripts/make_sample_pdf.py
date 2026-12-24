"""Zero-dependency pure-Python generator for simple text PDFs and sample_data/sample.pdf."""

from __future__ import annotations

from pathlib import Path


def _escape_pdf_text(text: str) -> str:
    """Escape characters that have special meaning inside PDF literal strings."""
    return (
        text.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
        .encode("latin-1", errors="replace")
        .decode("latin-1")
    )


def write_simple_pdf(output_path: Path, pages: list[list[str]]) -> Path:
    """Write a valid PDF 1.4 file with one Helvetica text stream per page."""
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Object layout:
    # 1: Catalog, 2: Pages, 3: Font (Helvetica), then (Page, Content) pairs starting at 4.
    objects: dict[int, bytes] = {}
    objects[1] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objects[3] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"

    kids_refs: list[str] = []
    next_id = 4
    for lines in pages:
        page_id = next_id
        content_id = next_id + 1
        next_id += 2
        kids_refs.append(f"{page_id} 0 R")

        commands = ["BT", "/F1 12 Tf", "50 750 Td", "16 TL"]
        for line in lines:
            if line == "":
                commands.append("T*")
            else:
                commands.append(f"({_escape_pdf_text(line)}) Tj T*")
        commands.append("ET")
        stream_data = "\n".join(commands).encode("latin-1")

        objects[content_id] = (
            f"<< /Length {len(stream_data)} >>\nstream\n".encode("ascii")
            + stream_data
            + b"\nendstream"
        )
        objects[page_id] = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>"
        ).encode("ascii")

    objects[2] = f"<< /Type /Pages /Kids [{' '.join(kids_refs)}] /Count {len(kids_refs)} >>".encode(
        "ascii"
    )

    total_objects = next_id - 1
    chunks: list[bytes] = [b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"]
    offsets: list[int] = [0]
    for obj_id in range(1, total_objects + 1):
        offsets.append(sum(len(c) for c in chunks))
        chunks.append(f"{obj_id} 0 obj\n".encode("ascii") + objects[obj_id] + b"\nendobj\n")

    xref_offset = sum(len(c) for c in chunks)
    xref_lines = [f"xref\n0 {total_objects + 1}\n", "0000000000 65535 f \n"]
    for obj_id in range(1, total_objects + 1):
        xref_lines.append(f"{offsets[obj_id]:010d} 00000 n \n")
    trailer = (
        f"trailer\n<< /Size {total_objects + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n"
    )
    chunks.append("".join(xref_lines).encode("ascii"))
    chunks.append(trailer.encode("ascii"))

    output_path.write_bytes(b"".join(chunks))
    return output_path


def make_sample_pdf(output_path: Path = Path("sample_data/sample.pdf")) -> Path:
    """Create the clean 3-page demo PDF referenced throughout the README and tests."""
    pages = [
        [
            "DigestPDF Demo Brief: Campus Energy Dashboard",
            "",
            "Page 1 - Project Overview",
            "The Campus Energy Dashboard tracks real-time electricity and solar output",
            "across six academic buildings to help facilities teams cut peak demand.",
            "Target MVP milestone deadline: March 15, 2027 (pilot rollout in Building B).",
            "Sponsor: Sustainability Operations Office (read-only telemetry access only).",
            "Budget ceiling: $18,000 for sensor gateways and cloud alerting credits.",
        ],
        [
            "Page 2 - Key Definitions and API Metric",
            "Peak Load Factor (PLF): Ratio of average load to maximum 15-minute load.",
            "Smart Meter Gateway (SMG): Edge device publishing MQTT readings every 60s.",
            "Telemetry API SLA Metric: 99.5% uptime with p95 ingestion latency under 250 ms.",
            "Data Retention Policy: Raw 1-minute samples retained for 90 days; hourly rollups",
            "retained for 3 years to support semester-over-semester benchmarking.",
        ],
        [
            "Page 3 - Risks and Action Items",
            "Risk 1: Intermittent Wi-Fi in older basements may drop gateway readings.",
            "Mitigation: Buffer up to 24 hours of readings in local flash before retry.",
            "Risk 2: Unlabeled circuit breakers can delay sensor commissioning.",
            "",
            "Action Items:",
            "1. Facilities team to verify Building B breaker maps by February 10, 2027.",
            "2. Engineering team to complete p95 load test under 250 ms by February 28, 2027.",
            "3. Publish pilot readiness report to Sustainability Office by March 8, 2027.",
        ],
    ]
    return write_simple_pdf(output_path, pages)


if __name__ == "__main__":
    path = make_sample_pdf()
    print(f"Generated {path} ({path.stat().st_size} bytes)")

