/**
 * An event that is called off stays in the calendar, crossed out, so that
 * everyone sees that it is not simply missing. What kind it was is kept in the
 * type, to bring it back as it was. One day of what repeats is called off with
 * an exception instead, see `exceptions`.
 */
const PREFIX = "cancelled_";

/** For database filters: everything that is not called off. */
export const NOT_CANCELLED = `event_type.is.null,event_type.not.like.${PREFIX}*`;

type Typed = { event_type?: string | null };

export const isCancelled = (event: Typed) => !!event.event_type?.startsWith(PREFIX);

export const cancelledType = (type: string | null | undefined) =>
  type?.startsWith(PREFIX) ? type : `${PREFIX}${type || "scheduled"}`;

export const restoredType = (type: string | null | undefined) =>
  type?.startsWith(PREFIX) ? type.slice(PREFIX.length) : (type ?? "scheduled");
