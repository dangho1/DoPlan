import React from "react";
import {
  KeyboardAvoidingView,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { KeyboardAwareScrollView, useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { translate } from "@/lib/i18n";
import { AppText } from "./AppText";

/** One row of buttons and the space around it. */
const FOOTER_ROOM = 96;

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  doneLabel?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Set false for short, non-form content that must not scroll. */
  scroll?: boolean;
  /** Change it when the content becomes something else, to start at the top. */
  scrollKey?: string;
  /** As tall as a sheet can be, whatever is in it. */
  tall?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Bottom sheet used for every form in the app. It keeps the title and the
 * primary action visible while the keyboard is open, instead of letting the
 * keyboard cover the save button.
 */
export function Sheet({
  visible,
  onClose,
  title,
  doneLabel,
  subtitle,
  children,
  footer,
  scroll = true,
  scrollKey,
  tall = false,
  contentStyle,
}: SheetProps) {
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const typing = useKeyboardState((state) => state.isVisible);
  // The keyboard covers the home indicator, so its room is not needed then.
  const bottomRoom = typing ? spacing.sm : Math.max(insets.bottom, spacing.md);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={translate("common.close")}
          onPress={onClose}
          style={{
            ...StyleSheetAbsolute,
            backgroundColor: colors.surfaceOverlay,
          }}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ maxHeight: "94%" }}
        >
          <View
            style={{
              backgroundColor: colors.canvas,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              paddingBottom: bottomRoom,
              maxHeight: "100%",
              // Keep forms readable on an iPad instead of stretching them the
              // full width of the screen.
              width: "100%",
              maxWidth: 640,
              alignSelf: "center",
            }}
          >
            <View
              style={{
                alignItems: "center",
                paddingTop: spacing.sm,
                paddingBottom: spacing.xs,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: colors.lineStrong,
                }}
              />
            </View>

            {title ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  paddingHorizontal: spacing.lg,
                  paddingTop: spacing.sm,
                  paddingBottom: spacing.sm,
                  gap: spacing.md,
                }}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="headline">{title}</AppText>
                  {subtitle ? (
                    <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                      {subtitle}
                    </AppText>
                  ) : null}
                </View>
                {doneLabel && <KeyboardDone label={doneLabel} />}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={translate("common.close")}
                  onPress={onClose}
                  hitSlop={10}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors.surfaceSunken,
                  }}
                >
                  <Ionicons name="close" size={18} color={colors.inkSecondary} />
                </Pressable>
              </View>
            ) : null}

            {scroll ? (
              <KeyboardAwareScrollView
                key={scrollKey}
                style={{ flexShrink: 1, height: tall ? windowHeight : undefined }}
                disableScrollOnKeyboardHide={!!doneLabel}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                showsVerticalScrollIndicator={false}
                // The footer stands on the keyboard, and the field must be above both. Always
                // the same: changing it on the way scrolls once more.
                bottomOffset={footer ? FOOTER_ROOM : 24}
                contentContainerStyle={[
                  {
                    paddingHorizontal: spacing.lg,
                    paddingBottom: spacing.md,
                  },
                  contentStyle,
                ]}
              >
                {children}
              </KeyboardAwareScrollView>
            ) : (
              <View style={[{ paddingHorizontal: spacing.lg }, contentStyle]}>{children}</View>
            )}

            {footer ? (
              <View
                style={{
                  paddingHorizontal: spacing.lg,
                  paddingTop: spacing.sm,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                  backgroundColor: colors.canvas,
                }}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function KeyboardDone({ label }: { label: string }) {
  const visible = useKeyboardState(state => state.isVisible);
  if (!visible) return null;
  return (
    <Pressable accessibilityRole="button" onPress={Keyboard.dismiss} style={{ padding: 10 }}>
      <AppText variant="label" tone="primary">{label}</AppText>
    </Pressable>
  );
}

const StyleSheetAbsolute = {
  position: "absolute" as const,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
};
