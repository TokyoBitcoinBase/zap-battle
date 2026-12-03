import { contrastRatio, FONTS } from "@/src/battle-theme";
import type { BattlePrintPage } from "@/src/battle-print";

const WIDTH = 595.276;
const HEIGHT = 841.89;
const MARGIN = 34;
const FONT = FONTS.sans.css;

// The preview and PDF share this renderer. Rasterize Japanese text at 216 dpi
// using the browser's fonts, so the download needs no remote font service.
export async function renderBattlePrintPage(page: BattlePrintPage, qrDataUrl?: string): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(WIDTH * 3);
  canvas.height = Math.ceil(HEIGHT * 3);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.scale(3, 3);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const innerWidth = WIDTH - MARGIN * 2;
  const headerHeight = page.displayName ? 80 : 0;
  const addressHeight = page.lightningAddress ? 40 : 0;
  const footerHeight = page.title || page.url || page.color ? (page.title ? 52 : 0) + (page.url ? 48 : 0) + 24 : 0;
  const footerY = HEIGHT - MARGIN - footerHeight;
  const availableHeight = footerY - MARGIN - headerHeight - addressHeight - 12;
  const qrSize = Math.min(innerWidth, availableHeight);
  const qrY = MARGIN + headerHeight + (availableHeight - qrSize) / 2;

  if (page.displayName) {
    drawFittedText(ctx, page.displayName, MARGIN, MARGIN, innerWidth, 72, 30, 3, "#111216", true);
  }
  if (page.qr && qrDataUrl) {
    const image = await loadImage(qrDataUrl);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, (WIDTH - qrSize) / 2, qrY, qrSize, qrSize);
  }
  if (page.lightningAddress) {
    drawFittedText(ctx, page.lightningAddress, MARGIN, footerY - addressHeight - 6, innerWidth, addressHeight, 14, 3, "#111216");
  }
  if (footerHeight) {
    const background = page.color ?? "#ffffff";
    ctx.fillStyle = background;
    ctx.fillRect(MARGIN, footerY, innerWidth, footerHeight);
    const ink = contrastRatio(background, "#000000") >= contrastRatio(background, "#ffffff") ? "#000000" : "#ffffff";
    let y = footerY + 12;
    if (page.title) {
      drawFittedText(ctx, page.title, MARGIN + 16, y, innerWidth - 32, 48, 21, 3, ink, true);
      y += 52;
    }
    if (page.url) drawFittedText(ctx, page.url, MARGIN + 16, y, innerWidth - 32, 48, 12, 4, ink);
  }
  return canvas;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("QR image could not be loaded"));
    image.src = src;
  });
}

function drawFittedText(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  width: number, height: number, initialSize: number, maxLines: number, color: string, bold = false
) {
  let size = initialSize;
  let lines: string[];
  do {
    ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
    lines = wrapText(ctx, text.replace(/\s+/g, " "), width);
    if (lines.length <= maxLines && lines.length * size * 1.25 <= height) break;
    size -= 0.5;
  } while (size > 4);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lineHeight = size * 1.25;
  const top = y + (height - lines.length * lineHeight) / 2;
  lines.forEach((line, index) => ctx.fillText(line, x + width / 2, top + lineHeight * (index + 0.5)));
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const char of text) {
    if (current && ctx.measureText(current + char).width > width) {
      lines.push(current);
      current = char;
    } else current += char;
  }
  if (current) lines.push(current);
  return lines;
}

export async function downloadBattlePrintPdf(canvases: HTMLCanvasElement[], filename: string, title: string): Promise<void> {
  const { PDFDocument } = await import("pdf-lib");
  const document = await PDFDocument.create();
  document.setTitle(title);
  document.setCreator("Zap Battle");
  for (const canvas of canvases) {
    const image = await document.embedPng(canvas.toDataURL("image/png"));
    document.addPage([WIDTH, HEIGHT]).drawImage(image, { x: 0, y: 0, width: WIDTH, height: HEIGHT });
  }
  const bytes = await document.save();
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  // Allow browsers time to consume the download before releasing its backing data.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
