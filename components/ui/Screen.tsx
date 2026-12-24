import React, { useRef } from "react";
import { PanResponder, ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/hooks/useTheme";

interface ScreenProps {
  children: React.ReactNode;
  /** Add the top safe-area inset. Headers that draw their own usually want this. */
  topInset?: boolean;
  /** Add the bottom safe-area inset plus breathing room above the tab bar. */
  bottomInset?: boolean;
  /** A swipe sideways anywhere on the page. Sheets on top of it are left alone. */
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function Screen({
  children,
  topInset = true,
  bottomInset = false,
  onSwipeRight,
  onSwipeLeft,
  style,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const page = (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: colors.canvas,
          paddingTop: topInset ? insets.top : 0,
          paddingBottom: bottomInset ? insets.bottom + 16 : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
  if (!onSwipeRight && !onSwipeLeft) return page;
  return (
    <SideSwipe onRight={onSwipeRight} onLeft={onSwipeLeft}>
      {page}
    </SideSwipe>
  );
}

/** Shorter than this and the finger only slipped. */
const SWIPE_DISTANCE = 40;

function SideSwipe({
  children,
  onRight,
  onLeft,
}: {
  children: React.ReactNode;
  onRight?: () => void;
  onLeft?: () => void;
}) {
  // A touch on an open sheet also reaches the page that opened it, but not
  // this gesture, which only knows what is drawn on the page itself.
  const touchOnPage = useRef(false);
  const setTouch = (on: boolean) => () => {
    touchOnPage.current = on;
  };
  const touch = Gesture.Manual()
    .runOnJS(true)
    .onTouchesDown(setTouch(true))
    .onTouchesUp(setTouch(false))
    .onTouchesCancelled(setTouch(false))
    .onFinalize(setTouch(false));

  // Taking over also stops the press on whatever was under the finger, so a
  // swipe never ticks anything off. Up and down stays with the list.
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
      touchOnPage.current &&
      !!(dx > 0 ? onRight : onLeft) &&
      Math.abs(dx) > 16 &&
      Math.abs(dx) > Math.abs(dy) * 2,
    onPanResponderRelease: (_, { dx }) => {
      if (Math.abs(dx) < SWIPE_DISTANCE) return;
      if (dx > 0) onRight?.();
      else onLeft?.();
    },
  });

  return (
    <GestureDetector gesture={touch}>
      <View collapsable={false} style={{ flex: 1 }} {...swipe.panHandlers}>
        {children}
      </View>
    </GestureDetector>
  );
}

interface ScreenScrollProps {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  topInset?: boolean;
  bottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A vertical scroll view that keeps taps working while the keyboard is up. */
export function ScreenScroll({
  children,
  contentContainerStyle,
  topInset = true,
  bottomInset = true,
  style,
}: ScreenScrollProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={[{ flex: 1, backgroundColor: colors.canvas }, style]}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[
        {
          paddingTop: topInset ? insets.top : 0,
          paddingBottom: bottomInset ? insets.bottom + 24 : 0,
        },
        contentContainerStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}
