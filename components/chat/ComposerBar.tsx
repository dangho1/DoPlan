import { AppText } from "@/components/ui";
import { useDraftText, type Draft } from "@/hooks/useDraft";
import { useTheme } from "@/hooks/useTheme";
import type { TextSelection } from "@/lib/chat/composer";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, TextInput, View } from "react-native";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

type ComposerBarProps = {
  inputRef: React.RefObject<TextInput | null>;
  draft: Draft;
  onChangeText: (value: string) => void;
  onSelectionChange: (selection: TextSelection) => void;
  onFocus: () => void;
  /** The colour of the chat. */
  color: string;
  /** What can be read on it. */
  onColor: string;
  /** What has taken the place of the keyboard. */
  panel: "more" | "emoji" | "photos" | null;
  onMore: () => void;
  onEmoji: () => void;
  onCamera: () => void;
  onPhoto: () => void;
  onVoice: () => void;
  onThumb: () => void;
  onSend: () => void;
  /** Pictures and files that wait to be sent, and how many they are. */
  media: React.ReactNode;
  mediaCount: number;
  uploading: boolean;
  sending: boolean;
};

/**
 * Everything you can send, in one row. While you write, the text gets the room
 * and the rest moves in under the plus.
 */
export function ComposerBar({
  inputRef,
  draft,
  onChangeText,
  onSelectionChange,
  onFocus,
  color,
  onColor,
  panel,
  onMore,
  onEmoji,
  onCamera,
  onPhoto,
  onVoice,
  onThumb,
  onSend,
  media,
  mediaCount,
  uploading,
  sending,
}: ComposerBarProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const value = useDraftText(draft);
  const writing = value.trim().length > 0;
  const hasMedia = mediaCount > 0;

  const button = (
    icon: IconName,
    label: string,
    onPress: () => void,
    { size = 26, disabled = uploading, expanded }: { size?: number; disabled?: boolean; expanded?: boolean } = {},
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, expanded }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        width: 38,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : pressed ? 0.5 : 1,
      })}
    >
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );

  return (
    <>
      {button(
        panel === "more" ? "close-circle" : "add-circle",
        t(panel === "more" ? "common.close" : "chat.attach"),
        onMore,
        { size: 30, expanded: panel === "more" },
      )}
      {writing || hasMedia ? null : button("camera", t("chat.takePhoto"), onCamera)}
      {writing || (hasMedia && panel === "photos")
        ? null
        : button("image", t("chat.sendPhoto"), onPhoto, { expanded: panel === "photos" })}
      {writing || hasMedia ? null : button("mic", t("chat.recordVoice"), onVoice)}
      <View
        style={{
          flex: 1,
          marginHorizontal: 4,
          justifyContent: "flex-end",
          borderRadius: 22,
          overflow: "hidden",
          backgroundColor: colors.surfaceSunken,
        }}
      >
        {hasMedia ? media : null}
        <TextInput
          ref={inputRef}
          value={value}
          onFocus={onFocus}
          onChangeText={onChangeText}
          onSelectionChange={({ nativeEvent }) => onSelectionChange(nativeEvent.selection)}
          accessibilityLabel={t("chat.messagePlaceholder")}
          placeholder={t(hasMedia ? "chat.captionPlaceholder" : "chat.composerPlaceholder")}
          placeholderTextColor={colors.inkTertiary}
          multiline
          maxLength={1000}
          style={{
            minHeight: 44,
            maxHeight: 120,
            paddingLeft: 16,
            paddingRight: 42,
            paddingVertical: 11,
            color: colors.ink,
            fontSize: 17,
          }}
        />
        <View style={{ position: "absolute", right: 3, bottom: 0 }}>
          {button("happy", t(panel === "emoji" ? "chat.showKeyboard" : "chat.smileys"), onEmoji, {
            disabled: false,
            expanded: panel === "emoji",
          })}
        </View>
      </View>
      {writing || hasMedia ? (
        <View>
          {button(uploading ? "hourglass-outline" : "send", t("chat.sendMessage"), onSend, {
            disabled: sending || uploading,
          })}
          {mediaCount > 1 && !uploading ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: -4,
                right: -2,
                minWidth: 20,
                height: 20,
                paddingHorizontal: 5,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: color,
              }}
            >
              <AppText
                variant="caption"
                weight="700"
                maxFontSizeMultiplier={1}
                style={{ color: onColor }}
              >
                {mediaCount}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : (
        button("thumbs-up", t("chat.sendThumb"), onThumb, { disabled: sending || uploading })
      )}
    </>
  );
}
