import { useMemo, useRef } from "react";
import { PanResponder, type View } from "react-native";
import { rangeBetween, type OverrideRange } from "@/lib/calendar/overrideRange";
import { formatLocalDateInput } from "@/lib/calendar/utils";

/** How far a finger moves before it is a drag and not a tap. */
const DRAG_START = 8;

interface DayDragOptions {
  /** The day at a point on the days, which are this wide together. */
  dayAt: (point: { x: number; y: number }, width: number) => Date;
  /** Width of anything to the left of Monday, such as week numbers. */
  inset?: number;
  /** Where the page scrolls, a drag has to start sideways. */
  sidewaysOnly?: boolean;
  /** A finger landed here, this far from the left of the screen. It may still be a tap. */
  onTouch?: (x: number) => void;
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
    let touchedAt = 0;
    let start = "";
    let shown = "";
    const dayAt = (x: number, y: number) => {
      const { inset = 0 } = latest.current;
      return formatLocalDateInput(
        latest.current.dayAt({ x: x - box.x - inset, y: y - box.y }, box.width - inset),
      );
    };
    const end = () => latest.current.onEnd?.();
    return PanResponder.create({
      // Only looks where the grid is.
      onStartShouldSetPanResponderCapture: ({ nativeEvent }) => {
        touchedAt = nativeEvent.pageX;
        latest.current.onTouch?.(touchedAt);
        grid.current?.measureInWindow((x, y, width) => {
          box = { x, y, width };
        });
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        box.width > 0 &&
        touchedAt >= box.x + (latest.current.inset ?? 0) &&
        Math.hypot(dx, dy) > DRAG_START &&
        (!latest.current.sidewaysOnly || Math.abs(dx) > Math.abs(dy)),
      onPanResponderGrant: (_, { x0, y0 }) => {
        start = dayAt(x0, y0);
        shown = "";
      },
      // A list that is already rolling may refuse to let go after the grant, and
      // then no end is ever told. Only a drag that moves has really begun.
      onPanResponderMove: (_, { moveX, moveY }) => {
        if (!shown) latest.current.onStart?.();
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
