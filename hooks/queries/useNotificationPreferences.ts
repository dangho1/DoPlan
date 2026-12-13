import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type NotificationPreferences = {
  push_enabled: boolean;
  event_alerts_enabled: boolean;
  activities_require_approval?: boolean;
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
        .select("push_enabled, event_alerts_enabled, activities_require_approval")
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
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["notificationPreferences", userId],
      });
    },
  });
}
