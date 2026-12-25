import { useTheme } from "@/hooks/useTheme";
import type { TextSelection } from "@/lib/chat/composer";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, TextInput, View } from "react-native";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

type ComposerBarProps = {
  inputRef: React.RefObject<TextInput | null>;
  value: string;
  onChangeText: (value: string) => void;
  onSelectionChange: (selection: TextSelection) => void;
  onFocus: () => void;
  /** The colour of the chat. */
  color: string;
  /** What has taken the place of the keyboard. */
  panel: "more" | "emoji" | null;
  onMore: () => void;
  onEmoji: () => void;
  onCamera: () => void;
  onPhoto: () => void;
  onVoice: () => void;
  onThumb: () => void;
  onSend: () => void;
  /** Pictures or files are waiting to be sent. */
  hasMedia: boolean;
  uploading: boolean;
  sending: boolean;
};

/**
 * Everything you can send, in one row. While you write, the text gets the room
 * and the rest moves in under the plus.
 */
export function ComposerBar({
  inputRef,
  value,
  onChangeText,
  onSelectionChange,
  onFocus,
  color,
  panel,
  onMore,
  onEmoji,
  onCamera,
  onPhoto,
  onVoice,
  onThumb,
  onSend,
  hasMedia,
  uploading,
  sending,
}: ComposerBarProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const writing = value.trim().length > 0;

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
      {writing ? null : (
        <>
          {button("camera", t("chat.takePhoto"), onCamera)}
          {button("image", t("chat.sendPhoto"), onPhoto)}
          {button("mic", t("chat.recordVoice"), onVoice)}
        </>
      )}
      <View style={{ flex: 1, marginHorizontal: 4, justifyContent: "flex-end" }}>
        <TextInput
          ref={inputRef}
          value={value}
          onFocus={onFocus}
          onChangeText={onChangeText}
          onSelectionChange={({ nativeEvent }) => onSelectionChange(nativeEvent.selection)}
          accessibilityLabel={t("chat.messagePlaceholder")}
          placeholder={t("chat.composerPlaceholder")}
          placeholderTextColor={colors.inkTertiary}
          multiline
          maxLength={1000}
          style={{
            minHeight: 44,
            maxHeight: 120,
            paddingLeft: 16,
            paddingRight: 42,
            paddingVertical: 11,
            borderRadius: 22,
            backgroundColor: colors.surfaceSunken,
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
      {writing || hasMedia
        ? button(uploading ? "hourglass-outline" : "send", t("chat.sendMessage"), onSend, {
            disabled: sending || uploading,
          })
        : button("thumbs-up", t("chat.sendThumb"), onThumb, { disabled: sending || uploading })}
    </>
  );
}
