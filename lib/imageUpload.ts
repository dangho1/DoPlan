import type { ImagePickerAsset } from "expo-image-picker";

/**
 * Avatar/image upload guardrails (DOP-110).
 *
 * Phone cameras produce 5–15 MB files; uploading them straight to Storage made
 * profile saves slow and could fail after a long wait with no explanation. We
 * cap the size, reject non-image payloads and give the screen a stable reason
 * string it can translate into a plain message.
 */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

export type PreparedImage = {
  bytes: ArrayBuffer;
  contentType: string;
  extension: string;
};

export type ImageUploadErrorReason = "unsupported-type" | "too-large" | "read-failed";

export class ImageUploadError extends Error {
  reason: ImageUploadErrorReason;

  constructor(reason: ImageUploadErrorReason) {
    super(reason);
    this.reason = reason;
  }
}

export function describeImageUploadError(error: unknown): string {
  if (error instanceof ImageUploadError) {
    if (error.reason === "too-large") {
      return "That photo is too large (8 MB max). Try a smaller one, or take a new photo.";
    }
    if (error.reason === "unsupported-type") {
      return "That file type isn't supported. Use a JPEG, PNG or HEIC photo.";
    }
    return "Couldn't read that photo. Try another one.";
  }

  return "Couldn't upload the photo. Please try again.";
}

export async function prepareImageUpload(
  asset: ImagePickerAsset,
): Promise<PreparedImage> {
  const contentType = (asset.mimeType || "image/jpeg").toLowerCase();

  if (!ALLOWED_TYPES.includes(contentType)) {
    throw new ImageUploadError("unsupported-type");
  }

  if (asset.fileSize && asset.fileSize > MAX_IMAGE_BYTES) {
    throw new ImageUploadError("too-large");
  }

  let bytes: ArrayBuffer;
  try {
    const response = await fetch(asset.uri);
    bytes = await response.arrayBuffer();
  } catch {
    throw new ImageUploadError("read-failed");
  }

  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new ImageUploadError("too-large");
  }

  if (bytes.byteLength === 0) {
    throw new ImageUploadError("read-failed");
  }

  const fromName = asset.fileName?.split(".").pop()?.toLowerCase();
  const extension =
    fromName && fromName.length <= 5
      ? fromName
      : contentType === "image/png"
        ? "png"
        : contentType === "image/webp"
          ? "webp"
          : contentType.includes("heic") || contentType.includes("heif")
            ? "heic"
            : "jpg";

  return { bytes, contentType, extension };
}
