// Builds the site note as a Word (.docx) file in the browser.

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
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

const BRAND = "0E7490";
const GREY = "64748B";
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" };
const CELL_BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };

// Max image box in pixels (docx converts at 96 dpi): ~15 x 9.5 cm, so about
// two photos fit on an A4 page.
const IMG_MAX_W = 560;
const IMG_MAX_H = 360;

// Splits multi-line text into runs with line breaks so newlines survive.
function textRuns(text: string, opts: { bold?: boolean; color?: string; size?: number } = {}) {
  const lines = text.split(/\r?\n/);
  return lines.map(
    (line, i) => new TextRun({ text: line, break: i > 0 ? 1 : undefined, ...opts })
  );
}

function heading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 320, after: 120 },
    children: [new TextRun({ text, bold: true, color: BRAND, size: 28 })],
  });
}

function para(text: string, opts: { color?: string; italics?: boolean } = {}) {
  return new Paragraph({
    spacing: { after: 120 },
    children: text
      ? textRuns(text, { color: opts.color })
      : [new TextRun({ text: "None recorded.", italics: true, color: GREY })],
  });
}

function cell(text: string, opts: { header?: boolean; widthPct: number }) {
  return new TableCell({
    width: { size: opts.widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDERS,
    shading: opts.header ? { type: ShadingType.CLEAR, color: "auto", fill: "E0F2FE" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ children: textRuns(text || "—", { bold: opts.header }) })],
  });
}

function detailsTable(visit: FullVisit) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: detailRows(visit).map(
      ([label, value]) =>
        new TableRow({
          children: [cell(label, { header: true, widthPct: 30 }), cell(value, { widthPct: 70 })],
        })
    ),
  });
}

function actionsTable(visit: FullVisit) {
  const header = new TableRow({
    tableHeader: true,
    children: [
      cell("No.", { header: true, widthPct: 8 }),
      cell("Action", { header: true, widthPct: 56 }),
      cell("Owner", { header: true, widthPct: 20 }),
      cell("Due", { header: true, widthPct: 16 }),
    ],
  });
  const rows = visit.actions.map(
    (a, i) =>
      new TableRow({
        children: [
          cell(String(i + 1), { widthPct: 8 }),
          cell(a.description, { widthPct: 56 }),
          cell(a.owner, { widthPct: 20 }),
          cell(a.due ? formatUkDate(a.due) : "", { widthPct: 16 }),
        ],
      })
  );
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [header, ...rows] });
}

function fitImage(image: ReportImage) {
  const scale = Math.min(IMG_MAX_W / image.width, IMG_MAX_H / image.height, 1);
  return { width: Math.round(image.width * scale), height: Math.round(image.height * scale) };
}

function photoBlocks(visit: FullVisit, images: Map<string, ReportImage>): Paragraph[] {
  if (visit.photos.length === 0) return [para("")];

  return visit.photos.flatMap((photo, index) => {
    const image = images.get(photo.id);
    const blocks: Paragraph[] = [
      new Paragraph({
        keepNext: true,
        spacing: { before: 240, after: 80 },
        children: [new TextRun({ text: photoHeading(photo, index), bold: true })],
      }),
    ];

    blocks.push(
      new Paragraph({
        keepNext: true,
        spacing: { after: 80 },
        children: image
          ? [new ImageRun({ type: "jpg", data: image.jpeg, transformation: fitImage(image) })]
          : [new TextRun({ text: "[Photo could not be included]", italics: true, color: GREY })],
      })
    );

    if (photo.notes) {
      blocks.push(new Paragraph({ spacing: { after: 60 }, children: textRuns(photo.notes) }));
    }
    for (const line of photoDimensionLines(photo)) {
      blocks.push(
        new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: line })] })
      );
    }
    const loc = photoLocation(photo);
    if (loc) {
      blocks.push(
        new Paragraph({ children: [new TextRun({ text: loc, color: GREY, size: 18 })] })
      );
    }
    return blocks;
  });
}

export async function buildDocx(
  visit: FullVisit,
  images: Map<string, ReportImage>
): Promise<Blob> {
  const doc = new Document({
    creator: visit.author_name,
    title: `${reportTitle()} — ${visit.project.project_code}`,
    styles: { default: { document: { run: { font: "Arial", size: 21 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 }, // 2 cm
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${visit.project.project_code} · ${formatUkDate(visit.visit_date)} · Page `,
                    color: GREY,
                    size: 16,
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], color: GREY, size: 16 }),
                  new TextRun({ text: " of ", color: GREY, size: 16 }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], color: GREY, size: 16 }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            spacing: { after: 80 },
            children: [new TextRun({ text: reportTitle(), bold: true, color: BRAND, size: 40 })],
          }),
          new Paragraph({
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `${visit.project.project_code} — ${visit.project.project_name}`,
                color: GREY,
              }),
            ],
          }),
          detailsTable(visit),
          heading("1. Site notes"),
          para(visit.general_notes),
          heading("2. Actions"),
          ...(visit.actions.length ? [actionsTable(visit)] : [para("")]),
          heading(`3. Photo log (${visit.photos.length})`),
          ...photoBlocks(visit, images),
          new Paragraph({
            spacing: { before: 360 },
            children: [new TextRun({ text: generatedLine(), italics: true, color: GREY, size: 16 })],
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}
