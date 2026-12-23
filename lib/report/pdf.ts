// Builds the site note as a PDF in the browser (A4, mm units).

import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { noteLines, type FullVisit } from "@/lib/site-notes";
import { BRAND, rgb } from "@/lib/brand";
import {
  detailRows,
  formatUkDate,
  generatedLine,
  loadLogo,
  noteSections,
  photoDimensionLines,
  photoHeading,
  imageSections,
  photoLocation,
  reportTitle,
  type ReportImage,
} from "./common";

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const TOP = 36; // below the logo
const BOTTOM = PAGE_H - 28; // above the company footer
const LOGO_W = 52;

const C = BRAND.colours;
const NAVY = rgb(C.navy);
const NAVY_DARK = rgb(C.navyDark);
const BLUE = rgb(C.blue);
const GREEN = rgb(C.green);
const LIGHT_BLUE = rgb(C.lightBlue);
const ORANGE = rgb(C.orange);
const GREY = rgb(C.grey);
const TEXT = rgb(C.text);

// Poppins from /fonts; falls back to Helvetica if it can't be fetched.
async function loadFonts(doc: jsPDF): Promise<boolean> {
  const files: [string, string][] = [
    ["Poppins-Regular.ttf", "normal"],
    ["Poppins-Bold.ttf", "bold"],
  ];
  try {
    for (const [file, style] of files) {
      const res = await fetch(`/fonts/${file}`);
      if (!res.ok) return false;
      const bytes = new Uint8Array(await res.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      doc.addFileToVFS(file, btoa(binary));
      doc.addFont(file, "Poppins", style);
    }
    return true;
  } catch {
    return false;
  }
}

let unicodeFont = false;

// Built-in fonts only cover Latin-1; Poppins also has Latin Extended and
// typographic punctuation. Anything else (e.g. emoji) is dropped.
function latin1(text: string): string {
  if (unicodeFont) {
    return text.replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\u024F\u2013\u2014\u2018-\u201E\u2022\u2026\u20AC]/g, "");
  }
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
  unicodeFont = await loadFonts(doc);
  const FONT = unicodeFont ? "Poppins" : "helvetica";
  const logo = await loadLogo();
  doc.setProperties({
    title: latin1(`${reportTitle()} - ${visit.project.project_code}`),
    author: latin1(visit.author_name),
    creator: "AquaSite",
  });

  let y = TOP;

  const ensureSpace = (needed: number) => {
    if (y + needed > BOTTOM) {
      doc.addPage();
      y = TOP;
    }
  };

  const writeText = (
    text: string,
    opts: {
      size?: number;
      bold?: boolean;
      italic?: boolean;
      color?: [number, number, number];
      gap?: number;
      indent?: number;
      bullet?: boolean;
    } = {}
  ) => {
    const size = opts.size ?? 9.5;
    // Poppins italic isn't bundled, so "italic" is plain grey text there.
    doc.setFont(FONT, opts.bold ? "bold" : opts.italic && !unicodeFont ? "italic" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...(opts.color ?? TEXT));
    const lineH = size * 0.5;
    const x = MARGIN + (opts.indent ?? 0);
    const lines: string[] = doc.splitTextToSize(latin1(text), CONTENT_W - (opts.indent ?? 0));
    lines.forEach((line, i) => {
      ensureSpace(lineH);
      if (opts.bullet && i === 0) {
        doc.setFillColor(...ORANGE);
        doc.circle(x - 3, y + lineH * 0.55, 0.8, "F");
      }
      doc.text(line, x, y + lineH * 0.8);
      y += lineH;
    });
    y += opts.gap ?? 1.5;
  };

  const sectionHeading = (num: number, text: string) => {
    ensureSpace(16);
    y += 5;
    doc.setFont(FONT, "bold");
    doc.setFontSize(14);
    doc.setTextColor(...BLUE);
    doc.text(String(num), MARGIN, y + 5);
    doc.text(latin1(text), MARGIN + 9, y + 5);
    y += 9;
  };

  const tableStyles = {
    theme: "plain" as const,
    margin: { left: MARGIN, right: MARGIN, top: TOP, bottom: PAGE_H - BOTTOM },
    styles: {
      font: FONT,
      fontSize: 8.5,
      cellPadding: 1.8,
      textColor: TEXT,
      fillColor: LIGHT_BLUE,
      lineColor: [255, 255, 255] as [number, number, number],
      lineWidth: 0.4,
    },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255] as [number, number, number], fontStyle: "bold" as const },
  };

  const tableY = () => (doc as unknown as LastTable).lastAutoTable?.finalY ?? y;

  // Title
  writeText(reportTitle(), { size: 24, bold: true, color: NAVY, gap: 0.5 });
  writeText(`${visit.project.project_code} - ${visit.project.project_name}`, {
    size: 13,
    color: GREEN,
    gap: 5,
  });

  // Details table
  autoTable(doc, {
    ...tableStyles,
    startY: y,
    columnStyles: { 0: { cellWidth: 48, fontStyle: "bold" } },
    body: detailRows(visit).map(([k, v]) => [latin1(k), latin1(v || "-")]),
  });
  y = tableY() + 2;

  // 1 Site notes, under the standard headings
  sectionHeading(1, "Site notes");
  const notes = noteSections(visit);
  if (notes.length === 0) writeText("None recorded.", { italic: true, color: GREY });
  for (const [title, text] of notes) {
    ensureSpace(14);
    y += 1.5;
    writeText(title, { size: 10.5, bold: true, color: NAVY_DARK, gap: 1 });
    const lines = noteLines(text);
    let plain: string[] = [];
    const flush = () => {
      const joined = plain.join("\n").trim();
      if (joined) writeText(joined, { gap: 1.5 });
      plain = [];
    };
    for (const line of lines) {
      if (line.bullet) {
        flush();
        writeText(line.text, { bullet: true, indent: 5, gap: 0.8 });
      } else plain.push(line.text);
    }
    flush();
    y += 1;
  }

  // 2 Actions
  sectionHeading(2, "Actions");
  if (visit.actions.length) {
    autoTable(doc, {
      ...tableStyles,
      startY: y,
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

  // 3 Photo log, then Sketches and Paper notes when there are any. Keep each
  // heading on the same page as its first picture.
  for (const sec of imageSections(visit)) {
    ensureSpace(sec.photos.length ? 16 + 8 + 95 : 16);
    sectionHeading(sec.num, sec.title);
    if (sec.photos.length === 0) {
      writeText("None recorded.", { italic: true, color: GREY });
    }

    sec.photos.forEach((photo, index) => {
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
      writeText(photoHeading(photo, index), { bold: true, color: NAVY_DARK, gap: 1.5 });

      if (image) {
        doc.addImage(image.dataUrl, "JPEG", MARGIN, y, imgW, imgH, undefined, "FAST");
        y += imgH + 2;
      } else {
        writeText("[Photo could not be included]", { italic: true, color: GREY });
      }

      if (photo.notes.trim()) writeText(photo.notes);
      if (photo.kind === "paper" && photo.transcript.trim()) {
        ensureSpace(12);
        y += 1;
        writeText("Typed-up notes", { size: 10.5, bold: true, color: NAVY_DARK, gap: 1 });
        writeText(photo.transcript, { gap: 1.5 });
      }
      for (const line of photoDimensionLines(photo)) writeText(line, { gap: 0.5, indent: 5, bullet: true });
      const loc = photoLocation(photo);
      if (loc) writeText(loc, { size: 8, color: GREY });
    });
  }

  // Logo and company footer on every page; the "generated" line sits just
  // above the last page's footer so it never spills onto a page of its own.
  const pages = doc.getNumberOfPages();
  doc.setPage(pages);
  doc.setFont(FONT, unicodeFont ? "normal" : "italic");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text(latin1(generatedLine()), MARGIN, BOTTOM + 3);

  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (logo) {
      doc.addImage(logo.dataUrl, "PNG", MARGIN - 2, 10, LOGO_W, LOGO_W / BRAND.logoAspect, "logo", "FAST");
    } else {
      doc.setFont(FONT, "bold");
      doc.setFontSize(14);
      doc.setTextColor(...NAVY);
      doc.text(BRAND.companyName, MARGIN, 18);
    }

    doc.setFont(FONT, "normal");
    doc.setFontSize(7);
    doc.setTextColor(...NAVY);
    BRAND.footerLines.forEach((line, n) => {
      doc.text(line, PAGE_W / 2, PAGE_H - 19 + n * 3.6, { align: "center" });
    });
    doc.setFontSize(8);
    doc.text(`Page | ${i}`, PAGE_W - MARGIN, PAGE_H - 8, { align: "right" });
    doc.setTextColor(...GREY);
    doc.setFontSize(7);
    doc.text(
      latin1(`${visit.project.project_code} - ${formatUkDate(visit.visit_date)}`),
      MARGIN,
      PAGE_H - 8
    );
  }

  return doc.output("blob");
}
