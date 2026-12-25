import { Directory, File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import { Alert, Linking } from "react-native";
import { translate } from "./i18n";

const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/heic": "heic",
};

/** Puts a picture from a chat among the phone's own. True when it is there. */
export async function saveImage(url: string, type?: string | null): Promise<boolean> {
  // Only asks to add pictures, not to see those already on the phone.
  const { granted } = await MediaLibrary.requestPermissionsAsync(true);
  if (!granted) {
    Alert.alert(translate("chat.photoAccessTitle"), translate("chat.photoSaveBody"), [
      { text: translate("chat.notNow"), style: "cancel" },
      { text: translate("chat.openSettings"), onPress: () => Linking.openSettings() },
    ]);
    return false;
  }

  const folder = new Directory(Paths.cache, "saved-images");
  const file = new File(folder, `doplan-${Date.now()}.${TYPES[type ?? ""] ?? "jpg"}`);
  try {
    folder.create({ intermediates: true, idempotent: true });
    await File.downloadFileAsync(url, file);
    await MediaLibrary.saveToLibraryAsync(file.uri);
    return true;
  } catch {
    Alert.alert(translate("chat.photoSaveFailed"), translate("common.tryAgain"));
    return false;
  } finally {
    if (file.exists) file.delete();
  }
}
