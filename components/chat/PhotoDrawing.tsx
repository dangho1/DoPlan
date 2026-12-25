import { strokePath, type Stroke } from "@/lib/chat/photoEdits";
import type { Size } from "@/lib/chat/photoText";
import React, { memo, useEffect, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import Svg, { Path } from "react-native-svg";

/** Closer than this to the last point adds nothing to the line. */
const STEP = 2;

const Line = memo(function Line({ stroke, frame }: { stroke: Stroke; frame: Size }) {
  return (
    <Path
      d={strokePath(stroke.points, frame)}
      stroke={stroke.color}
      strokeWidth={stroke.width * frame.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
});

/** Lines on a picture. With a `pen`, the finger draws new ones. */
export function PhotoDrawing({
  strokes,
  frame,
  pen,
  onDraw,
}: {
  strokes: Stroke[];
  frame: Size;
  pen: Pick<Stroke, "color" | "width"> | null;
  onDraw: (stroke: Stroke) => void;
}) {
  const [drawing, setDrawing] = useState<Stroke | null>(null);
  // The responder has to stay the same while a finger is down.
  const now = useRef({ frame, pen, onDraw });
  useEffect(() => {
    now.current = { frame, pen, onDraw };
  });
  const line = useRef<Stroke | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const last = useRef({ x: 0, y: 0 });
  const [finger] = useState(() => {
    const add = (x: number, y: number) => {
      const { frame: size } = now.current;
      if (!line.current) return;
      last.current = { x, y };
      line.current = {
        ...line.current,
        points: [...line.current.points, { x: x / size.width, y: y / size.height }],
      };
      setDrawing(line.current);
    };
    const end = () => {
      if (line.current) now.current.onDraw(line.current);
      line.current = null;
      setDrawing(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        if (!now.current.pen) return;
        start.current = { x: nativeEvent.locationX, y: nativeEvent.locationY };
        line.current = { ...now.current.pen, points: [] };
        add(start.current.x, start.current.y);
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const x = start.current.x + dx;
        const y = start.current.y + dy;
        if (Math.hypot(x - last.current.x, y - last.current.y) >= STEP) add(x, y);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  return (
    <View
      pointerEvents={pen ? "auto" : "none"}
      style={{ position: "absolute", top: 0, left: 0, ...frame }}
      {...finger.panHandlers}
    >
      <Svg width={frame.width} height={frame.height} pointerEvents="none">
        {strokes.map((stroke, index) => (
          <Line key={index} stroke={stroke} frame={frame} />
        ))}
        {drawing ? <Line stroke={drawing} frame={frame} /> : null}
      </Svg>
    </View>
  );
}
