import { Colors } from "@/constants/Colors";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Animated,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    type StyleProp,
    type ViewStyle,
} from "react-native";
import {
    PanGestureHandler,
    State,
    type PanGestureHandlerGestureEvent,
} from "react-native-gesture-handler";

import { isCancelled } from "@/lib/calendar/cancelled";
import type { CalendarEvent } from "@/lib/calendar/types";
import { isAllDayEvent, layoutDayEvents } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";

/**
 * Event blocks are laid out at 1px per minute, which makes a 15 minute event a
 * 15px tall touch target — far below the ~44px platform guideline and easy to
 * miss. Short events are floored to this height and given extra hit slop so
 * they can be tapped anywhere near their slot.
 */
const MIN_EVENT_BLOCK_HEIGHT = 30;
/** Below this height there is no room for the second (time) line. */
const COMPACT_EVENT_BLOCK_HEIGHT = 44;
const EVENT_BLOCK_HIT_SLOP = { top: 6, bottom: 6, left: 6, right: 6 };

interface DayTimelineProps {
  colorScheme: "light" | "dark" | null | undefined;
  date: Date | null;
  getEventsForDate: (date: Date) => CalendarEvent[];
  onEventPress: (event: CalendarEvent) => void;
  /** Tapping an empty hour starts a new event at that hour. */
  onSlotPress?: (date: Date, hour: number) => void;
  /** Long-press an event and drag it to move it, snapped to 15 minutes. */
  onEventMove?: (event: CalendarEvent, deltaMinutes: number) => void;
}

const SNAP_MINUTES = 15;
const isOff = (event: CalendarEvent) => !!event.isCancelled || isCancelled(event);
const crossedOut = { textDecorationLine: "line-through" as const };

