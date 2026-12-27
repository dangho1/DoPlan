import { CalendarSign } from "@/components/CalendarSign";
import { AppText, Button, LogoMark } from "@/components/ui";
import { useIsKid } from "@/hooks/queries/useKids";
import { tipsInAccount, useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import type { User } from "@supabase/supabase-js";
import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SIGN_WIDTH = 40;

/**
 * Covers the app with the guide the first time somebody signs in. Whoever has
 * already put away the explanation in the calendar is not new.
 */
export function FirstTimeGuide({ user }: { user: User }) {
  const { colors } = useTheme();
  const inAccount = tipsInAccount(user).some((tip) => tip === "guide" || tip === "calendar");
  const { data: seen } = useSeenTip("guide", user.id);
  const { data: seenCalendar } = useSeenTip("calendar", user.id);
  const markSeen = useMarkTipSeen("guide", user.id);
  if (inAccount || seen || seenCalendar) return null;

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }]}
    >
      {/* Empty for the moment it takes to know, so that Home does not flash by. */}
      {seen === false && seenCalendar === false ? (
        <WelcomeGuide onDone={() => markSeen.mutate()} />
      ) : null}
    </View>
  );
}

/** What the app can do and how, on three short pages. */
export function WelcomeGuide({ onDone, again = false }: { onDone: () => void; again?: boolean }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isKid = useIsKid();
  const pager = useRef<ScrollView>(null);
  const [page, setPage] = useState(0);

  const icon = (name: keyof typeof Ionicons.glyphMap) => (
    <Ionicons name={name} size={26} color={colors.primary} />
  );
  const pages: { title: string; rows: { sign: React.ReactNode; text: string }[] }[] = [
    {
      title: t("guide.readTitle"),
      rows: [
        // A child's own account has no days of its own.
        ...(isKid ? [] : [{ sign: <CalendarSign kind="line" />, text: t("guide.line") }]),
        { sign: <CalendarSign kind="dot" />, text: t("guide.dot") },
        { sign: <CalendarSign kind="handover" />, text: t("guide.handover") },
        { sign: <CalendarSign kind="waiting" />, text: t("guide.waiting") },
      ],
    },
    {
      title: t("guide.changeTitle"),
      rows: [
        { sign: icon("hand-left-outline"), text: t("guide.tap") },
        ...(isKid ? [] : [{ sign: icon("people-outline"), text: t("guide.approve") }]),
        { sign: icon("notifications-outline"), text: t("guide.bell") },
        ...(isKid ? [] : [{ sign: icon("close-circle-outline"), text: t("guide.hold") }]),
      ],
    },
    {
      title: t("guide.findTitle"),
      rows: [
        { sign: icon("checkbox-outline"), text: t("guide.todos") },
        { sign: icon("chatbubble-outline"), text: t(isKid ? "guide.chatKid" : "guide.chat") },
        { sign: icon("person-outline"), text: t("guide.profile") },
        ...(again ? [] : [{ sign: icon("settings-outline"), text: t("guide.again") }]),
      ],
    },
  ];
  const isLast = page === pages.length - 1;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.canvas,
        paddingTop: insets.top + spacing.xl,
        paddingBottom: Math.max(insets.bottom, spacing.lg),
      }}
    >
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        onMomentumScrollEnd={({ nativeEvent }) =>
          setPage(Math.round(nativeEvent.contentOffset.x / width))
        }
      >
        {pages.map(({ title, rows }, index) => (
          <ScrollView
            key={title}
            style={{ width }}
            // Only the page in sight is read out.
            accessibilityElementsHidden={index !== page}
            importantForAccessibility={index === page ? "auto" : "no-hide-descendants"}
            showsVerticalScrollIndicator={false}
            // Low on the screen, near the button.
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "flex-end",
              padding: spacing.xl,
              gap: spacing.xl,
              maxWidth: 640,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <LogoMark size={44} />
            <AppText variant="title" accessibilityRole="header">
              {title}
            </AppText>
            {rows.map(({ sign, text }) => (
              <View
                key={text}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg }}
              >
                <View style={{ width: SIGN_WIDTH, alignItems: "center" }}>{sign}</View>
                <AppText variant="body" style={{ flex: 1 }}>
                  {text}
                </AppText>
              </View>
            ))}
          </ScrollView>
        ))}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: spacing.xl,
          gap: spacing.sm,
          maxWidth: 640,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <View
          accessible
          accessibilityLabel={t("start.step", { step: String(page + 1), of: String(pages.length) })}
          style={{
            flexDirection: "row",
            justifyContent: "center",
            gap: spacing.sm,
            paddingVertical: spacing.md,
          }}
        >
          {pages.map(({ title }, index) => (
            <View
              key={title}
              style={{
                width: index === page ? 20 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: index === page ? colors.primary : colors.lineStrong,
              }}
            />
          ))}
        </View>
        <Button
          label={t(!isLast ? "start.next" : again ? "common.done" : "start.begin")}
          size="lg"
          onPress={() => {
            if (isLast) return onDone();
            setPage(page + 1);
            pager.current?.scrollTo({ x: (page + 1) * width, animated: true });
          }}
        />
        {/* Keeps its place on the last page, so the button stays under the finger. */}
        <View
          style={{ opacity: isLast ? 0 : 1 }}
          pointerEvents={isLast ? "none" : "auto"}
          accessibilityElementsHidden={isLast}
          importantForAccessibility={isLast ? "no-hide-descendants" : "auto"}
        >
          <Button label={t("guide.skip")} variant="ghost" onPress={onDone} />
        </View>
      </View>
    </View>
  );
}
