import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState } from "react-native";

const REFRESH_MS = 30 * 1000;

/**
 * Costs are added from Home, the calendar, a chat and the other parent's phone.
 * A page that adds them up loads them again each time it is shown, when the app
 * is opened on it, and now and then while it is being looked at.
 */
export function useFreshExpenses() {
  const queryClient = useQueryClient();

  useFocusEffect(
    useCallback(() => {
      const refresh = () => {
        if (AppState.currentState !== "active") return;
        for (const key of ["expenses", "expenseSettlements", "recurringExpenses"]) {
          void queryClient.invalidateQueries({ queryKey: [key] }, { cancelRefetch: false });
        }
      };
      refresh();
      const timer = setInterval(refresh, REFRESH_MS);
      const app = AppState.addEventListener("change", refresh);
      return () => {
        clearInterval(timer);
        app.remove();
      };
    }, [queryClient]),
  );
}
