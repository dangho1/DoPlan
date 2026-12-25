import type { PhotoText, Size } from "./photoText";

/** From 0 to 1 across and down the picture. */
export type Point = { x: number; y: number };

export type Stroke = {
  color: string;
  /** As a share of the picture's width. */
  width: number;
  points: Point[];
};

/** What has been put on top of a picture. */
export type PhotoEdits = { texts: PhotoText[]; strokes: Stroke[] };

export type CropRect = { x: number; y: number; width: number; height: number };
export type CropHandle = "topLeft" | "topRight" | "bottomLeft" | "bottomRight" | "middle";

export const NO_EDITS: PhotoEdits = { texts: [], strokes: [] };
export const WHOLE_PICTURE: CropRect = { x: 0, y: 0, width: 1, height: 1 };
export const PEN_WIDTHS = [0.008, 0.016, 0.034] as const;

const MIN_CROP = 0.15;

export const hasEdits = ({ texts, strokes }: PhotoEdits) => texts.length > 0 || strokes.length > 0;

const between = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A soft line through the points, as an SVG path. One point becomes a dot. */
export function strokePath(points: Point[], frame: Size): string {
  const at = points.map(({ x, y }) => ({ x: x * frame.width, y: y * frame.height }));
  const text = (value: number) => `${Math.round(value * 10) / 10}`;
  const first = at[0];
  if (!first) return "";
  let path = `M${text(first.x)} ${text(first.y)}`;
  if (at.length === 1) return `${path}l0.1 0`;
  for (let index = 1; index < at.length - 1; index++) {
    const point = at[index];
    const next = at[index + 1];
    path += `Q${text(point.x)} ${text(point.y)} ${text((point.x + next.x) / 2)} ${text((point.y + next.y) / 2)}`;
  }
  const last = at[at.length - 1];
  return `${path}L${text(last.x)} ${text(last.y)}`;
}

/** The edits after the picture was turned a quarter to the right. `picture` is its size before. */
export function rotateEdits({ texts, strokes }: PhotoEdits, picture: Size): PhotoEdits {
  // Sizes follow the width, which is now what the height was.
  const grow = picture.width / picture.height;
  const turn = <T extends Point>(point: T): T => ({ ...point, x: 1 - point.y, y: point.x });
  return {
    texts: texts.map((item) => ({ ...turn(item), scale: (item.scale ?? 1) * grow })),
    strokes: strokes.map((stroke) => ({
      ...stroke,
      width: stroke.width * grow,
      points: stroke.points.map(turn),
    })),
  };
}

/** The edits after only `rect` was kept. Texts outside it are gone. */
export function cropEdits({ texts, strokes }: PhotoEdits, rect: CropRect): PhotoEdits {
  const move = <T extends Point>(point: T): T => ({
    ...point,
    x: (point.x - rect.x) / rect.width,
    y: (point.y - rect.y) / rect.height,
  });
  const inside = ({ x, y }: Point) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
  return {
    texts: texts
      .map((item) => ({ ...move(item), scale: (item.scale ?? 1) / rect.width }))
      .filter(inside),
    strokes: strokes
      .map((stroke) => ({
        ...stroke,
        width: stroke.width / rect.width,
        points: stroke.points.map(move),
      }))
      .filter(({ points }) => points.some(inside)),
  };
}

/** The crop after a corner, or all of it, was dragged. `dx` and `dy` are shares of the picture. */
export function dragCrop(from: CropRect, handle: CropHandle, dx: number, dy: number): CropRect {
  if (handle === "middle") {
    return {
      ...from,
      x: between(from.x + dx, 0, 1 - from.width),
      y: between(from.y + dy, 0, 1 - from.height),
    };
  }
  let left = from.x;
  let top = from.y;
  let right = from.x + from.width;
  let bottom = from.y + from.height;
  if (handle === "topLeft" || handle === "bottomLeft") left = between(left + dx, 0, right - MIN_CROP);
  else right = between(right + dx, left + MIN_CROP, 1);
  if (handle === "topLeft" || handle === "topRight") top = between(top + dy, 0, bottom - MIN_CROP);
  else bottom = between(bottom + dy, top + MIN_CROP, 1);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The crop in whole pixels, never outside the picture. */
export function cropPixels(rect: CropRect, picture: Size) {
  const originX = Math.min(Math.round(rect.x * picture.width), picture.width - 1);
  const originY = Math.min(Math.round(rect.y * picture.height), picture.height - 1);
  return {
    originX,
    originY,
    width: between(Math.round(rect.width * picture.width), 1, picture.width - originX),
    height: between(Math.round(rect.height * picture.height), 1, picture.height - originY),
  };
}
