import type { ChangePreferences } from "@/lib/changeLevels";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type NotificationPreferences = ChangePreferences & {
  push_enabled: boolean;
  event_alerts_enabled: boolean;
  /** When what the other parent does arrives as one notice, "HH:MM:SS". Null: each at once. */
  calm_at?: string | null;
  calm_timezone?: string | null;
};

const DEFAULTS: NotificationPreferences = {
  push_enabled: true,
  event_alerts_enabled: true,
  activities_require_approval: true,
};

export function useNotificationPreferences(userId: string | undefined) {
  return useQuery({
    queryKey: ["notificationPreferences", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", userId!)
        .maybeSingle();

      if (error) throw error;
      return (data ?? DEFAULTS) as NotificationPreferences;
    },
    enabled: !!userId,
    staleTime: 60 * 1000,
  });
}

export function useUpdateNotificationPreferences(userId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = ["notificationPreferences", userId];

  return useMutation({
    mutationFn: async (patch: Partial<NotificationPreferences>) => {
      const { error } = await supabase
        .from("notification_preferences")
        .upsert(
          { user_id: userId!, ...patch, updated_at: new Date().toISOString() },
          { onConflict: "user_id" },
        );

      if (error) throw error;
      return patch;
    },
    // Shown at once, and put back if it could not be saved.
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<NotificationPreferences>(queryKey);
      queryClient.setQueryData(queryKey, { ...DEFAULTS, ...before, ...patch });
      return { before };
    },
    onError: (_error, _patch, context) => {
      queryClient.setQueryData(queryKey, context?.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
