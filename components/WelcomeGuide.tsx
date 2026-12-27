import { CalendarSign } from "@/components/CalendarSign";
import { HouseholdQuestion } from "@/components/HouseholdQuestion";
import { AppText, Button, LogoMark } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { tipsInAccount, useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { calculateAge } from "@/lib/dateUtils";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import type { User } from "@supabase/supabase-js";
import { usePathname } from "expo-router";
import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SIGN_WIDTH = 40;

const ADULT = 18;

/**
 * Covers the app the first time somebody signs in: with the question of how the
 * children live, then with the guide, which only tells what goes for them.
 * Whoever has already put away the explanation in the calendar is not new.
 */
export function FirstTimeGuide({ user }: { user: User }) {
  const { colors } = useTheme();
  const inAccount = tipsInAccount(user).some((tip) => tip === "guide" || tip === "calendar");
  const { data: seen } = useSeenTip("guide", user.id);
  const { data: seenCalendar } = useSeenTip("calendar", user.id);
  const markSeen = useMarkTipSeen("guide", user.id);

  // Whoever has children in the app already can say so in the settings, and a
  // child who is about to join a family has nothing to answer.
  const pathname = usePathname();
  const { household } = useHousehold();
  const birthDate: unknown = user.user_metadata?.birth_date;
  const age = typeof birthDate === "string" ? calculateAge(birthDate) : null;
  // What is saved on the phone may be older than an answer on another one.
  const { data: account, isFetching: isReading } = useCurrentUser();
  const wasAsking = useRef(false);
  const isRead = wasAsking.current || (!!account && !isReading);
  const mayAsk = !household && (age === null || age >= ADULT);
  const { data: children, isFetching } = useChildren(user.id);
  const asks = mayAsk && isRead && children?.length === 0;
  // Reading the account again must not take the question away for a moment.
  wasAsking.current = asks;

  const isNew = !(inAccount || seen || seenCalendar);
  if (!asks && !isNew) return null;
  // The children come before the guide.
  if (!asks && pathname === "/start") return null;
  // Not the guide first and then the question.
  const isWaiting = mayAsk && (isReading || (!children && isFetching));

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }]}
    >
      {/* Empty for the moment it takes to know, so that Home does not flash by. */}
      {asks ? (
        <HouseholdQuestion />
      ) : isWaiting ? null : seen === false && seenCalendar === false ? (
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
  const { household, hasCustody: livesApart } = useHousehold();
  const hasCustody = livesApart && household !== "none";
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
        ...(isKid || !hasCustody ? [] : [{ sign: <CalendarSign kind="line" />, text: t("guide.line") }]),
        { sign: <CalendarSign kind="dot" />, text: t("guide.dot") },
        ...(hasCustody
          ? [
              { sign: <CalendarSign kind="handover" />, text: t("guide.handover") },
              { sign: <CalendarSign kind="waiting" />, text: t("guide.waiting") },
            ]
          : [{ sign: icon("ellipsis-horizontal"), text: t("guide.menu") }]),
      ],
    },
    {
      title: t("guide.changeTitle"),
      rows: [
        { sign: icon("hand-left-outline"), text: t("guide.tap") },
        ...(isKid || !hasCustody ? [] : [{ sign: icon("people-outline"), text: t("guide.approve") }]),
        { sign: icon("notifications-outline"), text: t("guide.bell") },
        ...(isKid ? [] : [{ sign: icon("close-circle-outline"), text: t("guide.hold") }]),
      ],
    },
    {
      title: t("guide.findTitle"),
      rows: [
        { sign: icon("checkbox-outline"), text: t("guide.todos") },
        { sign: icon("chatbubble-outline"), text: t(isKid ? "guide.chatKid" : hasCustody ? "guide.chat" : "guide.chatPlain") },
        { sign: icon("person-outline"), text: t(household === "none" ? "guide.profileOwn" : "guide.profile") },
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
