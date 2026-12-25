import { LineCapStyle, PDFDocument, rgb } from 'pdf-lib';
import { classroomApi } from './classroom';
import {
  ANNOTATION_COLORS,
  formatAnnotationsMarkdown,
  type PdfAnnotation,
  type PdfDocumentAnnotations,
} from './pdfAnnotations';
import type { ReadingFile } from './readingLibrary';
import type { RemotePdf } from './textbooks';

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'document';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function readPdfSourceBytes(entry: ReadingFile | RemotePdf, signal?: AbortSignal): Promise<ArrayBuffer> {
  if ('file' in entry) return entry.file.arrayBuffer();
  return classroomApi.textbookBytes(entry.path, signal ?? new AbortController().signal);
}

export async function downloadOriginalPdf(entry: ReadingFile | RemotePdf): Promise<void> {
  const bytes = await readPdfSourceBytes(entry);
  triggerDownload(new Blob([bytes], { type: 'application/pdf' }), sanitizeFilename(entry.title) + '.pdf');
}

export function downloadMarkdownNotes(title: string, annotations: PdfDocumentAnnotations): void {
  const md = formatAnnotationsMarkdown(title, annotations);
  triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), sanitizeFilename(title) + ' - notes.md');
}

async function createPinBadgePng(doc: PDFDocument, label: string, hexColor: string, strokeHex: string) {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = hexColor;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = strokeHex;
  ctx.stroke();
  ctx.fillStyle = '#192b46';
  ctx.font = '700 22px "DM Sans Variable", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2 + 1);
  return doc.embedPng(canvas.toDataURL('image/png'));
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r/g, '').split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = words[0] ?? '';
    for (let i = 1; i < words.length; i++) {
      const candidate = current + ' ' + words[i];
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

interface SummaryEntry {
  number: number;
  item: PdfAnnotation;
}

async function appendSummaryPages(doc: PDFDocument, title: string, entries: SummaryEntry[], bookmarks: number[]) {
  if (!entries.length && !bookmarks.length) return;
  const width = 595;
  const height = 842;
  const margin = 44;
  const scale = 2.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d')!;
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const maxTextWidth = width - margin * 2 - 22;
  let y = 0;

  const startPage = async (isFirst: boolean) => {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = '#faf9f5';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#be402e';
    ctx.font = '700 9.5px "DM Sans Variable", sans-serif';
    ctx.fillText('BONJOUR SURVIVAL  /  STUDY NOTES', margin, 42);
    ctx.fillStyle = '#192b46';
    ctx.font = '700 20px "Fraunces Variable", Georgia, serif';
    ctx.fillText(isFirst ? title : title + ' (continued)', margin, 70, width - margin * 2);
    ctx.strokeStyle = '#e4e3dc';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(margin, 84);
    ctx.lineTo(width - margin, 84);
    ctx.stroke();
    y = 108;
  };

  const commitPage = async () => {
    const png = await doc.embedPng(canvas.toDataURL('image/png'));
    doc.addPage([width, height]).drawImage(png, { x: 0, y: 0, width, height });
  };

  await startPage(true);

  if (bookmarks.length) {
    ctx.fillStyle = '#536075';
    ctx.font = '600 11px "DM Sans Variable", sans-serif';
    const bmText = 'Bookmarked pages: ' + bookmarks.map(p => 'p. ' + p).join(', ');
    for (const line of wrapCanvasText(ctx, bmText, width - margin * 2)) {
      ctx.fillText(line, margin, y);
      y += 16;
    }
    y += 12;
  }

  for (const { number, item } of entries) {
    if (item.kind === 'ink') continue;
    const color = ANNOTATION_COLORS[item.color];
    const quoteLines = item.kind === 'highlight' && item.quote?.trim()
      ? (ctx.font = 'italic 11px Georgia, serif', wrapCanvasText(ctx, '« ' + item.quote.trim() + ' »', maxTextWidth))
      : [];
    const noteText = item.note?.trim() ?? '';
    const noteLines = noteText
      ? (ctx.font = '400 11px "DM Sans Variable", sans-serif', wrapCanvasText(ctx, noteText, maxTextWidth))
      : [];
    const blockHeight = 22 + quoteLines.length * 15 + (quoteLines.length && noteLines.length ? 6 : 0) + noteLines.length * 15 + 16;

    if (y + blockHeight > height - 42) {
      await commitPage();
      await startPage(false);
    }

    ctx.fillStyle = color.fill;
    ctx.fillRect(margin, y - 9, 4, blockHeight - 16);

    ctx.fillStyle = '#192b46';
    ctx.font = '700 11px "DM Sans Variable", sans-serif';
    const header = `#${number}  ·  Page ${item.page}  ·  ${item.kind === 'note' ? 'Note' : 'Highlight'} (${color.label})`;
    ctx.fillText(header, margin + 14, y);
    y += 18;

    if (quoteLines.length) {
      ctx.fillStyle = '#334155';
      ctx.font = 'italic 11px Georgia, serif';
      for (const line of quoteLines) {
        ctx.fillText(line, margin + 14, y);
        y += 15;
      }
      if (noteLines.length) y += 6;
    }

    if (noteLines.length) {
      ctx.fillStyle = '#192b46';
      ctx.font = '400 11px "DM Sans Variable", sans-serif';
      for (const line of noteLines) {
        ctx.fillText(line, margin + 14, y);
        y += 15;
      }
    }

    y += 16;
  }

  await commitPage();
}

export async function downloadAnnotatedPdf(
  entry: ReadingFile | RemotePdf,
  annotations: PdfDocumentAnnotations,
): Promise<void> {
  const bytes = await readPdfSourceBytes(entry);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  const sorted = [...annotations.items].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
  const summaryEntries: SummaryEntry[] = [];
  let noteCounter = 0;

  for (const item of sorted) {
    const page = pages[item.page - 1];
    if (!page) continue;
    const box = page.getCropBox() ?? page.getMediaBox();

    if (item.kind === 'highlight') {
      const [r, g, b] = ANNOTATION_COLORS[item.color].rgb;
      for (const rect of item.rects) {
        page.drawRectangle({
          x: box.x + rect.x * box.width,
          y: box.y + (1 - rect.y - rect.h) * box.height,
          width: rect.w * box.width,
          height: rect.h * box.height,
          color: rgb(r, g, b),
          opacity: 0.34,
          borderWidth: 0,
        });
      }
      if (item.note?.trim() || item.quote?.trim()) {
        noteCounter += 1;
        summaryEntries.push({ number: noteCounter, item });
        if (item.note?.trim() && item.rects[0]) {
          const anchor = item.rects[0];
          const badge = await createPinBadgePng(
            doc,
            String(noteCounter),
            ANNOTATION_COLORS[item.color].fill,
            ANNOTATION_COLORS[item.color].stroke,
          );
          const badgeSize = Math.min(20, Math.max(14, box.width * 0.03));
          const bx = Math.min(box.x + box.width - badgeSize, box.x + (anchor.x + anchor.w) * box.width + 2);
          const by = Math.max(box.y, box.y + (1 - anchor.y) * box.height - badgeSize / 2);
          page.drawImage(badge, { x: bx, y: by, width: badgeSize, height: badgeSize });
        }
      }
    } else if (item.kind === 'ink') {
      const [r, g, b] = item.color === 'ink' ? [0.098, 0.169, 0.275] : ANNOTATION_COLORS[item.color].rgb;
      const thickness = Math.max(1.2, item.width * box.width);
      const opacity = item.color === 'ink' ? 0.88 : 0.42;
      for (let i = 0; i < item.points.length - 1; i++) {
        const [x1, y1] = item.points[i];
        const [x2, y2] = item.points[i + 1];
        page.drawLine({
          start: { x: box.x + x1 * box.width, y: box.y + (1 - y1) * box.height },
          end: { x: box.x + x2 * box.width, y: box.y + (1 - y2) * box.height },
          thickness,
          color: rgb(r, g, b),
          opacity,
          lineCap: LineCapStyle.Round,
        });
      }
    } else if (item.kind === 'note') {
      noteCounter += 1;
      summaryEntries.push({ number: noteCounter, item });
      const badge = await createPinBadgePng(
        doc,
        String(noteCounter),
        ANNOTATION_COLORS[item.color].fill,
        ANNOTATION_COLORS[item.color].stroke,
      );
      const badgeSize = Math.min(24, Math.max(17, box.width * 0.036));
      page.drawImage(badge, {
        x: box.x + item.x * box.width - badgeSize / 2,
        y: box.y + (1 - item.y) * box.height - badgeSize / 2,
        width: badgeSize,
        height: badgeSize,
      });
    }
  }

  await appendSummaryPages(doc, entry.title, summaryEntries, annotations.bookmarks);

  const saved = await doc.save();
  triggerDownload(
    new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
    sanitizeFilename(entry.title) + ' (annotated).pdf',
  );
}
