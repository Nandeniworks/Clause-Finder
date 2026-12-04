import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import mammoth from 'mammoth';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

async function sha256Hex(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function splitTextIntoEstimatedPages(rawText, linesPerPage = 42) {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    const chunk = lines.slice(i, i + linesPerPage).join('\n').trim();
    if (chunk) {
      pages.push({ page: pages.length + 1, text: chunk });
    }
  }
  return pages.length ? pages : [{ page: 1, text: '' }];
}

async function parsePdf(arrayBuffer) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const pages = [];
  let totalChars = 0;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    let text = '';
    for (const item of content.items) {
      text += item.str;
      text += item.hasEOL ? '\n' : ' ';
    }
    const cleaned = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    totalChars += cleaned.replace(/\s+/g, '').length;
    pages.push({ page: pageNum, text: cleaned });
  }

  const avgChars = pdf.numPages > 0 ? totalChars / pdf.numPages : 0;
  const extractionReliable = totalChars >= 30 && avgChars >= 15;

  return {
    pages,
    extractionReliable,
    pageMappingReliable: extractionReliable,
    reliabilityReason: extractionReliable
      ? null
      : 'PDF has little or no extractable text (likely scanned/image PDF; OCR is not supported locally). Marked Needs review.'
  };
}

export async function parseContractFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const sha256 = await sha256Hex(arrayBuffer);
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  let parsed;
  if (ext === 'pdf' || file.type === 'application/pdf') {
    parsed = await parsePdf(arrayBuffer);
  } else if (ext === 'docx') {
    const result = await mammoth.extractRawText({ arrayBuffer });
    const text = (result.value || '').trim();
    const extractionReliable = text.replace(/\s+/g, '').length >= 20;
    parsed = {
      pages: splitTextIntoEstimatedPages(text),
      extractionReliable,
      pageMappingReliable: false,
      reliabilityReason: extractionReliable
        ? 'DOCX has no fixed page breaks; page numbers are estimated. Verify page numbers in the original file.'
        : 'DOCX yielded minimal text. Marked Needs review.'
    };
  } else if (ext === 'txt' || file.type.startsWith('text/')) {
    const text = new TextDecoder('utf-8').decode(arrayBuffer).trim();
    const extractionReliable = text.replace(/\s+/g, '').length >= 20;
    parsed = {
      pages: splitTextIntoEstimatedPages(text),
      extractionReliable,
      pageMappingReliable: false,
      reliabilityReason: extractionReliable
        ? 'Plain text has no fixed page breaks; page numbers are estimated.'
        : 'Text file is empty or too short. Marked Needs review.'
    };
  } else {
    throw new Error('Unsupported file type. Please upload a PDF, DOCX, or TXT file.');
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    fileType: ext.toUpperCase() || file.type || 'FILE',
    sha256,
    originalFile: file, // Preserved untouched in memory
    ...parsed
  };
}
