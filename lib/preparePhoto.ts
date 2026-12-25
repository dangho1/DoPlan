import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { getAssetInfoAsync } from "expo-media-library";

const LONGEST_SIDE = 2048;

/**
 * A copy of one of the phone's pictures, ready to be sent: smaller, readable on
 * every phone, and without the place where it was taken, which the original
 * carries. Null when the picture cannot be read.
 */
export async function preparePhoto(assetId: string): Promise<string | null> {
  try {
    // Fetches the picture from iCloud when it is not on the phone.
    const { localUri, width, height } = await getAssetInfoAsync(assetId);
    if (!localUri) return null;
    const resize =
      Math.max(width, height) <= LONGEST_SIDE
        ? []
        : [{ resize: width > height ? { width: LONGEST_SIDE } : { height: LONGEST_SIDE } }];
    const { uri } = await manipulateAsync(localUri.split("#")[0], resize, {
      compress: 0.7,
      format: SaveFormat.JPEG,
    });
    return uri;
  } catch {
    return null;
  }
}
