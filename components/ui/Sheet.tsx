import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Keyboard,
  Modal,
  PanResponder,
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
import { closeOverSheet, useOverSheet } from "@/lib/overSheet";
import { AppText } from "./AppText";

/**
 * How long a Sheet takes to slide away. iOS drops a modal that is presented
 * while another one is still being dismissed.
 */
export const SHEET_DISMISS_MS = 600;

/** One row of buttons and the space around it. */
const FOOTER_ROOM = 96;

/** How far a sheet is pulled down before letting go closes it. */
const CLOSE_DISTANCE = 90;
/** A short, quick flick is enough too. */
const CLOSE_SPEED = 0.8;
/** Longer than it takes a sheet to slide away. */
const CLOSED_MS = 500;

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
  /**
   * Also closes when the content is pulled down from its top, and not only the
   * title. Not for forms, where what is written would be lost by mistake.
   */
  pullToClose?: boolean;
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
  pullToClose = false,
  contentStyle,
}: SheetProps) {
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const over = useOverSheet(visible);
  const typing = useKeyboardState((state) => state.isVisible);
  // The keyboard covers the home indicator, so its room is not needed then.
  const bottomRoom = typing ? spacing.sm : Math.max(insets.bottom, spacing.md);

  const [pulled] = useState(() => new Animated.Value(0));
  const now = useRef({ onClose });
  const wasTyping = useRef(false);
  useEffect(() => {
    now.current = { onClose };
  });
  const backTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (visible) pulled.setValue(0);
    return () => clearTimeout(backTimer.current);
  }, [visible, pulled]);

  // The title follows the finger down. Closing is up to whoever shows the
  // sheet, so it comes back if it is still open after that.
  const [pull] = useState(() => {
    const back = () =>
      Animated.spring(pulled, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
    return PanResponder.create({
      // From the first touch: on iOS a sheet is not asked again as the finger moves.
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => dy > 6 && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => pulled.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy < CLOSE_DISTANCE && !(dy > 20 && vy > CLOSE_SPEED)) return back();
        now.current.onClose();
        backTimer.current = setTimeout(back, CLOSED_MS);
      },
      onPanResponderTerminate: back,
    });
  });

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
          <Animated.View
            style={{
              transform: [{ translateY: pulled }],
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
            <View {...pull.panHandlers}>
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
                    hitSlop={12}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: colors.surfaceSunken,
                    }}
                  >
                    <Ionicons name="close" size={24} color={colors.ink} />
                  </Pressable>
                </View>
              ) : null}
            </View>

            {scroll ? (
              <KeyboardAwareScrollView
                key={scrollKey}
                style={{ flexShrink: 1, height: tall ? windowHeight : undefined }}
                disableScrollOnKeyboardHide={!!doneLabel}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                showsVerticalScrollIndicator={false}
                onScrollBeginDrag={() => {
                  wasTyping.current = Keyboard.isVisible();
                }}
                onScrollEndDrag={({ nativeEvent }) => {
                  // Pulling the keyboard away is not pulling the sheet away.
                  if (!pullToClose || wasTyping.current) return;
                  if (nativeEvent.contentOffset.y < -CLOSE_DISTANCE / 2) onClose();
                }}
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
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
      {over ? (
        <Modal
          visible={over.isOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={closeOverSheet}
        >
          {over.node}
        </Modal>
      ) : null}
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
