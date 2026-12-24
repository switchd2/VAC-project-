import { PDFDocument } from "pdf-lib";
import { MAX_PDF_PAGES, MAX_PDF_SIZE_BYTES } from "./schemas";

export interface PdfInspectionResult {
  totalPages: number;
  sizeBytes: number;
}

/**
 * Safely inspect uploaded PDF bytes without modifying them.
 * Rejects empty files, non-PDF headers, oversized files, encrypted PDFs, and > 1,000 pages.
 */
export async function inspectPdfBytes(bytes: Uint8Array): Promise<PdfInspectionResult> {
  if (bytes.byteLength === 0) {
    throw new Error("The uploaded PDF is empty (0 bytes).");
  }
  if (bytes.byteLength > MAX_PDF_SIZE_BYTES) {
    throw new Error("The PDF exceeds the 20 MB MVP safety cap.");
  }

  // Verify %PDF- header within the first 1024 bytes.
  const headerSlice = Buffer.from(bytes.subarray(0, Math.min(1024, bytes.byteLength))).toString(
    "latin1"
  );
  if (!headerSlice.includes("%PDF-")) {
    throw new Error("The uploaded file does not appear to be a valid PDF.");
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (message.includes("encrypted") || message.includes("password")) {
      throw new Error("Encrypted/password-protected PDFs are not supported.");
    }
    throw new Error("Failed to parse PDF structure. The file may be corrupted.");
  }

  const totalPages = doc.getPageCount();
  if (totalPages <= 0) {
    throw new Error("The PDF contains zero pages.");
  }
  if (totalPages > MAX_PDF_PAGES) {
    throw new Error(`The PDF has ${totalPages} pages, exceeding the ${MAX_PDF_PAGES}-page cap.`);
  }

  return { totalPages, sizeBytes: bytes.byteLength };
}

