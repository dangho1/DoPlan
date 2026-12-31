/** The kinds of notices with buttons. The database sends `request` as well. */
export const TODO_CATEGORY = "todo";
export const REQUEST_CATEGORY = "request";

export const DONE_ACTION = "done";
export const APPROVE_ACTION = "approve";
export const DECLINE_ACTION = "decline";

export type NotificationAnswer =
  | { kind: "todosDone"; ids: string[] }
  | { kind: "custody"; id: string; decision: "approved" | "rejected" };

/** What a button on a notice means, or null when the notice itself was tapped. */
export function readAnswer(
  action: string,
  data: Record<string, unknown> | undefined,
): NotificationAnswer | null {
  if (action === DONE_ACTION) {
    const ids = Array.isArray(data?.todoIds)
      ? data.todoIds.filter((id): id is string => typeof id === "string")
      : [];
    return ids.length > 0 ? { kind: "todosDone", ids } : null;
  }
  if (action === APPROVE_ACTION || action === DECLINE_ACTION) {
    return typeof data?.requestId === "string"
      ? {
          kind: "custody",
          id: data.requestId,
          decision: action === APPROVE_ACTION ? "approved" : "rejected",
        }
      : null;
  }
  return null;
}
