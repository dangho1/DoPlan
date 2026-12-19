import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { useFamilyDay } from "@/hooks/queries/useTodayFamily";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { AppText, Card } from "./ui";

type ChildRef = { id: string; name: string; color: string | null };

/**
 * “Today across the family” (DOP-117) and what to prepare for tomorrow
 * (DOP-184): what is happening for each child, including custody handovers.
 */
export function TodaySummary({ childRefs }: { childRefs: ChildRef[] }) {
  const { t } = useLanguage();
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

  return (
    <>
      <DaySummary title={t("home.today")} date={today} childRefs={childRefs} />
      <DaySummary title={t("date.tomorrow")} date={tomorrow} childRefs={childRefs} onlyPlanned />
    </>
  );
}

function DaySummary({
  title,
  date,
  childRefs,
  onlyPlanned = false,
}: {
  title: string;
  date: Date;
  childRefs: ChildRef[];
  /** Leave out children with nothing on, to keep the card short. */
  onlyPlanned?: boolean;
}) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const { data: all = [] } = useFamilyDay(childRefs, date);
  const items = onlyPlanned
    ? all.filter((item) => item.events.length > 0 || item.custodyLabel)
    : all;

  if (all.length === 0) return null;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: spacing.sm,
        }}
      >
        <AppText variant="subhead">{title}</AppText>
        <AppText variant="caption" tone="secondary">
          {date.toLocaleDateString(getLocale(), {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </AppText>
      </View>

      {items.length === 0 ? (
        <AppText variant="footnote" tone="muted">
          {t("home.nothingPlanned")}
        </AppText>
      ) : null}

      {items.map((item) => (
        <View
          key={item.childId}
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: spacing.md,
            paddingVertical: spacing.sm,
          }}
        >
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              marginTop: 6,
              backgroundColor: item.childColor ?? colors.primary,
            }}
          />
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {item.childName}
            </AppText>
            {item.events.length === 0 ? (
              <AppText variant="footnote" tone="muted">
                {t("home.nothingPlanned")}
              </AppText>
            ) : (
              item.events.slice(0, 3).map((event) => (
                <View
                  key={event.id}
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <AppText variant="footnote" tone="secondary">
                    {event.start}–{event.end}
                  </AppText>
                  <AppText variant="footnote" numberOfLines={1} style={{ flex: 1 }}>
                    {event.name}
                  </AppText>
                </View>
              ))
            )}
            {item.events.length > 3 ? (
              <AppText variant="caption" tone="muted">
                {t("common.more", { count: `${item.events.length - 3}` })}
              </AppText>
            ) : null}
            {item.custodyLabel ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  marginTop: 2,
                }}
              >
                <Ionicons name="home-outline" size={12} color={colors.inkTertiary} />
                <AppText variant="caption" tone="muted">
                  {item.custodyLabel}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </Card>
  );
}
