type Emptied = {
  id: string;
  content: string;
  attachment_url: string | null;
  attachment_type: string | null;
  attachment_name: string | null;
  payment_id: string | null;
  reply_to_id: string | null;
  reactions: unknown;
  deleted_at?: string | null;
  pinned_at?: string | null;
  pinned_by?: string | null;
};

/**
 * What everyone sees after a message is deleted: an empty message that says so.
 * It mirrors `keep_deleted_message()` in the database. Where the database does
 * not have that yet (chat_pins_deleted.sql) the message is gone altogether.
 */
export function afterDeleting<T extends Emptied>(messages: T[], id: string, now: string): T[] {
  return messages.flatMap((message) => {
    if (message.id !== id) return [message];
    if (message.deleted_at === undefined) return [];
    return [
      {
        ...message,
        content: "",
        attachment_url: null,
        attachment_type: null,
        attachment_name: null,
        payment_id: null,
        reply_to_id: null,
        reactions: {},
        pinned_at: null,
        pinned_by: null,
        deleted_at: message.deleted_at ?? now,
      },
    ];
  });
}