export function DayTimeline({
  colorScheme,
  date,
  getEventsForDate,
  onEventPress,
  onSlotPress,
  onEventMove,
}: DayTimelineProps) {
  const { t } = useLanguage();
  const [overlayWidth, setOverlayWidth] = useState(0);
  const scrollRef = useRef<ScrollView | null>(null);
  const pixelsPerMinute = 1;
  const timelineHeight = 24 * 60 * pixelsPerMinute;
  const now = new Date();
  const isToday = !!date && date.toDateString() === now.toDateString();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  useEffect(() => {
    // Open the day around "now" (or the morning for other days) instead of
    // forcing a scroll from midnight every time.
    const startHour = isToday ? Math.max(0, now.getHours() - 1) : 7;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: startHour * 60, animated: false });
    }, 0);
    return () => clearTimeout(timer);
  }, [date, isToday, now.getHours()]);

  const laidOutEvents = useMemo(() => {
    const dayEvents = date ? getEventsForDate(date) : [];
    return layoutDayEvents(dayEvents);
  }, [date, getEventsForDate]);

  const allDayEvents = useMemo(() => {
    const dayEvents = date ? getEventsForDate(date) : [];
    return dayEvents.filter((event) => isAllDayEvent(event));
  }, [date, getEventsForDate]);

  return (
    <View style={styles.dayViewContent}>
      {allDayEvents.length > 0 ? (
        <View
          style={[
            styles.allDayContainer,
            { borderColor: Colors[colorScheme ?? "light"].border },
          ]}
        >
          <Text
            style={[
              styles.allDayTitle,
              { color: Colors[colorScheme ?? "light"].textLight },
            ]}
          >
            {t("calendar.allDay")}
          </Text>
          <View style={styles.allDayChipWrap}>
            {allDayEvents.map((event) => (
              <TouchableOpacity
                key={event.id}
                accessibilityRole="button"
                accessibilityLabel={t("calendar.allDayEvent", { name: event.activity_name })}
                style={[
                  styles.allDayChip,
                  {
                    backgroundColor:
                      event.color ?? Colors[colorScheme ?? "light"].tint,
                  },
                ]}
                onPress={() => onEventPress(event)}
              >
                <Text
                  style={[styles.allDayChipText, isOff(event) && crossedOut]}
                  numberOfLines={1}
                >
                  {event.activity_name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      <ScrollView ref={scrollRef} style={styles.dayTimelineScroll}>
        <View style={[styles.dayTimelineContainer, { height: timelineHeight }]}>
          {Array.from({ length: 24 }, (_, i) => {
            const hourString = i.toString().padStart(2, "0") + ":00";

            return (
              <View key={i} style={styles.hourRow}>
                <View style={styles.hourLabelContainer}>
                  <Text
                    style={[
                      styles.hourLabel,
                      { color: Colors[colorScheme ?? "light"].textLight },
                    ]}
                  >
                    {hourString}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("calendar.addAt", { time: hourString })}
                  onPress={() => (date ? onSlotPress?.(date, i) : undefined)}
                  style={[
                    styles.hourContent,
                    { borderColor: Colors[colorScheme ?? "light"].border },
                  ]}
                />
              </View>
            );
          })}

          {isToday ? (
            <View
              pointerEvents="none"
              style={[styles.nowLine, { top: nowMinutes, backgroundColor: Colors[colorScheme ?? "light"].primary }]}
            >
              <View style={[styles.nowDot, { backgroundColor: Colors[colorScheme ?? "light"].primary }]} />
            </View>
          ) : null}

          <View
            pointerEvents="box-none"
            style={styles.dayEventsOverlay}
            onLayout={(event) => {
              setOverlayWidth(event.nativeEvent.layout.width);
            }}
          >
            {laidOutEvents.map((item) => {
              const columnWidthPct = 100 / item.columnCount;
              const leftPct = item.columnIndex * columnWidthPct;
              const eventColumnGap = 6;
              const hasMeasuredOverlayWidth = overlayWidth > 0;
              const columnWidthPx = hasMeasuredOverlayWidth
                ? Math.max(
                    0,
                    (overlayWidth - eventColumnGap * (item.columnCount - 1)) /
                      item.columnCount,
                  )
                : null;
              const leftPx = hasMeasuredOverlayWidth
                ? item.columnIndex * ((columnWidthPx ?? 0) + eventColumnGap)
                : null;

              const blockHeight = Math.max(
                item.durationMinutes * pixelsPerMinute,
                MIN_EVENT_BLOCK_HEIGHT,
              );
              const isCompact = blockHeight < COMPACT_EVENT_BLOCK_HEIGHT;

              const draggable =
                !!onEventMove &&
                !isOff(item.event) &&
                !("isRecurring" in item.event && item.event.isRecurring) &&
                !String(item.event.id).startsWith("recurring-");

              return (
                <TimelineEventBlock
                  key={item.event.id}
                  event={item.event}
                  color={
                    item.event.color ?? Colors[colorScheme ?? "light"].tint
                  }
                  height={blockHeight}
                  top={item.startMinutes * pixelsPerMinute}
                  left={
                    leftPx !== null
                      ? leftPx
                      : (`${leftPct}%` as `${number}%`)
                  }
                  width={
                    columnWidthPx !== null
                      ? columnWidthPx
                      : (`${columnWidthPct}%` as `${number}%`)
                  }
                  isCompact={isCompact}
                  startLabel={item.startTimeStr.substring(0, 5)}
                  endLabel={item.endTimeStr.substring(0, 5)}
                  draggable={draggable}
                  onPress={() => onEventPress(item.event)}
                  onMove={(deltaMinutes) =>
                    onEventMove?.(item.event, deltaMinutes)
                  }
                />
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

interface TimelineEventBlockProps {
  event: CalendarEvent;
  color: string;
  height: number;
  top: number;
  left: number | `${number}%`;
  width: number | `${number}%`;
  isCompact: boolean;
  startLabel: string;
  endLabel: string;
  draggable: boolean;
  onPress: () => void;
  onMove: (deltaMinutes: number) => void;
}

function TimelineEventBlock({
  event,
  color,
  height,
  top,
  left,
  width,
  isCompact,
  startLabel,
  endLabel,
  draggable,
  onPress,
  onMove,
}: TimelineEventBlockProps) {
  const { t } = useLanguage();
  const translateY = useRef(new Animated.Value(0)).current;
  const [dragging, setDragging] = useState(false);

  const handleGesture = Animated.event(
    [{ nativeEvent: { translationY: translateY } }],
    { useNativeDriver: true },
  );

  const settle = (translationY: number) => {
    setDragging(false);
    translateY.setValue(0);

    // 1px per minute in the timeline, snapped to a quarter hour.
    const deltaMinutes =
      Math.round(translationY / SNAP_MINUTES) * SNAP_MINUTES;
    if (deltaMinutes !== 0) onMove(deltaMinutes);
  };

  const blockStyle: StyleProp<ViewStyle> = [
    styles.dayEventBlock,
    isCompact && styles.dayEventBlockCompact,
    {
      backgroundColor: color,
      height,
      top,
      left,
      width,
      opacity: isOff(event) ? 0.5 : 1,
    },
  ];

  const content = (
    <>
      <Text
        style={[
          styles.dayEventName,
          isCompact && styles.dayEventNameCompact,
          isOff(event) && crossedOut,
        ]}
        numberOfLines={1}
      >
        {event.activity_name}
      </Text>
      {isCompact ? null : (
        <Text style={styles.dayEventTime} numberOfLines={1}>
          {isOff(event) ? t("calendar.cancelled") : `${startLabel} - ${endLabel}`}
        </Text>
      )}
    </>
  );

  if (!draggable) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t("calendar.eventLabel", {
          name: event.activity_name,
          start: startLabel,
          end: endLabel,
        })}
        style={blockStyle}
        hitSlop={EVENT_BLOCK_HIT_SLOP}
        onPress={onPress}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return (
    <PanGestureHandler
      activateAfterLongPress={220}
      minDist={2}
      onGestureEvent={(event: PanGestureHandlerGestureEvent) => {
        setDragging(true);
        handleGesture(event);
      }}
      onEnded={(event) => {
        const { translationY } = event.nativeEvent as {
          translationY?: number;
        };
        settle(translationY ?? 0);
      }}
      onHandlerStateChange={(event) => {
        if (event.nativeEvent.state === State.CANCELLED) {
          settle(0);
        }
      }}
    >
      <Animated.View
        style={[
          blockStyle,
          {
            transform: [{ translateY }],
            opacity: dragging ? 0.85 : 1,
            zIndex: dragging ? 10 : 3,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("calendar.eventDragLabel", {
            name: event.activity_name,
            start: startLabel,
            end: endLabel,
          })}
          onPress={onPress}
          style={{ flex: 1 }}
        >
          {content}
        </Pressable>
      </Animated.View>
    </PanGestureHandler>
  );
}

const styles = StyleSheet.create({
  dayViewContent: {
    flex: 1,
    width: "100%",
  },
  dayTimelineScroll: {
    flex: 1,
    width: "100%",
  },
  allDayContainer: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
  },
  allDayTitle: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  allDayChipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  allDayChip: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: "100%",
  },
  allDayChipText: {
    color: "white",
    fontSize: 12,
    fontWeight: "700",
  },
  dayTimelineContainer: {
    position: "relative",
    width: "100%",
    paddingLeft: 0,
    paddingRight: 0,
  },
  hourRow: {
    flexDirection: "row",
    height: 60,
  },
  hourLabelContainer: {
    width: 44,
    position: "absolute",
    left: 4,
    top: 0,
    bottom: 0,
    justifyContent: "flex-start",
    alignItems: "flex-start",
    paddingTop: 2,
    paddingLeft: 8,
  },
  hourLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  hourContent: {
    marginLeft: 0,
    flex: 1,
    borderTopWidth: 1,
  },
  dayEventsOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
  },
  nowLine: {
    position: "absolute",
    left: 44,
    right: 8,
    height: 1.5,
    borderRadius: 1,
    zIndex: 1,
  },
  nowDot: {
    position: "absolute",
    left: -3,
    top: -2,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dayEventBlock: {
    position: "absolute",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.65)",
    overflow: "hidden",
    zIndex: 3,
    elevation: 3,
  },
  dayEventBlockCompact: {
    justifyContent: "center",
    paddingVertical: 2,
  },
  dayEventName: {
    color: "white",
    fontSize: 12,
    fontWeight: "700",
  },
  dayEventNameCompact: {
    fontSize: 11,
  },
  dayEventTime: {
    color: "rgba(255, 255, 255, 0.95)",
    fontSize: 10,
    marginTop: 2,
  },
});
