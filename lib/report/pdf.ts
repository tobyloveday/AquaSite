// Builds the site note as a PDF in the browser (A4, mm units).

import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { FullVisit } from "@/lib/site-notes";
import {
  detailRows,
  formatUkDate,
  generatedLine,
  photoDimensionLines,
  photoHeading,
  photoLocation,
  reportTitle,
  type ReportImage,
} from "./common";

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - MARGIN - 6; // leave room for the footer
const BRAND: [number, number, number] = [14, 116, 144];
const GREY: [number, number, number] = [100, 116, 139];
const TEXT: [number, number, number] = [15, 23, 42];

// jsPDF's built-in fonts only cover Latin-1, so map common typographic
// characters to plain equivalents and drop anything else (e.g. emoji).
function latin1(text: string): string {
  return text
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "");
}

type LastTable = { lastAutoTable?: { finalY: number } };

export async function buildPdf(
  visit: FullVisit,
  images: Map<string, ReportImage>
): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setProperties({
    title: latin1(`${reportTitle()} - ${visit.project.project_code}`),
    author: latin1(visit.author_name),
    creator: "AquaSite",
  });

  let y = MARGIN;

  const ensureSpace = (needed: number) => {
    if (y + needed > BOTTOM) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const writeText = (
    text: string,
    opts: { size?: number; bold?: boolean; italic?: boolean; color?: [number, number, number]; gap?: number } = {}
  ) => {
    const size = opts.size ?? 10;
    doc.setFont("helvetica", opts.bold ? "bold" : opts.italic ? "italic" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...(opts.color ?? TEXT));
    const lineH = size * 0.42;
    const lines: string[] = doc.splitTextToSize(latin1(text), CONTENT_W);
    for (const line of lines) {
      ensureSpace(lineH);
      doc.text(line, MARGIN, y + lineH * 0.8);
      y += lineH;
    }
    y += opts.gap ?? 1.5;
  };

  const sectionHeading = (text: string) => {
    ensureSpace(14);
    y += 4;
    writeText(text, { size: 13, bold: true, color: BRAND, gap: 2 });
  };

  const tableY = () => (doc as unknown as LastTable).lastAutoTable?.finalY ?? y;

  // Title
  writeText(reportTitle(), { size: 20, bold: true, color: BRAND, gap: 1 });
  writeText(`${visit.project.project_code} - ${visit.project.project_name}`, {
    color: GREY,
    gap: 4,
  });

  // Details table
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN, bottom: PAGE_H - BOTTOM },
    theme: "grid",
    styles: { fontSize: 9.5, cellPadding: 2, textColor: TEXT, lineColor: [203, 213, 225] },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: "bold", fillColor: [224, 242, 254] },
    },
    body: detailRows(visit).map(([k, v]) => [latin1(k), latin1(v || "-")]),
  });
  y = tableY() + 2;

  // 1. Site notes
  sectionHeading("1. Site notes");
  if (visit.general_notes.trim()) {
    writeText(visit.general_notes);
  } else {
    writeText("None recorded.", { italic: true, color: GREY });
  }

  // 2. Actions
  sectionHeading("2. Actions");
  if (visit.actions.length) {
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN, bottom: PAGE_H - BOTTOM },
      theme: "grid",
      headStyles: { fillColor: [224, 242, 254], textColor: TEXT, fontStyle: "bold" },
      styles: { fontSize: 9.5, cellPadding: 2, textColor: TEXT, lineColor: [203, 213, 225] },
      columnStyles: { 0: { cellWidth: 12 }, 2: { cellWidth: 36 }, 3: { cellWidth: 26 } },
      head: [["No.", "Action", "Owner", "Due"]],
      body: visit.actions.map((a, i) => [
        String(i + 1),
        latin1(a.description),
        latin1(a.owner || "-"),
        a.due ? formatUkDate(a.due) : "-",
      ]),
    });
    y = tableY() + 2;
  } else {
    writeText("None recorded.", { italic: true, color: GREY });
  }

  // 3. Photo log — keep the heading on the same page as the first photo.
  ensureSpace(visit.photos.length ? 14 + 8 + 95 : 14);
  sectionHeading(`3. Photo log (${visit.photos.length})`);
  if (visit.photos.length === 0) {
    writeText("None recorded.", { italic: true, color: GREY });
  }

  visit.photos.forEach((photo, index) => {
    const image = images.get(photo.id);
    // ~2 photos per A4 page.
    const maxImgH = 95;
    let imgW = 0;
    let imgH = 0;
    if (image) {
      const scale = Math.min(CONTENT_W / image.width, maxImgH / image.height);
      imgW = image.width * scale;
      imgH = image.height * scale;
    }

    // Keep the heading with its photo.
    ensureSpace(8 + (image ? imgH : 6));
    y += 3;
    writeText(photoHeading(photo, index), { bold: true, gap: 1.5 });

    if (image) {
      doc.addImage(image.dataUrl, "JPEG", MARGIN, y, imgW, imgH, undefined, "FAST");
      y += imgH + 2;
    } else {
      writeText("[Photo could not be included]", { italic: true, color: GREY });
    }

    if (photo.notes.trim()) writeText(photo.notes);
    for (const line of photoDimensionLines(photo)) writeText(`- ${line}`, { gap: 0.5 });
    const loc = photoLocation(photo);
    if (loc) writeText(loc, { size: 8, color: GREY });
  });

  // Footer on every page; the "generated" line sits just above the last
  // page's footer so it never spills onto a page of its own.
  const pages = doc.getNumberOfPages();
  doc.setPage(pages);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text(latin1(generatedLine()), MARGIN, PAGE_H - MARGIN / 2 - 5);

  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...GREY);
    doc.text(
      latin1(`${visit.project.project_code} · ${formatUkDate(visit.visit_date)} · Page ${i} of ${pages}`),
      PAGE_W / 2,
      PAGE_H - MARGIN / 2,
      { align: "center" }
    );
  }

  return doc.output("blob");
}
