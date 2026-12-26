import { OfflineBar } from "@/components/OfflineBar";
import { getHandoverSummary } from "@/components/calendar/HandoverEditor";
import { PackingSheet } from "@/components/calendar/PackingSheet";
import { AppText, Card, EmptyState, Screen, ScreenHeader } from "@/components/ui";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/hooks/useTheme";
import { useUpcomingHandovers } from "@/hooks/useUpcomingHandovers";
import { formatMinutes, lowerFirst, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { describePacking, itemsOn } from "@/lib/packing";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** What goes along on each handover of the coming weeks, in one place. */
export default function PackingScreen() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const { data: user } = useCurrentUser();
  const { children, handovers, isPending, isError, isRefetching, refetch } = useUpcomingHandovers(
    user?.id,
  );
  const pull = usePullToRefresh(isRefetching, refetch);
  const kidOf = useKidChildIds();
  const [open, setOpen] = useState<{
    key: number;
    going: Child[];
    day: string;
    visible: boolean;
  } | null>(null);

  const renderHandover = ({ day, minute, rule, who, childIds }: (typeof handovers)[number]) => {
    const going = children.filter((child) => childIds.includes(child.id));
    const mine = going.filter((child) => !kidOf.includes(child.id));
    const names = going.map((child) => child.name.trim()).join(", ");
    const bring = describePacking(
      going.map((child) => ({ name: child.name.trim(), items: itemsOn(child, day) })),
      "\n",
    );
    const date = parseLocalDateInput(day);
    const when =
      minute !== null ? formatMinutes(minute) : rule ? lowerFirst(getHandoverSummary(rule)) : null;

    return (
      <Pressable
        accessible
        accessibilityRole={mine.length > 0 ? "button" : undefined}
        disabled={mine.length === 0}
        onPress={() =>
          setOpen((last) => ({ key: (last?.key ?? 0) + 1, going: mine, day, visible: true }))
        }
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.md,
          paddingVertical: spacing.md,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View style={{ width: 52 }}>
          <AppText variant="caption" tone="secondary">
            {date?.toLocaleDateString(getLocale(), { weekday: "short" })}
          </AppText>
          <AppText variant="footnote" weight="600">
            {date?.toLocaleDateString(getLocale(), { day: "numeric", month: "short" })}
          </AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="callout" weight="600">
            {who ? t("packing.goesTo", { names, who }) : names}
          </AppText>
          {when ? (
            <AppText variant="caption" tone="secondary">
              {when}
            </AppText>
          ) : null}
          {bring || mine.length > 0 ? (
            <AppText variant="footnote" tone={bring ? "default" : "muted"}>
              {bring ?? t("packing.add")}
            </AppText>
          ) : null}
        </View>
        {mine.length > 0 ? (
          <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
        ) : null}
      </Pressable>
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t("packing.all")} showBack backFallback="/(tabs)" hideBell />
      <OfflineBar />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.md,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...pull} />}
      >
        {isPending && offline ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t("offline.nothingSaved")}
            message={t("offline.nothingSavedBody")}
          />
        ) : isError ? (
          <EmptyState
            icon="alert-circle-outline"
            title={t("calendar.loadError")}
            actionLabel={t("calendar.retry")}
            onAction={() => void refetch()}
          />
        ) : isPending ? (
          <ActivityIndicator color={colors.primary} />
        ) : handovers.length === 0 ? (
          <EmptyState
            icon="bag-handle-outline"
            title={t("packing.noHandovers")}
            message={t("packing.noHandoversBody")}
          />
        ) : (
          <>
            {children.some((child) => !kidOf.includes(child.id)) ? (
              <AppText variant="footnote" tone="secondary" style={{ paddingHorizontal: spacing.sm }}>
                {t("packing.allHint")}
              </AppText>
            ) : null}
            <Card style={{ paddingVertical: spacing.xs }}>
              {handovers.map((handover, index) => (
                <View
                  key={index}
                  style={{ borderTopWidth: index > 0 ? 1 : 0, borderTopColor: colors.line }}
                >
                  {renderHandover(handover)}
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>
      {open ? (
        <PackingSheet
          key={open.key}
          going={open.going}
          day={open.day}
          visible={open.visible}
          onClose={() => setOpen({ ...open, visible: false })}
          userId={user?.id}
        />
      ) : null}
    </Screen>
  );
}
