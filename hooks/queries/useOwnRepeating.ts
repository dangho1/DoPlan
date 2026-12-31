import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { supabase } from "@/lib/supabase";
import { useQuery } from "@tanstack/react-query";

/** Whether something of your own can repeat: not until `own_repeating.sql` has been run. */
export function useCanRepeatOwn(userId: string | undefined): boolean {
  const { data = false } = useQuery({
    queryKey: ["canRepeatOwn", userId],
    enabled: !!userId,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { error } = await supabase.from("recurring_activities").select("own_user_id").limit(1);
      if (isNotInstalled(error)) return false;
      if (error) throw error;
      return true;
    },
  });
  return data;
}
