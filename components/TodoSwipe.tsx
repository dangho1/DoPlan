import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import React, { useRef } from "react";
import { Keyboard, PanResponder, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

/** Shorter than this and the finger only slipped. */
const SWIPE_DISTANCE = 40;
/** A finger that rests first is choosing text or moving something. */
const REST_MS = 400;

let taken = false;

/**
 * Call when a finger lands on something that itself moves sideways, such as the
 * days of the month. That touch then never brings in the list.
 */
export const keepSideways = () => {
  taken = true;
};

/** A swipe right on any page brings in the whole to-do list, a swipe left takes it away. */
export function TodoSwipe({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { from } = useGlobalSearchParams<{ from?: string }>();
  const onTodos = pathname === "/todos";

  // A touch on an open sheet also reaches the page that opened it, but not
  // this gesture, which only knows what is drawn on the page itself.
  const touchOnPage = useRef(false);
  const startedAt = useRef(0);
  const setTouch = (on: boolean) => () => {
    touchOnPage.current = on;
  };
  const touch = Gesture.Manual()
    .runOnJS(true)
    .onTouchesDown(setTouch(true))
    .onTouchesUp(setTouch(false))
    .onTouchesCancelled(setTouch(false))
    .onFinalize(setTouch(false));

  const mayGo = (dx: number) => (onTodos ? from === "left" && dx < 0 : dx > 0);

  // Taking over also stops the press on whatever was under the finger, so a
  // swipe never ticks anything off. Up and down stays with the page.
  const swipe = PanResponder.create({
    onStartShouldSetPanResponderCapture: () => {
      // Runs before anything on the page hears of the same touch.
      taken = false;
      startedAt.current = Date.now();
      return false;
    },
    onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
      touchOnPage.current &&
      !taken &&
      numberActiveTouches === 1 &&
      mayGo(dx) &&
      Math.abs(dx) > 16 &&
      Math.abs(dx) > Math.abs(dy) * 2 &&
      Date.now() - startedAt.current < REST_MS,
    onPanResponderRelease: (_, { dx }) => {
      if (Math.abs(dx) < SWIPE_DISTANCE || !mayGo(dx)) return;
      if (onTodos) {
        router.back();
        return;
      }
      Keyboard.dismiss();
      router.navigate({ pathname: "/todos", params: { from: "left" } });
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
