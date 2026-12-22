import { compressAndValidateImageFile, type CompressedImageResult } from "../utils/imageCompressor";
import { MAX_FINAL_IMAGES, MAX_PDF_BYTES, previewPages } from "./model";

export type ArtworkPreview = CompressedImageResult & {
  pdf?: { original: File; page: number; pageCount: number };
};

export function decodeAttachment(attachment: { data: string; mimeType: string; name: string }) {
  // Avoid constructing an intermediate array of millions of one-character strings.
  const data = atob(attachment.data);
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
  return new File([bytes], attachment.name, { type: attachment.mimeType });
}

export function pdfDescription(files: ArtworkPreview[]) {
  const groups = new Map<File, { count: number; pages: number[] }>();
  for (const { pdf } of files) {
    if (!pdf) continue;
    const record = groups.get(pdf.original) ?? { count: pdf.pageCount, pages: [] as number[] };
    record.pages.push(pdf.page);
    groups.set(pdf.original, record);
  }
  return Array.from(groups, ([file, record]) =>
    `PDF · ${file.name.slice(0, 170)} · Preview pages ${record.pages.join(", ")} of ${record.count}`
  ).join("\n");
}

export async function pdfPreviews(file: File, budget: number, selected?: number): Promise<ArtworkPreview[]> {
  if (file.size < 5 || file.size > MAX_PDF_BYTES) throw new Error("Choose a PDF up to 20 MB.");
  if (await file.slice(0, 5).text() !== "%PDF-") throw new Error("Choose a valid PDF file.");
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const job = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    maxImageSize: 32_000_000,
    useWasm: false,
    useSystemFonts: true,
    enableXfa: false,
  });
  const results: ArtworkPreview[] = [];
  const deadline = window.setTimeout(() => { void job.destroy().catch(() => {}); }, 90_000);
  try {
    const documentPdf = await job.promise;
    const count = documentPdf.numPages;
    const pages = selected == null ? previewPages(count, budget) : [selected];
    for (const pageNo of pages) {
      if (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > count) throw new Error("Invalid page number.");
      const page = await documentPdf.getPage(pageNo);
      const canvas = document.createElement("canvas");
      try {
        const size = page.getViewport({ scale: 1 });
        const longest = Math.max(size.width, size.height);
        if (!Number.isFinite(longest) || longest <= 0) throw new Error("Invalid page size.");
        const viewport = page.getViewport({ scale: 1600 / longest });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        await page.render({ canvas, viewport, background: "white", annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not create preview.")), "image/jpeg", 0.9);
        });
        const base = file.name.replace(/\.pdf$/i, "").slice(0, 125);
        const image = new File([blob], `${base}-page-${pageNo}.jpg`, { type: blob.type });
        const preview = await compressAndValidateImageFile(image, MAX_PDF_BYTES);
        results.push({ ...preview, pdf: { original: file, page: pageNo, pageCount: count } });
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
    return results;
  } catch (failure) {
    if (failure instanceof Error && failure.name === "PasswordException") {
      throw new Error("This PDF needs a password. Use an unlocked copy to prepare previews.");
    }
    throw new Error("This PDF could not be previewed. Try a smaller PDF or export the artwork as images.");
  } finally {
    window.clearTimeout(deadline);
    await job.destroy().catch(() => {});
  }
}

export async function prepareArtwork(files: File[], slots = MAX_FINAL_IMAGES): Promise<ArtworkPreview[]> {
  if (files.length > slots) throw new Error("Remove a preview before adding another file.");
  const isPdf = (file: File) => file.type === "application/pdf" || (!file.type && /\.pdf$/i.test(file.name));
  let pdfCount = files.filter(isPdf).length;
  let available = slots - (files.length - pdfCount);
  const output: ArtworkPreview[] = [];
  for (const file of files) {
    if (isPdf(file)) {
      const previews = await pdfPreviews(file, Math.ceil(available / pdfCount));
      output.push(...previews);
      available -= previews.length;
      pdfCount--;
    } else {
      output.push(await compressAndValidateImageFile(file, MAX_PDF_BYTES));
    }
  }
  return output;
}
