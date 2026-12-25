import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, Modal, Pressable, View } from "react-native";
import { AppText } from "@/components/ui/AppText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/lib/i18n";
import { saveImage } from "@/lib/saveImage";

/**
 * Full-screen in-app image viewer (DOP-158). Tapping an image used to hand
 * the signed URL to `Linking`, which threw the user into the web browser.
 * Images now open here instead; a tap anywhere closes it.
 */
export function ImageViewer({
  url,
  name,
  type,
  onClose,
}: {
  url: string | null;
  name?: string;
  type?: string | null;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [saving, setSaving] = useState(false);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const saved = !!url && savedUrl === url;

  const save = async () => {
    if (!url || saving || saved) return;
    setSaving(true);
    if (await saveImage(url, type)) setSavedUrl(url);
    setSaving(false);
  };

  return (
    <Modal
      visible={!!url}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.92)",
          alignItems: "center",
          justifyContent: "center",
          paddingTop: (insets?.top ?? 0) + 8,
        }}
      >
        {/* Behind the rest and not around it, so a screen reader finds the buttons. */}
        <Pressable
          accessible={false}
          onPress={onClose}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
        {url ? (
          <View pointerEvents="none" style={{ width: "100%", height: "76%" }}>
            <Image source={{ uri: url }} style={{ flex: 1 }} resizeMode="contain" />
          </View>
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
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving || saved }}
          onPress={save}
          disabled={saving || saved}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            marginTop: 12,
            paddingHorizontal: 20,
            minHeight: 44,
            borderRadius: 22,
            backgroundColor: "rgba(255,255,255,0.18)",
            opacity: pressed || saving ? 0.6 : 1,
          })}
        >
          <Ionicons name={saved ? "checkmark" : "download-outline"} size={20} color="#FFFFFF" />
          <AppText variant="callout" weight="600" style={{ color: "#FFFFFF" }}>
            {t(saved ? "chat.photoSaved" : "chat.savePhoto")}
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("chat.closeImage")}
          onPress={onClose}
          hitSlop={12}
          style={{
            position: "absolute",
            top: (insets?.top ?? 0) + 4,
            right: 16,
          }}
        >
          <Ionicons name="close-circle" size={30} color="rgba(255,255,255,0.85)" />
        </Pressable>
      </View>
    </Modal>
  );
}
