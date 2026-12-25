/** Text or a sticker put on a picture before it is sent. Places and sizes follow the picture. */
export type PhotoText = {
  id: string;
  text: string;
  color: string;
  /** The middle of the text, from 0 to 1 across and down the picture. */
  x: number;
  y: number;
  /** An index in PHOTO_TEXT_SIZES. */
  size: number;
  /** Made larger or smaller than `size` says. */
  scale?: number;
  /** A smiley on its own. */
  sticker?: boolean;
};

export type Size = { width: number; height: number };

/** Letter height as a share of the picture's width. */
export const PHOTO_TEXT_SIZES = [0.05, 0.075, 0.11, 0.16] as const;

export const PHOTO_TEXT_COLORS = [
  { color: "#FFFFFF", name: "white" },
  { color: "#111111", name: "black" },
  { color: "#E5484D", name: "red" },
  { color: "#FFD43B", name: "yellow" },
  { color: "#37B24D", name: "green" },
  { color: "#3B82F6", name: "blue" },
] as const;

/** Dark letters need a light edge to be read on a dark picture, and the other way round. */
export const edgeColor = (color: string) =>
  color === "#111111" ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.7)";

/** The largest size with the picture's own shape that fits in the box. */
export function fitInside(picture: Size, box: Size): Size {
  if (picture.width <= 0 || picture.height <= 0 || box.width <= 0 || box.height <= 0) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  return {
    width: Math.round(picture.width * scale),
    height: Math.round(picture.height * scale),
  };
}

/** A text or sticker made larger or smaller, within reason. */
export const resize = (item: PhotoText, factor: number): PhotoText => ({
  ...item,
  scale: Math.min(5, Math.max(0.4, (item.scale ?? 1) * factor)),
});

const keepOn = (value: number) => Math.min(0.96, Math.max(0.04, value));

/** Where a text ends up after a drag. Its middle never leaves the picture. */
export function dragTo(
  from: { x: number; y: number },
  dx: number,
  dy: number,
  frame: Size,
): { x: number; y: number } {
  if (frame.width <= 0 || frame.height <= 0) return from;
  return { x: keepOn(from.x + dx / frame.width), y: keepOn(from.y + dy / frame.height) };
}
