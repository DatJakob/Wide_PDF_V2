import { PDFDocument, degrees, rgb } from 'pdf-lib';

export type NoteStyle = 'plain' | 'lines' | 'dotted';

export interface WidenPdfOptions {
  style: NoteStyle;
  spacing: number;
  widthMultiplier: number;
}

export interface WidenPdfResult {
  bytes: Uint8Array;
  pageCount: number;
}

export const normalizeRotation = (angle: number): number => ((angle % 360) + 360) % 360;

export const hasPdfMagicBytes = (bytes: Uint8Array): boolean => {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i <= limit - 5; i += 1) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
};

const isMissingContentsError = (err: unknown): boolean => {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('missing contents') || msg.includes('contents');
};

export async function widenPdfBytes(
  inputBytes: Uint8Array,
  options: WidenPdfOptions,
): Promise<WidenPdfResult> {
  if (!hasPdfMagicBytes(inputBytes)) {
    throw new Error('Die Datei ist keine gültige PDF-Datei.');
  }

  const srcDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: true });
  const sourcePages = srcDoc.getPages();

  if (sourcePages.length === 0) {
    throw new Error('Die PDF enthält keine Seiten.');
  }

  const pdfDoc = await PDFDocument.create();

  for (const sourcePage of sourcePages) {
    const mediaBox = sourcePage.getMediaBox();
    const rawCropBox = sourcePage.getCropBox();
    const left = Math.max(mediaBox.x, rawCropBox.x);
    const bottom = Math.max(mediaBox.y, rawCropBox.y);
    const right = Math.min(mediaBox.x + mediaBox.width, rawCropBox.x + rawCropBox.width);
    const top = Math.min(mediaBox.y + mediaBox.height, rawCropBox.y + rawCropBox.height);
    const box =
      right > left && top > bottom
        ? { x: left, y: bottom, width: right - left, height: top - bottom }
        : mediaBox;

    const sourceWidth = box.width;
    const sourceHeight = box.height;
    const rotation = normalizeRotation(sourcePage.getRotation().angle);
    const isQuarterTurn = rotation === 90 || rotation === 270;
    const contentWidth = isQuarterTurn ? sourceHeight : sourceWidth;
    const contentHeight = isQuarterTurn ? sourceWidth : sourceHeight;
    const leftMargin = 25;
    const rightNoteWidth = contentWidth * options.widthMultiplier;
    const page = pdfDoc.addPage([leftMargin + contentWidth + rightNoteWidth, contentHeight]);
    const startX = leftMargin + contentWidth;
    const endX = startX + rightNoteWidth;
    const patternMargin = 8;

    const hasContents = Boolean(sourcePage.node.Contents());
    if (hasContents) {
      let embeddedPage: Awaited<ReturnType<PDFDocument['embedPage']>> | null = null;
      try {
        embeddedPage = await pdfDoc.embedPage(
          sourcePage,
          {
            left: box.x,
            bottom: box.y,
            right: box.x + box.width,
            top: box.y + box.height,
          },
          [1, 0, 0, 1, -box.x, -box.y],
        );
      } catch (err) {
        if (!isMissingContentsError(err)) {
          throw err;
        }
      }

      if (embeddedPage) {
        if (rotation === 90) {
          page.drawPage(embeddedPage, {
            x: leftMargin,
            y: sourceWidth,
            width: sourceWidth,
            height: sourceHeight,
            rotate: degrees(270),
          });
        } else if (rotation === 180) {
          page.drawPage(embeddedPage, {
            x: leftMargin + sourceWidth,
            y: sourceHeight,
            width: sourceWidth,
            height: sourceHeight,
            rotate: degrees(180),
          });
        } else if (rotation === 270) {
          page.drawPage(embeddedPage, {
            x: leftMargin + sourceHeight,
            y: 0,
            width: sourceWidth,
            height: sourceHeight,
            rotate: degrees(90),
          });
        } else {
          page.drawPage(embeddedPage, {
            x: leftMargin,
            y: 0,
            width: sourceWidth,
            height: sourceHeight,
          });
        }
      }
    }

    if (options.style === 'lines') {
      for (let y = contentHeight - 25; y > 25; y -= options.spacing) {
        page.drawLine({
          start: { x: startX + patternMargin, y },
          end: { x: endX - patternMargin, y },
          thickness: 0.5,
          color: rgb(0.85, 0.85, 0.85),
        });
      }
    } else if (options.style === 'dotted') {
      for (let y = contentHeight - 25; y > 25; y -= options.spacing) {
        for (let x = startX + patternMargin; x < endX - patternMargin; x += options.spacing) {
          page.drawCircle({
            x,
            y,
            size: 0.5,
            color: rgb(0.7, 0.7, 0.7),
          });
        }
      }
    }

    page.drawLine({
      start: { x: leftMargin, y: 0 },
      end: { x: leftMargin, y: contentHeight },
      thickness: 1,
      color: rgb(0.7, 0.7, 0.7),
    });

    page.drawLine({
      start: { x: startX, y: 0 },
      end: { x: startX, y: contentHeight },
      thickness: 1,
      color: rgb(0.7, 0.7, 0.7),
    });
  }

  const bytes = await pdfDoc.save();
  return {
    bytes,
    pageCount: sourcePages.length,
  };
}
