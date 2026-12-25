import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/lib/supabase";
import { useQuery } from "@tanstack/react-query";

const NONE: string[] = [];

function useMyLinks() {
  const { data: user } = useCurrentUser();
  return useQuery({
    queryKey: ["myRoles", user?.id],
    queryFn: async () => {
      // Every column, as `role` is not there until child_accounts.sql has been run.
      const { data, error } = await supabase
        .from("user_children")
        .select("*")
        .eq("user_id", user!.id);
      if (error) throw error;
      return data.map(({ child_id, role }) => ({ childId: child_id, isKid: role === "child" }));
    },
    enabled: !!user,
    staleTime: 2 * 60 * 1000,
  });
}

/** The children you are linked to as a child yourself, with less to see and change. */
export function useKidChildIds(): string[] {
  const { data } = useMyLinks();
  return data?.some(({ isKid }) => isKid)
    ? data.filter(({ isKid }) => isKid).map(({ childId }) => childId)
    : NONE;
}

/**
 * Whether this is a child's own account: for one child, or for all they are
 * linked to. The database has the same limits; this keeps away what it refuses.
 */
export function useIsKid(childId?: string): boolean {
  const { data } = useMyLinks();
  if (!data?.length) return false;
  return childId
    ? data.some((link) => link.childId === childId && link.isKid)
    : data.every(({ isKid }) => isKid);
}
