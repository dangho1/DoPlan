import { keepSideways } from "@/components/TodoSwipe";
import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { isPhoto, type PendingMedia } from "@/lib/chat/pendingMedia";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";

const SIZE = 84;

/** What will be sent, inside the message field. Tap a picture to write on it. */
export function PendingMediaStrip({
  media,
  disabled,
  onEdit,
  onRemove,
}: {
  media: PendingMedia[];
  disabled: boolean;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useLanguage();
  const { colors, radius } = useTheme();
  const listRef = useRef<ScrollView>(null);
  const shown = useRef(media.length);

  return (
    <ScrollView
      ref={listRef}
      horizontal
      onTouchStart={keepSideways}
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      onContentSizeChange={() => {
        // The picture just picked is last.
        if (media.length > shown.current) listRef.current?.scrollToEnd({ animated: true });
        shown.current = media.length;
      }}
      style={{ borderBottomWidth: 1, borderBottomColor: colors.lineStrong, marginHorizontal: 10 }}
      contentContainerStyle={{ gap: 8, paddingVertical: 10 }}
    >
      {media.map((item, index) => (
        <View key={item.assetId ?? `${item.uri}-${index}`}>
          {isPhoto(item) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("chat.photoToSend", { name: `${index + 1}` })}
              accessibilityHint={t("chat.photoAddText")}
              onPress={() => onEdit(index)}
              disabled={disabled}
            >
              <Image
                source={{ uri: item.uri }}
                contentFit="cover"
                style={{
                  width: SIZE,
                  height: SIZE,
                  borderRadius: radius.md,
                  backgroundColor: colors.surface,
                }}
              />
            </Pressable>
          ) : (
            <View
              style={{
                width: SIZE,
                height: SIZE,
                borderRadius: radius.md,
                backgroundColor: colors.surface,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 4,
              }}
            >
              <Ionicons name="document-attach-outline" size={24} color={colors.primary} />
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {item.name}
              </AppText>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.removeItem", {
              name: isPhoto(item) ? `${t("chat.photo")} ${index + 1}` : item.name,
            })}
            onPress={() => onRemove(index)}
            disabled={disabled}
            hitSlop={6}
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              width: 26,
              height: 26,
              borderRadius: 13,
              backgroundColor: "rgba(0,0,0,0.65)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="close" size={17} color="#FFFFFF" />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}
