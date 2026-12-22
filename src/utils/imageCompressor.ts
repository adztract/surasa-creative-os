import type { ProofMimeType } from "../types";
import { MAX_FIRESTORE_PROOF_BYTES, validateProofFileMeta } from "./preflightQa";

export const MAX_INPUT_IMAGE_BYTES = 1024 * 1024;
export const MAX_CANVAS_DIMENSION = 2048;
const MAX_DECODED_PIXELS = 24_000_000;
const RASTER_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
type RasterType = (typeof RASTER_TYPES)[number];

export interface CompressedImageResult {
  fileName: string;
  mimeType: ProofMimeType;
  sizeBytes: number;
  contentBase64: string;
  dataUrl: string;
}

function isRasterType(value: string): value is RasterType {
  return RASTER_TYPES.some(type => type === value);
}

function signatureMatches(header: Uint8Array, mime: RasterType): boolean {
  if (mime === "image/png") {
    return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => header[index] === value);
  }
  if (mime === "image/jpeg") {
    return header[0] === 255 && header[1] === 216 && header[2] === 255;
  }
  return String.fromCharCode(...header.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...header.slice(8, 12)) === "WEBP";
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result) : reject(new Error("Unable to read the prepared image."));
    reader.onerror = () => reject(new Error("Unable to read the prepared image."));
    reader.readAsDataURL(blob);
  });
}

async function prepareImage(blob: Blob, originalName: string): Promise<CompressedImageResult> {
  const mimeType = blob.type;
  if (!isRasterType(mimeType)) throw new Error("Unsupported preview image format.");
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.slice("image/".length);
  const baseName = originalName.trim().replace(/\.[^.]*$/, "").replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 150);
  const fileName = (baseName || "image-preview") + "." + extension;
  const headerBytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const meta = validateProofFileMeta({ fileName, mimeType, sizeBytes: blob.size, headerBytes });
  if (!meta.ok) throw new Error(meta.error);
  const dataUrl = await toDataUrl(blob);
  const contentBase64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  if (!contentBase64 || contentBase64.length > 420000) {
    throw new Error("The prepared preview exceeds the image storage limit.");
  }
  return { fileName, mimeType, sizeBytes: blob.size, contentBase64, dataUrl };
}

export async function compressAndValidateImageFile(file: File, maxInputBytes = MAX_INPUT_IMAGE_BYTES): Promise<CompressedImageResult> {
  if (!Number.isFinite(file.size) || file.size < 1) throw new Error("Select a nonempty image file.");
  if (file.size > maxInputBytes) throw new Error(`Choose an image of ${maxInputBytes / (1024 * 1024)} MiB or less.`);
  const mime = file.type.trim().toLowerCase();
  if (!isRasterType(mime)) throw new Error("Choose a PNG, JPEG, or WEBP image.");

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!signatureMatches(header, mime)) throw new Error("The file does not match its image format.");

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Unable to decode this image."));
      image.src = objectUrl;
    });
    const originalWidth = img.naturalWidth;
    const originalHeight = img.naturalHeight;
    if (!originalWidth || !originalHeight || originalWidth * originalHeight > MAX_DECODED_PIXELS) {
      throw new Error("The image dimensions are too large for an in-app preview.");
    }
    if (file.size <= MAX_FIRESTORE_PROOF_BYTES) {
      const safeInput = mime === file.type ? file : new Blob([file], { type: mime });
      return await prepareImage(safeInput, file.name);
    }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the image preview.");
    const outputMime = mime === "image/jpeg" ? "image/jpeg" : "image/webp";
    let scale = Math.min(1, MAX_CANVAS_DIMENSION / Math.max(originalWidth, originalHeight));
    for (let attempt = 0; attempt < 8; attempt++, scale *= 0.82) {
      canvas.width = Math.max(1, Math.round(originalWidth * scale));
      canvas.height = Math.max(1, Math.round(originalHeight * scale));
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.92, 0.84, 0.75, 0.64, 0.52]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, outputMime, quality));
        if (blob && blob.size > 0 && blob.size <= MAX_FIRESTORE_PROOF_BYTES) {
          return await prepareImage(blob, file.name);
        }
        if (blob?.type === "image/png") break; // Browser fallback for unsupported WebP encoding.
      }
    }
    throw new Error("Unable to prepare a preview within the 300 KB storage limit.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

