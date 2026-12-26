import { MAX_IMAGE_CHARS } from "@focusdeck/core";

/**
 * Turns a picked, pasted or dropped image into a data URL small enough to store and sync
 * (the server takes values up to 1 MB): scaled down to fit, re-encoded, smaller steps until it fits.
 */
export async function imageToDataUrl(blob: Blob): Promise<{ src: string; w: number; h: number } | null> {
  if (!blob.type.startsWith("image/")) return null;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image"));
      el.src = url;
    });
    const w0 = img.naturalWidth || 1, h0 = img.naturalHeight || 1;
    const keepAlpha = /png|gif|webp|svg/.test(blob.type);
    for (const max of [1600, 1280, 1024, 800, 600, 420]) {
      const s = Math.min(1, max / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, w, h);
      const tries = keepAlpha ? ["image/webp", "image/png"] : ["image/jpeg"];
      for (const type of tries) {
        const src = canvas.toDataURL(type, 0.84);
        if (src.startsWith(`data:${type}`) && src.length <= MAX_IMAGE_CHARS) return { src, w: w0, h: h0 };
      }
      const jpeg = canvas.toDataURL("image/jpeg", 0.8);
      if (!keepAlpha && jpeg.length <= MAX_IMAGE_CHARS) return { src: jpeg, w: w0, h: h0 };
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
