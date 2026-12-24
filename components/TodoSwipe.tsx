import { TodoHint } from "@/components/TodoHint";
import { TodoPage } from "@/components/todos/TodoPage";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { router, usePathname } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Keyboard,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

/** What is left in sight of the page underneath. */
const GAP = 32;
/** Shorter than this and the finger only slipped. */
const SWIPE_DISTANCE = 40;
/** A finger that rests first is choosing text or moving something. */
const REST_MS = 400;
/** Both hear of the same touch at nearly the same time. */
const SAME_TOUCH_MS = 300;
const SLIDE_MS = 220;
/** The pages of the tab bar, where the hint about the swipe is shown. */
const HINT_PAGES = ["/", "/combined-calendar", "/friends", "/profile"];

let taken = false;

/**
 * Call when a finger lands on something that itself moves sideways, such as the
 * days of the month. That touch then never brings in the list.
 */
export const keepSideways = () => {
  taken = true;
};

let bringIn: (() => void) | null = null;

/** Opens the to-do list from the left, the same way as the swipe. */
export const openTodos = () => {
  if (bringIn) bringIn();
  else router.push("/todos");
};

/**
 * A swipe right on any page brings in the whole to-do list, a swipe left takes
 * it away. A strip of the page stays in sight, and a tap on it also goes back.
 */
export function TodoSwipe({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const pathname = usePathname();
  const width = useWindowDimensions().width - GAP;
  const [shown, setShown] = useState(false);
  /** How much of the list is in: 0 is none, 1 is all. */
  const [progress] = useState(() => new Animated.Value(0));

  const slide = useCallback(
    (open: boolean) => {
      Animated.timing(progress, {
        toValue: open ? 1 : 0,
        duration: SLIDE_MS,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !open) setShown(false);
      });
    },
    [progress],
  );
  const close = useCallback(() => {
    Keyboard.dismiss();
    slide(false);
  }, [slide]);

  const open = useCallback(() => {
    Keyboard.dismiss();
    setShown(true);
    slide(true);
  }, [slide]);
  useEffect(() => {
    bringIn = open;
    return () => {
      bringIn = null;
    };
  }, [open]);

  // What the swipe needs to know. The responder itself has to stay the same
  // while a finger is down, or it forgets how far the finger has moved.
  const now = useRef({ shown, width, blocked: false });
  useEffect(() => {
    now.current = {
      shown,
      width,
      // The list is already the page, or the page lies above everything.
      blocked: pathname === "/todos" || pathname === "/paywall",
    };
  }, [shown, width, pathname]);

  // Something else was opened, for instance from a notification.
  useEffect(() => {
    if (now.current.shown) slide(false);
  }, [pathname, slide]);

  useEffect(() => {
    if (!shown) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [shown, close]);

  // A touch on an open sheet also reaches the page that opened it, but not
  // this gesture, which only knows what is drawn on the page itself. It only
  // tells when a finger landed: a page that scrolls cancels it at any moment,
  // sometimes before the swipe has even heard of the touch.
  const landedAt = useRef(0);
  const startedAt = useRef(0);
  const wasShown = useRef(false);
  const began = useRef(false);
  const touch = Gesture.Manual()
    .runOnJS(true)
    .onTouchesDown(() => {
      landedAt.current = Date.now();
    });

  // Taking over also stops the press on whatever was under the finger, so a
  // swipe never ticks anything off. Up and down stays with the page.
  const [swipe] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        // Runs before anything on the page hears of the same touch.
        taken = false;
        startedAt.current = Date.now();
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
        Math.abs(landedAt.current - startedAt.current) < SAME_TOUCH_MS &&
        !taken &&
        numberActiveTouches === 1 &&
        (now.current.shown ? dx < 0 : dx > 0 && !now.current.blocked) &&
        Math.abs(dx) > 16 &&
        Math.abs(dx) > Math.abs(dy) * 2 &&
        Date.now() - startedAt.current < REST_MS,
      onPanResponderGrant: () => {
        wasShown.current = now.current.shown;
        began.current = false;
      },
      // The list follows the finger. It comes in on the first move and not on the
      // grant: a page that is already scrolling may still refuse to let go, and
      // then no release ever follows.
      onPanResponderMove: (_, { dx }) => {
        if (!began.current) {
          began.current = true;
          if (!wasShown.current) {
            Keyboard.dismiss();
            setShown(true);
          }
        }
        const at = (wasShown.current ? 1 : 0) + dx / now.current.width;
        progress.setValue(Math.min(1, Math.max(0, at)));
      },
      onPanResponderRelease: (_, { dx }) => {
        slide(wasShown.current ? dx > -SWIPE_DISTANCE : dx >= SWIPE_DISTANCE);
      },
      onPanResponderTerminate: () => slide(wasShown.current),
    }),
  );

  return (
    <GestureDetector gesture={touch}>
      <View collapsable={false} style={{ flex: 1 }} {...swipe.panHandlers}>
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={shown}
          importantForAccessibility={shown ? "no-hide-descendants" : "auto"}
        >
          {children}
          {HINT_PAGES.includes(pathname) ? <TodoHint onPress={open} /> : null}
        </View>
        {shown ? (
          <View
            style={StyleSheet.absoluteFill}
            accessibilityViewIsModal
            onAccessibilityEscape={close}
          >
            <Animated.View
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceOverlay, opacity: progress }]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.goBack")}
                onPress={close}
                style={{ flex: 1 }}
              />
            </Animated.View>
            <Animated.View
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width,
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-width, 0],
                    }),
                  },
                ],
              }}
            >
              <TodoPage onBack={close} />
            </Animated.View>
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}
