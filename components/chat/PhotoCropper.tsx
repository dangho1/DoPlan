import { dragCrop, type CropHandle, type CropRect } from "@/lib/chat/photoEdits";
import type { Size } from "@/lib/chat/photoText";
import React, { useEffect, useRef, useState } from "react";
import { PanResponder, View, type ViewStyle } from "react-native";

const TOUCH = 48;
const CORNERS = ["topLeft", "topRight", "bottomLeft", "bottomRight"] as const;

/** Drag the corners, or the whole square, to the part of the picture to keep. */
export function PhotoCropper({
  rect,
  frame,
  onChange,
}: {
  rect: CropRect;
  frame: Size;
  onChange: (rect: CropRect) => void;
}) {
  const left = rect.x * frame.width;
  const top = rect.y * frame.height;
  const width = rect.width * frame.width;
  const height = rect.height * frame.height;
  const shade = (style: ViewStyle) => (
    <View
      pointerEvents="none"
      style={{ position: "absolute", backgroundColor: "rgba(0,0,0,0.6)", ...style }}
    />
  );

  return (
    <View style={{ position: "absolute", top: 0, left: 0, ...frame }}>
      {shade({ top: 0, left: 0, right: 0, height: top })}
      {shade({ top: top + height, left: 0, right: 0, bottom: 0 })}
      {shade({ top, left: 0, width: left, height })}
      {shade({ top, left: left + width, right: 0, height })}
      <Handle
        handle="middle"
        rect={rect}
        frame={frame}
        onChange={onChange}
        style={{ left, top, width, height, borderWidth: 2, borderColor: "#FFFFFF" }}
      />
      {CORNERS.map((corner) => {
        const atLeft = corner === "topLeft" || corner === "bottomLeft";
        const atTop = corner === "topLeft" || corner === "topRight";
        return (
          <Handle
            key={corner}
            handle={corner}
            rect={rect}
            frame={frame}
            onChange={onChange}
            style={{
              left: (atLeft ? left : left + width) - TOUCH / 2,
              top: (atTop ? top : top + height) - TOUCH / 2,
              width: TOUCH,
              height: TOUCH,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF" }} />
          </Handle>
        );
      })}
    </View>
  );
}

function Handle({
  handle,
  rect,
  frame,
  onChange,
  style,
  children,
}: {
  handle: CropHandle;
  rect: CropRect;
  frame: Size;
  onChange: (rect: CropRect) => void;
  style: ViewStyle;
  children?: React.ReactNode;
}) {
  const now = useRef({ rect, frame, onChange });
  useEffect(() => {
    now.current = { rect, frame, onChange };
  });
  const from = useRef(rect);
  const [drag] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        from.current = now.current.rect;
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const { frame: size } = now.current;
        now.current.onChange(dragCrop(from.current, handle, dx / size.width, dy / size.height));
      },
    }),
  );
  return (
    <View style={{ position: "absolute", ...style }} {...drag.panHandlers}>
      {children}
    </View>
  );
}
