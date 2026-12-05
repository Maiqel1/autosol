import { fileTypeFromBuffer } from "file-type";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, type MediaKind } from "@study/shared";

export const SNIFF_BYTES = 64 * 1024;

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"]);

const VIDEO_MIMES = new Set([
  "video/mp4",
  "video/mpeg",
  "video/quicktime",
  "video/x-msvideo",
  "video/x-flv",
  "video/webm",
  "video/x-ms-wmv",
  "video/3gpp",
]);

const MIME_ALIASES: Record<string, string> = {
  "video/mov": "video/quicktime",
  "video/avi": "video/x-msvideo",
  "video/wmv": "video/x-ms-wmv",
  "video/x-ms-asf": "video/x-ms-wmv",
  "video/mpg": "video/mpeg",
  "image/jpg": "image/jpeg",
};

export interface ValidatedMedia {
  kind: MediaKind;
  mimeType: string;
}

export class MediaValidationError extends Error {}

export async function validateMedia(head: Uint8Array, filename: string, size: number): Promise<ValidatedMedia> {
  const detected = await fileTypeFromBuffer(head);
  if (!detected) throw new MediaValidationError(`${filename}: could not recognise the file type`);
  const mimeType = MIME_ALIASES[detected.mime] ?? detected.mime;

  if (IMAGE_MIMES.has(mimeType)) {
    if (size > MAX_IMAGE_BYTES) throw new MediaValidationError(`${filename}: images must be 20 MB or smaller`);
    return { kind: "image", mimeType };
  }
  if (VIDEO_MIMES.has(mimeType)) {
    if (size > MAX_VIDEO_BYTES) throw new MediaValidationError(`${filename}: videos must be 500 MB or smaller`);
    return { kind: "video", mimeType };
  }
  throw new MediaValidationError(
    `${filename}: ${detected.mime} is not supported. Use PNG, JPEG, WEBP, HEIC images or MP4, MOV, WEBM, MPEG, AVI, FLV, WMV, 3GP videos.`,
  );
}
