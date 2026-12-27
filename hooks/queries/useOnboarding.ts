import type { Onboarding } from "@/lib/onboarding";
import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** Until minimum_age.sql has been run. */
const TABLE_IS_MISSING = ["42P01", "PGRST205"];

const storageKey = (userId: string) => `doplan-let-in-${userId}`;
const onboardingKey = (userId: string) => ["onboarding", userId];

/** Whether this account has been let in on this phone, so that it works without internet. */
export function useLetInBefore(userId: string) {
  return useQuery({
    queryKey: ["letIn", userId],
    // If the phone can't tell, the server is asked.
    queryFn: () =>
      AsyncStorage.getItem(storageKey(userId)).then(
        (value) => value !== null,
        () => false,
      ),
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
}

/** Remembers it. Nothing is lost if it can't be saved: it is looked up again. */
export function useRememberLetIn(userId: string, isOpen: boolean) {
  useEffect(() => {
    if (isOpen) void AsyncStorage.setItem(storageKey(userId), "1").catch(() => {});
  }, [isOpen, userId]);
}

/** Whether the server has the country and birthday of this account. */
export function useOnboarding(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: onboardingKey(userId),
    queryFn: async (): Promise<Onboarding> => {
      const { data, error } = await supabase
        .from("account_onboarding")
        .select("country")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        if (TABLE_IS_MISSING.includes(error.code)) return { state: "notInstalled" };
        throw error;
      }
      return data ? { state: "done", country: data.country } : { state: "missing" };
    },
    enabled,
    staleTime: Infinity,
    retry: 2,
    meta: { persist: false },
  });
}

export type OnboardingAnswer =
  | "completed"
  | "too_young"
  | "invalid_birth_date"
  | "invalid_country";

/** Saves both, or neither. */
export function useCompleteOnboarding(userId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ country, birthDate }: { country: string; birthDate: string }) => {
      const { data, error } = await supabase.rpc("complete_onboarding", {
        p_country: country,
        p_birth_date: birthDate,
      });
      if (error) throw error;
      const status = (data as { status?: string } | null)?.status;
      if (
        status !== "completed" &&
        status !== "too_young" &&
        status !== "invalid_birth_date" &&
        status !== "invalid_country"
      ) {
        throw new Error(status);
      }
      return status satisfies OnboardingAnswer;
    },
    onSuccess: async (status) => {
      if (status !== "completed") return;
      void queryClient.invalidateQueries({ queryKey: ["userProfile", userId] });
      // The country as the server has it: it may have been answered on another phone.
      await queryClient.refetchQueries({ queryKey: onboardingKey(userId) });
    },
  });
}
