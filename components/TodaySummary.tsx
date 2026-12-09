import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { useTodayFamily } from "@/hooks/queries/useTodayFamily";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { AppText, Card } from "./ui";

type ChildRef = { id: string; name: string; color: string | null };

/**
 * “Today across the family” summary (DOP-117): one card that answers what is
 * happening for each child today, including custody handovers.
 */
export function TodaySummary({ childRefs }: { childRefs: ChildRef[] }) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const { data: items = [] } = useTodayFamily(childRefs);

  if (items.length === 0) return null;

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
        <AppText variant="subhead">{t("home.today")}</AppText>
        <AppText variant="caption" tone="secondary">
          {new Date().toLocaleDateString(getLocale(), {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </AppText>
      </View>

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
                +{item.events.length - 3} more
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
