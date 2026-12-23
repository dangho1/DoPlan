import { useMemo, useRef } from "react";
import { PanResponder, type View } from "react-native";
import { dayAtPoint, rangeBetween, type OverrideRange } from "@/lib/calendar/overrideRange";
import { formatLocalDateInput } from "@/lib/calendar/utils";

/** How far a finger moves before it is a drag and not a tap. */
const DRAG_START = 8;

interface DayDragOptions {
  year: number;
  monthIndex: number;
  /** Empty cells before the first of the month. */
  leading: number;
  dayCount: number;
  rowHeight: number;
  /** Width of anything to the left of Monday, such as week numbers. */
  inset?: number;
  /** Where the page scrolls, a drag has to start sideways. */
  sidewaysOnly?: boolean;
  /** A finger landed on the days; it may still turn out to be a tap. */
  onTouch?: () => void;
  onStart?: () => void;
  onDrag: (range: OverrideRange) => void;
  onEnd?: () => void;
}

/** Choosing days by dragging across a month grid. Taps go on to the days themselves. */
export function useDayDrag(options: DayDragOptions) {
  const grid = useRef<View>(null);
  const latest = useRef(options);
  latest.current = options;

  const responder = useMemo(() => {
    let box = { x: 0, y: 0, width: 0 };
    let start = "";
    let shown = "";
    const dayAt = (x: number, y: number) => {
      const { year, monthIndex, leading, dayCount, rowHeight, inset = 0 } = latest.current;
      const day = dayAtPoint(
        { x: x - box.x - inset, y: y - box.y },
        { width: box.width - inset, rowHeight, leading, dayCount },
      );
      return formatLocalDateInput(new Date(year, monthIndex, day));
    };
    const end = () => latest.current.onEnd?.();
    return PanResponder.create({
      // Only looks where the grid is.
      onStartShouldSetPanResponderCapture: () => {
        latest.current.onTouch?.();
        grid.current?.measureInWindow((x, y, width) => {
          box = { x, y, width };
        });
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        box.width > 0 &&
        Math.hypot(dx, dy) > DRAG_START &&
        (!latest.current.sidewaysOnly || Math.abs(dx) > Math.abs(dy)),
      onPanResponderGrant: (_, { x0, y0 }) => {
        start = dayAt(x0, y0);
        shown = "";
        latest.current.onStart?.();
      },
      onPanResponderMove: (_, { moveX, moveY }) => {
        const day = dayAt(moveX, moveY);
        if (day === shown) return;
        shown = day;
        latest.current.onDrag(rangeBetween(start, day));
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
      onPanResponderTerminationRequest: () => false,
    });
  }, []);

  return { ref: grid, panHandlers: responder.panHandlers };
}
