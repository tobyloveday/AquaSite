// Shrinks photos on the phone before upload so storage goes much further:
// longest edge 2,500 px, high-quality JPEG (typically 0.5–0.8 MB instead of
// 3–5 MB). Sharp on screen and printed up to about A4.
//
// Time and location are saved separately with the photo, so losing the
// camera's built-in metadata in the re-encode doesn't matter. If the browser
// can't read the image (e.g. some HEIC files), the original is uploaded.

export const MAX_PHOTO_EDGE = 2500;
const JPEG_QUALITY = 0.85;
// Already small enough: upload as-is rather than re-encode.
const KEEP_IF_UNDER_BYTES = 900 * 1024;

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // Applies the camera's rotation flag so portrait photos stay upright.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      /* fall back to an <img>, which also honours rotation in current browsers */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    // The decoded image stays usable after the URL is revoked.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function compressPhoto(file: File): Promise<File> {
  try {
    const image = await decode(file);
    try {
      const longest = Math.max(image.width, image.height);
      const isJpeg = file.type === "image/jpeg";
      if (longest <= MAX_PHOTO_EDGE && isJpeg && file.size <= KEEP_IF_UNDER_BYTES) return file;

      const scale = Math.min(1, MAX_PHOTO_EDGE / longest);
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.fillStyle = "#ffffff"; // PNG transparency becomes white, not black
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image.source, 0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
      // Keep the original if re-encoding somehow made it bigger.
      if (!blob || (blob.size >= file.size && isJpeg)) return file;

      const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
      return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
    } finally {
      image.close();
    }
  } catch {
    return file;
  }
}
