import { CalendarSign } from "@/components/CalendarSign";
import { LinkedInvite } from "@/components/CodeSheet";
import { HouseholdQuestion } from "@/components/HouseholdQuestion";
import { StartGuide } from "@/components/StartGuide";
import { AppText, Button, LogoMark } from "@/components/ui";
import { useMyChildInvites } from "@/hooks/queries/useChildInvites";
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
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SIGN_WIDTH = 40;

const ADULT = 18;

/**
 * Covers the app the first time somebody signs in, so that none of it can be
 * passed by: how the children live, which they are, and then the guide, which
 * only tells what goes for them.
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
  const { household } = useHousehold();
  const birthDate: unknown = user.user_metadata?.birth_date;
  const age = typeof birthDate === "string" ? calculateAge(birthDate) : null;
  // What is saved on the phone may be older than an answer on another one.
  const { data: account, isFetching, refetch } = useCurrentUser();
  const {
    data: children,
    isFetching: isFetchingChildren,
    refetch: refetchChildren,
  } = useChildren(user.id);
  const {
    data: invites,
    isFetching: isFetchingInvites,
    refetch: refetchInvites,
  } = useMyChildInvites();
  const isNew = !(inAccount || seen || seenCalendar);
  const [hasChecked, setHasChecked] = useState(false);
  const checks = isNew && seen === false && seenCalendar === false;
  useEffect(() => {
    if (!checks) return;
    // What is already on its way will do.
    const once = { cancelRefetch: false };
    void Promise.all([refetch(once), refetchChildren(once), refetchInvites(once)]).finally(() =>
      setHasChecked(true),
    );
  }, [checks, refetch, refetchChildren, refetchInvites]);
  const isReading = isFetching || (isNew && !hasChecked);
  const wasAsking = useRef(false);
  const isRead = wasAsking.current || (!!account && !isReading);
  const mayAsk = !household && (age === null || age >= ADULT);
  const asks = mayAsk && isRead && children?.length === 0;
  // Reading the account again must not take the question away for a moment.
  wasAsking.current = asks;

  // Whoever has children adds them before anything else, also when the app was
  // closed halfway. Children somebody has invited you to are there to say yes to.
  const [adding, setAdding] = useState(false);
  const [hasAdded, setHasAdded] = useState(false);
  const [asksAgain, setAsksAgain] = useState(false);
  const hasChildrenToAdd = !!household && household !== "none";
  const addsLater =
    isNew &&
    isRead &&
    !hasAdded &&
    hasChildrenToAdd &&
    children?.length === 0;
  // The first child is saved before the last step is done.
  const wasAdding = useRef(false);
  const adds = !asks && !asksAgain && (adding || addsLater || wasAdding.current);
  wasAdding.current = adds;

  if (!asks && !asksAgain && !adds && !isNew) return <LinkedInvite />;
  // Not the guide first and then a question.
  const isWaiting =
    !adds &&
    ((mayAsk && (isReading || (!children && isFetchingChildren))) ||
      (!hasAdded &&
        hasChildrenToAdd &&
        (isReading || (!children && isFetchingChildren) || (!invites && isFetchingInvites))));

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }]}
    >
      {/* Empty for the moment it takes to know, so that Home does not flash by. */}
      {asks || asksAgain ? (
        <HouseholdQuestion
          onSaved={(answer) => {
            setAsksAgain(false);
            setAdding(answer !== "none");
          }}
        />
      ) : adds ? (
        <StartGuide
          opensLinks
          onBack={() => {
            setAdding(false);
            setAsksAgain(true);
          }}
          onDone={() => {
            wasAdding.current = false;
            setAdding(false);
            setHasAdded(true);
          }}
        />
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
  const showsLine = !isKid && hasCustody;
  const pages: { title: string; rows: { sign: React.ReactNode; text: string }[] }[] = [
    {
      title: t("guide.readTitle"),
      rows: [
        // A child's own account has no days of its own.
        ...(showsLine ? [{ sign: <CalendarSign kind="line" />, text: t("guide.line") }] : []),
        household === "none"
          ? { sign: <CalendarSign kind="dot" />, text: t("guide.dot") }
          : { sign: <CalendarSign kind="dots" />, text: t(showsLine ? "guide.dotSame" : "guide.dotColour") },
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
      </View>
    </View>
  );
}
