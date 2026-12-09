import React, { useEffect, useRef } from "react";
import { ScrollView, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

export const WHEEL_ITEM_HEIGHT = 40;
export const WHEEL_VISIBLE_ITEMS = 5;
export const WHEEL_HEIGHT = WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ITEMS;

/**
 * A snap-to-item scroll wheel. `items` are the display strings; `selected`
 * must equal one of them. Settles to the nearest item when scrolling stops.
 */
export function Wheel({
  items,
  selected,
  onChange,
  label,
}: {
  items: string[];
  selected: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const { colors } = useTheme();
  const ref = useRef<ScrollView | null>(null);

  useEffect(() => {
    const index = items.indexOf(selected);
    if (index >= 0) {
      ref.current?.scrollTo({ y: index * WHEEL_ITEM_HEIGHT, animated: false });
    }
  }, [selected, items]);

  const settle = (offsetY: number) => {
    const index = Math.min(
      Math.max(Math.round(offsetY / WHEEL_ITEM_HEIGHT), 0),
      items.length - 1,
    );
    if (items[index] !== selected) onChange(items[index]);
  };

  return (
    <View style={{ flex: 1 }}>
      <AppText variant="caption" tone="muted" align="center" style={{ marginBottom: 6 }}>
        {label}
      </AppText>
      <View style={{ height: WHEEL_HEIGHT, overflow: "hidden" }}>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: WHEEL_ITEM_HEIGHT * 2,
            left: 0,
            right: 0,
            height: WHEEL_ITEM_HEIGHT,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: colors.primary,
            backgroundColor: colors.surfaceSunken,
          }}
        />
        <ScrollView
          ref={ref}
          showsVerticalScrollIndicator={false}
          snapToInterval={WHEEL_ITEM_HEIGHT}
          decelerationRate="fast"
          bounces={false}
          contentContainerStyle={{ paddingVertical: WHEEL_ITEM_HEIGHT * 2 }}
          onMomentumScrollEnd={(event) => settle(event.nativeEvent.contentOffset.y)}
          onScrollEndDrag={(event) => settle(event.nativeEvent.contentOffset.y)}
        >
          {items.map((item) => {
            const isSelected = item === selected;
            return (
              <View
                key={item}
                style={{
                  height: WHEEL_ITEM_HEIGHT,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <AppText
                  variant={isSelected ? "headline" : "body"}
                  tone={isSelected ? "default" : "muted"}
                  weight={isSelected ? "700" : "400"}
                  numberOfLines={1}
                >
                  {item}
                </AppText>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
