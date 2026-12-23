// Builds the site note as a Word (.docx) file in the browser.

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
} from "docx";
import { BRAND } from "@/lib/brand";
import { noteLines, type FullVisit, type VisitPhoto } from "@/lib/site-notes";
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

const C = BRAND.colours;
const GREY = C.grey;
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "FFFFFF" };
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

// Template "Heading 2": blue, bold, 18pt.
function heading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 360, after: 140 },
    children: [new TextRun({ text, bold: true, color: C.blue, size: 32 })],
  });
}

// Template "Heading 3": dark navy.
function subheading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    keepNext: true,
    spacing: { before: 200, after: 80 },
    children: [new TextRun({ text, bold: true, color: C.navyDark, size: 22 })],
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

// Note text, with "• " lines as real bullet points. Plain lines between
// bullets are grouped into one paragraph.
function noteParas(text: string): Paragraph[] {
  const out: Paragraph[] = [];
  let plain: string[] = [];
  const flush = () => {
    const joined = plain.join("\n").trim();
    if (joined) out.push(para(joined));
    plain = [];
  };
  for (const line of noteLines(text)) {
    if (line.bullet) {
      flush();
      out.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [new TextRun({ text: line.text })],
        })
      );
    } else plain.push(line.text);
  }
  flush();
  return out.length ? out : [para("")];
}

// Template tables: navy header row with white text, light-blue body cells,
// bold label column.
function cell(text: string, opts: { header?: boolean; label?: boolean; widthPct: number }) {
  const fill = opts.header ? C.navy : C.lightBlue;
  return new TableCell({
    width: { size: opts.widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDERS,
    shading: { type: ShadingType.CLEAR, color: "auto", fill },
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: [
      new Paragraph({
        children: textRuns(text || "—", {
          bold: opts.header || opts.label,
          color: opts.header ? "FFFFFF" : C.text,
        }),
      }),
    ],
  });
}

function detailsTable(visit: FullVisit) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: detailRows(visit).map(
      ([label, value]) =>
        new TableRow({
          children: [cell(label, { label: true, widthPct: 30 }), cell(value, { widthPct: 70 })],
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

function photoBlocks(photos: VisitPhoto[], images: Map<string, ReportImage>): Paragraph[] {
  if (photos.length === 0) return [para("")];

  return photos.flatMap((photo, index) => {
    const image = images.get(photo.id);
    const blocks: Paragraph[] = [
      new Paragraph({
        keepNext: true,
        spacing: { before: 240, after: 80 },
        children: [new TextRun({ text: photoHeading(photo, index), bold: true, color: C.navyDark })],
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
    if (photo.kind === "paper" && photo.transcript.trim()) {
      blocks.push(subheading("Typed-up notes"), ...noteParas(photo.transcript));
    }
    for (const line of photoDimensionLines(photo)) {
      blocks.push(
        new Paragraph({
          indent: { left: 360, hanging: 240 },
          children: [new TextRun({ text: "•  ", color: C.orange, bold: true }), new TextRun({ text: line })],
        })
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

function notesBlocks(visit: FullVisit): Paragraph[] {
  const sections = noteSections(visit);
  if (sections.length === 0) return [para("")];
  return sections.flatMap(([title, text]) => [subheading(title), ...noteParas(text)]);
}

function footerText(text: string) {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 20 },
    children: [new TextRun({ text, color: C.navy, size: 16 })],
  });
}

export async function buildDocx(
  visit: FullVisit,
  images: Map<string, ReportImage>
): Promise<Blob> {
  const logo = await loadLogo();
  const logoWidth = 200; // px, about 5.3 cm
  const doc = new Document({
    creator: visit.author_name,
    title: `${reportTitle()} — ${visit.project.project_code}`,
    styles: { default: { document: { run: { font: BRAND.font, size: 20, color: C.text } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 1700, bottom: 1700, left: 1134, right: 1134, header: 500, footer: 400 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: logo
                  ? [
                      new ImageRun({
                        type: "png",
                        data: logo.png,
                        transformation: {
                          width: logoWidth,
                          height: Math.round(logoWidth / BRAND.logoAspect),
                        },
                      }),
                    ]
                  : [new TextRun({ text: BRAND.companyName, bold: true, color: C.navy, size: 28 })],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              ...BRAND.footerLines.map(footerText),
              new Paragraph({
                tabStops: [{ type: TabStopType.RIGHT, position: 9638 }],
                children: [
                  new TextRun({
                    text: `${visit.project.project_code} · ${formatUkDate(visit.visit_date)}`,
                    color: GREY,
                    size: 16,
                  }),
                  new TextRun({ text: "\tPage | ", color: C.navy, size: 18 }),
                  new TextRun({ children: [PageNumber.CURRENT], color: C.navy, size: 18 }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            spacing: { after: 60 },
            children: [new TextRun({ text: reportTitle(), bold: true, color: C.navy, size: 52 })],
          }),
          new Paragraph({
            spacing: { after: 280 },
            children: [
              new TextRun({
                text: `${visit.project.project_code} — ${visit.project.project_name}`,
                color: C.green,
                size: 28,
              }),
            ],
          }),
          detailsTable(visit),
          heading("1   Site notes"),
          ...notesBlocks(visit),
          heading("2   Actions"),
          ...(visit.actions.length ? [actionsTable(visit)] : [para("")]),
          ...imageSections(visit).flatMap((sec) => [
            heading(`${sec.num}   ${sec.title}`),
            ...photoBlocks(sec.photos, images),
          ]),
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
