import { useWaitingRows } from "@/hooks/queries/useOutbox";
import { ensureNotificationPermission } from "@/lib/eventNotifications";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { newId } from "@/lib/outbox";
import { saveOrQueue } from "@/lib/outboxStore";
import { supabase } from "@/lib/supabase";
import type { Todo, TodoStatus } from "@/lib/todos";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

/** How long something done stays in the list. */
const DONE_DAYS = 14;

/** todos.sql has not been run yet. */
export const isTodosMissing = (error: unknown) =>
  ["42P01", "PGRST205"].includes((error as { code?: string } | null)?.code ?? "");

/** Null when the database has no to-do list yet. */
export const todosQuery = (userId: string | undefined) =>
  queryOptions({
    queryKey: ["todos", userId],
    enabled: !!userId,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<Todo[] | null> => {
      const since = new Date();
      since.setDate(since.getDate() - DONE_DAYS);
      // The database only gives out what you are meant to see.
      const { data, error } = await supabase
        .from("todos")
        .select("id, child_id, title, notes, start_date, due_date, status, status_by, status_at, created_by, visible_to")
        .or(`status.neq.done,status_at.gte.${since.toISOString()}`);
      if (isTodosMissing(error)) return null;
      if (error) throw error;
      return data as Todo[];
    },
  });

/** Every to-do for your children, with what was added without internet. */
export function useTodos(userId: string | undefined) {
  const query = useQuery(todosQuery(userId));
  const waiting = useWaitingRows("todos");
  const loaded = query.data;

  const todos = useMemo(
    () => [
      ...(loaded ?? []),
      ...waiting
        .filter(({ row }) => !loaded?.some(({ id }) => id === row.id))
        .map(
          ({ row, item }) =>
            ({
              status: "open",
              status_by: null,
              status_at: null,
              visible_to: null,
              ...row,
              waiting: !item.sent,
            }) as unknown as Todo,
        ),
    ],
    [loaded, waiting],
  );

  return { ...query, todos, unavailable: loaded === null };
}

export type TodoInput = Pick<Todo, "title" | "notes" | "start_date" | "due_date">;
/** What can be changed; who sees it only by whoever added it. */
export type TodoChange = TodoInput & Partial<Pick<Todo, "visible_to">>;

/** `childIds` may have `PERSONAL_ID` in it, for one of your own. */
export function useTodoActions(userId: string | undefined) {
  const queryClient = useQueryClient();
  const { queryKey } = todosQuery(userId);
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const add = useMutation({
    mutationFn: async ({
      todo,
      childIds,
      visibleTo,
    }: {
      todo: TodoInput;
      childIds: string[];
      /** Per child, who sees it; without an entry everyone who shares the child does. */
      visibleTo: Record<string, string[] | null>;
    }) => {
      const result = await saveOrQueue(
        userId!,
        "todos",
        childIds.map((childId) => ({
          ...todo,
          id: newId(),
          ...(childId === PERSONAL_ID
            ? { child_id: null, user_id: userId }
            : { child_id: childId, user_id: null }),
          visible_to: visibleTo[childId] ?? null,
          created_by: userId,
        })),
        todo.title,
      );
      // Now it is clear what notifications would be for.
      void ensureNotificationPermission().then(refresh);
      return result;
    },
    onSettled: refresh,
  });

  const change = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TodoChange | { status: TodoStatus } }) => {
      const { data, error } = await supabase.from("todos").update(patch).eq("id", id).select("id");
      if (error) throw error;
      if (data.length === 0) throw new Error("todo is gone");
    },
    // A tick shows at once; a failure takes it back.
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<Todo[] | null>(queryKey);
      queryClient.setQueryData<Todo[] | null>(queryKey, (todos) =>
        todos?.map((todo) =>
          todo.id === id
            ? {
                ...todo,
                ...patch,
                ...("status" in patch
                  ? { status_by: userId ?? null, status_at: new Date().toISOString() }
                  : {}),
              }
            : todo,
        ),
      );
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context) queryClient.setQueryData(queryKey, context.before);
    },
    onSettled: refresh,
  });

  /**
   * Changes a to-do and who it is for. The database never moves one to another
   * child, so it is added there and then taken away here, in that order: a
   * failure on the way must not lose it.
   */
  const move = useMutation({
    mutationFn: async ({
      todo,
      patch,
      keep,
      add: targets,
    }: {
      todo: Todo;
      patch: TodoChange;
      keep: boolean;
      /** The ids stay the same when a failed save is tried again. */
      add: { id: string; childId: string; visibleTo: string[] | null }[];
    }) => {
      const { error: addError } = await supabase.from("todos").upsert(
        targets.map(({ id, childId, visibleTo }) => ({
          title: patch.title,
          notes: patch.notes,
          start_date: patch.start_date,
          due_date: patch.due_date,
          id,
          child_id: childId === PERSONAL_ID ? null : childId,
          user_id: childId === PERSONAL_ID ? userId! : null,
          visible_to: visibleTo,
          created_by: userId!,
          // Moved rather than copied: how far it has come goes with it.
          status: keep ? "open" : todo.status,
          status_by: keep ? null : todo.status_by,
          status_at: keep ? null : todo.status_at,
        })),
        { onConflict: "id", ignoreDuplicates: true },
      );
      if (addError) throw addError;
      const { error } = keep
        ? await supabase.from("todos").update(patch).eq("id", todo.id)
        : await supabase.from("todos").delete().eq("id", todo.id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("todos").delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  return { add, change, move, remove };
}
