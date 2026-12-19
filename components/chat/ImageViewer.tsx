import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Image, Modal, Pressable, View } from "react-native";
import { AppText } from "@/components/ui/AppText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/lib/i18n";

/**
 * Full-screen in-app image viewer (DOP-158). Tapping an image used to hand
 * the signed URL to `Linking`, which threw the user into the web browser.
 * Images now open here instead; a tap anywhere closes it.
 */
export function ImageViewer({
  url,
  name,
  onClose,
}: {
  url: string | null;
  name?: string;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={!!url}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("chat.closeImage")}
        onPress={onClose}
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.92)",
          alignItems: "center",
          justifyContent: "center",
          paddingTop: (insets?.top ?? 0) + 8,
        }}
      >
        {url ? (
          <Image
            source={{ uri: url }}
            style={{ width: "100%", height: "82%" }}
            resizeMode="contain"
          />
        ) : null}
        {name ? (
          <AppText
            variant="caption"
            style={{ color: "rgba(255,255,255,0.7)", marginTop: 8, paddingHorizontal: 24 }}
            numberOfLines={1}
          >
            {name}
          </AppText>
        ) : null}
        <View
          style={{
            position: "absolute",
            top: (insets?.top ?? 0) + 4,
            right: 16,
          }}
        >
          <Ionicons name="close-circle" size={30} color="rgba(255,255,255,0.85)" />
        </View>
      </Pressable>
    </Modal>
  );
}
