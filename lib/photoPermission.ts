import * as ImagePicker from "expo-image-picker";
import { Alert, Linking } from "react-native";

/**
 * Photo permission prompt with a real escape hatch (DOP-114).
 *
 * The old screens showed “Allow photo access” with no way to get there once the
 * OS had denied it. This asks once, then points at system settings and reports
 * whether the caller may continue.
 */
export async function ensurePhotoPermission(): Promise<boolean> {
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return true;

  if (current.canAskAgain) {
    const requested = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (requested.granted) return true;
  }

  Alert.alert(
    "Photo access is off",
    "Allow DoPlan to open your photos in the system settings, then come back and try again.",
    [
      { text: "Not now", style: "cancel" },
      { text: "Open settings", onPress: () => Linking.openSettings() },
    ],
  );

  return false;
}
