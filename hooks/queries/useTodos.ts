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
        .select("id, child_id, title, notes, start_date, due_date, status, status_by, status_at, created_by, created_at, visible_to")
        .or(`status.neq.done,status_at.gte.${since.toISOString()}`);
      if (isTodosMissing(error)) return null;
      if (error) throw error;
      return data as Todo[];
    },
  });

/** Every to-do for your children, with what was added without internet. */
export function useTodos(userId: string | undefined) {
  // Only what is read here draws the page again. Every day of the calendar
  // reads this, so it must not hear each time a fetch starts and ends.
  const { data: loaded, isPending, isError, isSuccess, refetch } = useQuery(todosQuery(userId));
  const waiting = useWaitingRows("todos");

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
              // Not the real one, but the same for all that wait together.
              created_at: item.id,
              ...row,
              waiting: !item.sent,
            }) as unknown as Todo,
        ),
    ],
    [loaded, waiting],
  );

  return { todos, unavailable: loaded === null, isPending, isError, isSuccess, refetch };
}

export type TodoInput = Pick<Todo, "title" | "notes" | "start_date" | "due_date">;
/** What can be changed; who sees it only by whoever added it. */
export type TodoChange = TodoInput & Partial<Pick<Todo, "visible_to">>;

export type TodoPatch = { id: string; patch: TodoChange | { status: TodoStatus } };

/** Rows that change the same way go in one statement, so they stay together. */
async function updateTodos(changes: readonly TodoPatch[]) {
  const same = new Map<string, TodoPatch[]>();
  for (const change of changes) {
    const key = JSON.stringify(change.patch);
    same.set(key, [...(same.get(key) ?? []), change]);
  }
  for (const group of same.values()) {
    const { data, error } = await supabase
      .from("todos")
      .update(group[0].patch)
      .in("id", group.map(({ id }) => id))
      .select("id");
    if (error) throw error;
    if (data.length === 0) throw new Error("todo is gone");
  }
}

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
    mutationFn: (changes: TodoPatch[]) => updateTodos(changes),
    // A tick shows at once; a failure takes it back.
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<Todo[] | null>(queryKey);
      queryClient.setQueryData<Todo[] | null>(queryKey, (todos) =>
        todos?.map((todo) => {
          const patch = changes.find(({ id }) => id === todo.id)?.patch;
          return patch
            ? {
                ...todo,
                ...patch,
                ...("status" in patch
                  ? { status_by: userId ?? null, status_at: new Date().toISOString() }
                  : {}),
              }
            : todo;
        }),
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
      remove: removedIds,
    }: {
      /** One of those it is for now. */
      todo: Todo;
      patch: TodoInput;
      keep: TodoPatch[];
      /** The ids stay the same when a failed save is tried again. */
      add: { id: string; childId: string; visibleTo: string[] | null }[];
      remove: string[];
    }) => {
      // Something done is not done for somebody who just got it.
      const isNew = keep.length > 0 && todo.status === "done";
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
          // The same moment as the others is what makes them one.
          ...(todo.created_at ? { created_at: todo.created_at } : {}),
          status: isNew ? "open" : todo.status,
          status_by: isNew ? null : todo.status_by,
          status_at: isNew ? null : todo.status_at,
        })),
        { onConflict: "id", ignoreDuplicates: true },
      );
      if (addError) throw addError;
      if (keep.length > 0) await updateTodos(keep);
      if (removedIds.length > 0) {
        const { error } = await supabase.from("todos").delete().in("id", removedIds);
        if (error) throw error;
      }
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("todos").delete().in("id", ids);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  return { add, change, move, remove };
}
