"use client";

import { useState } from "react";
import type { FullVisit } from "@/lib/site-notes";
import { Card } from "./fields";

type Format = "docx" | "pdf";

const MIME: Record<Format, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
};

type Props = {
  // Saves any unsaved edits and returns the latest visit from the server.
  prepare: () => Promise<FullVisit | null>;
};

export function ReportPanel({ prepare }: Props) {
  const [busy, setBusy] = useState<Format | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function generate(format: Format) {
    setBusy(format);
    setError(null);
    setNotice(null);
    setFile(null);
    try {
      setProgress("Saving changes…");
      const visit = await prepare();
      if (!visit) {
        setError("Couldn't save your changes, so the report wasn't created. Check your signal and try again.");
        return;
      }

      // Load the report code only when needed, to keep the app quick to open.
      const common = await import("@/lib/report/common");
      const images = await common.loadReportImages(visit.photos, (done, total) =>
        setProgress(`Preparing photos ${done} of ${total}…`)
      );
      setProgress(format === "docx" ? "Building Word report…" : "Building PDF…");

      const blob =
        format === "docx"
          ? await (await import("@/lib/report/docx")).buildDocx(visit, images)
          : await (await import("@/lib/report/pdf")).buildPdf(visit, images);

      const name = `${common.reportFileBase(visit)}.${format}`;
      setFile(new File([blob], name, { type: MIME[format] }));

      const missing = visit.photos.length - images.size;
      if (missing > 0) {
        setNotice(
          `${missing} photo${missing === 1 ? "" : "s"} couldn't be added (format not supported by this browser).`
        );
      }
    } catch (e) {
      console.error(e);
      setError("Something went wrong creating the report. Please try again.");
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function share() {
    if (!file) return;
    const { shareFile } = await import("@/lib/report/share");
    const result = await shareFile(file, file.name);
    if (result === "downloaded") setNotice("Saved to your downloads. Attach it to an email from there.");
  }

  async function download() {
    if (!file) return;
    const { downloadFile } = await import("@/lib/report/share");
    downloadFile(file);
  }

  return (
    <Card title="Site note report">
      <p className="text-sm text-slate-600">
        Creates the report from everything saved above. Unsaved changes are saved first.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => generate("docx")}
          disabled={busy !== null}
          className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:bg-slate-300"
        >
          {busy === "docx" ? "Creating…" : "Create Word report"}
        </button>
        <button
          type="button"
          onClick={() => generate("pdf")}
          disabled={busy !== null}
          className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:bg-slate-300"
        >
          {busy === "pdf" ? "Creating…" : "Create PDF"}
        </button>
      </div>

      {progress && <p className="text-sm text-slate-500">{progress}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {file && (
        <div className="flex flex-col gap-3 rounded-md border border-aqua/40 bg-aqua-light/40 p-3">
          <p className="text-sm">
            <span className="font-medium">{file.name}</span>{" "}
            <span className="text-slate-500">({Math.max(1, Math.round(file.size / 1024))} KB)</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={share}
              className="rounded-md bg-aqua-dark px-4 py-2 font-medium text-white"
            >
              Share / email
            </button>
            <button
              type="button"
              onClick={download}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700"
            >
              Download
            </button>
          </div>
          <p className="text-xs text-slate-500">
            “Share / email” opens your phone’s share menu. Pick Mail, Outlook or Gmail and send it
            to yourself.
          </p>
        </div>
      )}
      {notice && <p className="text-sm text-amber-700">{notice}</p>}
    </Card>
  );
}
