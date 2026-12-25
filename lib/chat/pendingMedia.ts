import type { PhotoText } from "./photoText";

/** A picture or file that waits in the message field until it is sent. */
export type PendingMedia = {
  uri: string;
  name: string;
  type: string;
  /** The picture's id on the phone, when it is known. */
  assetId?: string;
  /** The phone's own picture. While `uri` is the same, a copy has to be sent instead. */
  original?: string;
  /** The picture without the text written on it. */
  photo?: string;
  texts?: PhotoText[];
};

export const isPhoto = (media: Pick<PendingMedia, "type">) => media.type.startsWith("image/");

/** Picks a picture, last in line, or takes it away again. */
export function togglePhoto(
  media: PendingMedia[],
  asset: { id: string; uri: string },
): PendingMedia[] {
  if (media.some((item) => item.assetId === asset.id)) {
    return media.filter((item) => item.assetId !== asset.id);
  }
  return [
    ...media,
    {
      assetId: asset.id,
      original: asset.uri,
      uri: asset.uri,
      name: `photo-${media.length + 1}.jpg`,
      type: "image/jpeg",
    },
  ];
}

/** The order in which picked pictures are sent, from 1, by their id on the phone. */
export function photoNumbers(media: PendingMedia[]): Map<string, number> {
  return new Map(
    media.flatMap((item, index) => (item.assetId ? [[item.assetId, index + 1] as const] : [])),
  );
}
