// Sends a generated report to the phone's share sheet (Mail, Outlook, Gmail,
// WhatsApp, Files…) so the user can email it to themselves for free. Falls back
// to a normal download where file sharing isn't supported (most desktops).

export function canShareFiles(file: File): boolean {
  return typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });
}

// Must be called directly from a tap: browsers only allow sharing during a
// user gesture, so the file is generated first and shared on a second tap.
export async function shareFile(file: File, title: string): Promise<"shared" | "cancelled" | "downloaded"> {
  if (canShareFiles(file)) {
    try {
      await navigator.share({ files: [file], title, text: title });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Any other failure: fall through to a download so the user still gets the file.
    }
  }
  downloadFile(file);
  return "downloaded";
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
