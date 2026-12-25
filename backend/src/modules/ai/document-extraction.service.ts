import { Injectable } from '@nestjs/common';

/**
 * Milestone 14 §5.2 step 6 — real text extraction for the three accepted
 * source formats (`.pdf`, `.docx`, `.txt` — brief §5.1). No OCR / scanned-
 * image handling is attempted (out of scope; a scanned PDF simply yields
 * little or no text, which `BlueprintDiscoveryProcessor` then reports as a
 * failed/low-content extraction rather than inventing content).
 */
@Injectable()
export class DocumentExtractionService {
  async extractText(fileName: string, buffer: Buffer): Promise<string> {
    const ext = fileName.toLowerCase().slice(fileName.lastIndexOf('.'));
    if (ext === '.txt') {
      return buffer.toString('utf-8');
    }
    if (ext === '.pdf') {
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: buffer });
      try {
        const result = await parser.getText();
        return result.text;
      } finally {
        await parser.destroy();
      }
    }
    if (ext === '.docx') {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ buffer });
      return result.value;
    }
    throw new Error(`Unsupported source document extension "${ext}".`);
  }
}
