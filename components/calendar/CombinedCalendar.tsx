import { PageTip } from "@/components/PageTip";
import { HouseholdAsk } from "@/components/HouseholdAsk";
import { ScheduleTalks } from "@/components/ScheduleTalks";
import type { AddFormKind } from "@/components/calendar/AddChoices";
import { openTodos } from "@/components/TodoSwipe";
import {
  ChildCalendarSheets,
  type ChildCalendarMode,
} from "@/components/calendar/ChildCalendarSheets";
import { PickedDaysBar } from "@/components/calendar/PickedDaysBar";
import { useOpenOutsideEvent } from "@/components/calendar/useDayActions";
import { PackingSheet } from "@/components/calendar/PackingSheet";
import { HandoverNotesOn } from "@/components/handover/HandoverNotesOn";
import { DayAgenda, type AgendaEvent, type Packing } from "@/components/calendar/DayAgenda";
import { TodoRows } from "@/components/todos/TodoRows";
import { MonthPicker } from "./MonthPicker";
import { ChildFilter, DaysOfMonth, daysByMonth, MonthCard, ShownMonth, TodayButton, capitalized } from "./CalendarParts";
import type { MonthStripHandle } from "./MonthStrip";
import { AppText, Button, EmptyState, Field, IconButton, ScreenHeader, Sheet, SHEET_DISMISS_MS } from "@/components/ui";
import { useIsOffline } from "@/lib/network";
import { useIsKid, useKidChildIds } from "@/hooks/queries/useKids";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useEnsurePro } from "@/hooks/useEnsurePro";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import {
  formatLocalDateKey,
  parseLocalDateInput,
} from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { describePacking, itemsOn } from "@/lib/packing";
import { useSubscription } from "@/lib/subscription";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useChildren } from "@/hooks/queries/useChildren";
import { useShownDays, type ShownDays } from "@/hooks/useShownDays";
import {
  getRangeDates,
  type OverrideRange,
} from "@/lib/calendar/overrideRange";
import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface CombinedCalendarProps {
  onBack?: () => void;
  childId?: string;
  date?: string;
  /** Opens this for `childId` as soon as the calendar has loaded. */
}

type ChildRef = { id: string; name: string };
type CalendarSheet = "menu" | "month" | "search" | { pickChildFor: ChildCalendarMode; date: Date };
type CalendarAction = {
  key: number;
  mode: ChildCalendarMode;
  /** Which of the add forms to begin with. */
  form?: AddFormKind;
  /** Null when the form asks which child it is for. */
  child: ChildRef | null;
  date: Date;
  /** Several days picked in the month. */
  range?: OverrideRange;
  /** More children than `child`, already picked. */
  extraChildIds?: string[];
  /** Your own activity, for no child. */
  personal?: boolean;
  event?: AgendaEvent["source"];
};

export default function CombinedCalendar({ onBack, childId, date }: CombinedCalendarProps) {
  const { colors, spacing } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isPro } = useSubscription();
  const ensurePro = useEnsurePro();
  const { data: user } = useCurrentUser();
  const isKid = useIsKid(childId);
  const { hasCustody } = useHousehold();

  const [selectedDate, setSelectedDate] = useState(
    () => parseLocalDateInput(date ?? "") ?? new Date(),
  );
  // The days picked in the month: one by tapping it, several by dragging. A tap
  // on another day only moves there.
  const [pickedRange, setPickedRange] = useState<OverrideRange | null>(null);
  const [draggingDays, setDraggingDays] = useState(false);
  /** The children picked at the top; none picked shows them all. */
  const [shownChildIds, setShownChildIds] = useState<string[]>([]);
  const [sheet, setSheet] = useState<CalendarSheet>("menu");
  const [sheetVisible, setSheetVisible] = useState(false);
  const [action, setAction] = useState<CalendarAction | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const strip = useRef<MonthStripHandle>(null);
  const clearPickedDays = () => setPickedRange(null);
  const pickDays = (range: OverrideRange) => {
    const from = parseLocalDateInput(range.from);
    if (from) {
      setSelectedDate(from);
      strip.current?.name(from);
    }
    setPickedRange(range);
  };
  const tapDay = (day: string) => {
    // The same day again puts away what came up for it.
    if (pickedRange?.from === day && pickedRange.to === day) {
      clearPickedDays();
      return;
    }
    pickDays({ from: day, to: day });
  };

  const offline = useIsOffline();
  const shownDays = useShownDays({ userId: user?.id, childId, month: selectedDate, shownChildIds });
  const { calendar, hasLoaded, children, pickedPersonal, showsAll, visibleChildren, showsPersonal, childColorMap } =
    shownDays;
  // One child's calendar shows only that child, but its forms offer them all.
  const { data: allChildren } = useChildren(user?.id);
  const kidOf = useKidChildIds();
  const [packing, setPacking] = useState<{
    key: number;
    going: Child[];
    day: string;
    visible: boolean;
  } | null>(null);
  const openOutside = useOpenOutsideEvent();
  const search = useFamilySearch(
    user?.id,
    children.map(({ id, name, color }) => ({ id, name, color })),
    searchTerm,
    false,
  );
  const { refetch } = calendar;
  useFocusEffect(useCallback(() => {
    void refetch();
  }, [refetch]));

  // You need no children to have a calendar; one child's calendar needs that child.
  const hasChildren = children.length > 0;
  const isReady = hasChildren || (hasLoaded && !childId);

  // --- Moving around --------------------------------------------------------

  const showMonthTitle = useRef<(month: Date) => void>(null);
  /** The month scrolled to, which need not be the one with the selected day. */
  const shownMonth = useRef(selectedDate);

  const goToDate = (day: Date) => {
    clearPickedDays();
    setSelectedDate(day);
    strip.current?.goTo(day);
  };

  /** Opens a month at its first day, or at today when it is this month. */
  const goToMonth = (month: Date) => {
    const today = new Date();
    const isThisMonth =
      month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
    goToDate(isThisMonth ? today : month);
  };

  // --- Forms ----------------------------------------------------------------

  const openAction = (
    mode: ChildCalendarMode,
    options: {
      form?: AddFormKind;
      child?: ChildRef;
      date?: Date;
      range?: OverrideRange;
      extraChildIds?: string[];
      personal?: boolean;
      event?: AgendaEvent["source"];
    } = {},
  ) => {
    setAction((previous) => ({
      key: (previous?.key ?? 0) + 1,
      mode,
      form: options.form,
      child: options.child ?? null,
      date: options.date ?? selectedDate,
      range: options.range,
      extraChildIds: options.extraChildIds,
      personal: options.personal,
      event: options.event,
    }));
  };

  const openSheet = (next: CalendarSheet) => {
    setSheet(next);
    setSheetVisible(true);
  };

  const closeSheetThen = (next: () => void) => {
    setSheetVisible(false);
    setTimeout(next, SHEET_DISMISS_MS);
  };

  /** Opens something that concerns one child, asking which one if needed. */
  const selectAction = (mode: ChildCalendarMode, day: Date = selectedDate) => {
    if (!hasChildren) {
      const openOwn = () => openAction(mode, { personal: true, date: day });
      if (sheetVisible) closeSheetThen(openOwn);
      else openOwn();
      return;
    }
    // An imported calendar may also be your own, so that is always asked.
    if (visibleChildren.length !== 1 || (mode === "import" && !childId)) {
      openSheet({ pickChildFor: mode, date: day });
      return;
    }
    const open = () => openAction(mode, { child: visibleChildren[0], date: day });
    if (sheetVisible) closeSheetThen(open);
    else open();
  };

  /** These forms ask for the child themselves when several are shown. */
  const openAddForm = (
    day: Date = selectedDate,
    range?: OverrideRange,
    form?: AddFormKind,
  ) =>
    openAction("add", {
      form,
      range,
      // Children picked at the top are picked in the form too.
      child: visibleChildren.length === 1 || !showsAll ? visibleChildren[0] : undefined,
      extraChildIds: showsAll ? [] : visibleChildren.slice(1).map((child) => child.id),
      personal: pickedPersonal && visibleChildren.length === 0,
      date: day,
    });

  // --- Rendering ------------------------------------------------------------

  /** What the children bring; only guardians change it, and only they are asked to. */
  const packingFor = (ids: string[], day: string): Packing | null => {
    const going = (allChildren ?? []).filter((child) => ids.includes(child.id));
    const mine = going.filter((child) => !kidOf.includes(child.id));
    const text = describePacking(
      going.map((child) => ({ name: child.name.trim(), items: itemsOn(child, day) })),
    );
    if (mine.length === 0) return text ? { text } : null;
    return {
      text,
      onPress: () =>
        setPacking((open) => ({ key: (open?.key ?? 0) + 1, going: mine, day, visible: true })),
    };
  };

  /** A change for one day, filled in with what already differs from the schedule. */
  const changeHandoverFor = (ids: string[], day: Date) => {
    const [first, ...others] = children.filter(
      (child) => ids.includes(child.id) && !kidOf.includes(child.id),
    );
    if (!first) return undefined;
    return () =>
      openAction("override", {
        child: first,
        extraChildIds: others.map((child) => child.id),
        date: day,
      });
  };

  const renderDay = (
    day: Date,
    { getCustodyText, getEventsForDate, getNotesForDate, getTodosDueOn }: ShownDays,
  ) => {
    const dateKey = formatLocalDateKey(day);
    const { custody, handovers, waiting } = getCustodyText(day);
    const dueTodos = getTodosDueOn(dateKey);

    return (
      <DayAgenda
        key={dateKey}
        date={day}
        locale={locale}
        isToday={dateKey === formatLocalDateKey(new Date())}
        showChildNames={visibleChildren.length + (showsPersonal ? 1 : 0) > 1}
        events={getEventsForDate(day)}
        custody={custody}
        handovers={handovers}
        waiting={waiting}
        onOpenWaiting={() => router.push("/inbox")}
        written={<HandoverNotesOn day={dateKey} of={visibleChildren} />}
        packingFor={(ids) => (dateKey < formatLocalDateKey(new Date()) ? null : packingFor(ids, dateKey))}
        changeHandoverFor={(ids) =>
          dateKey < formatLocalDateKey(new Date()) ? undefined : changeHandoverFor(ids, day)
        }
        notes={getNotesForDate(day)}
        onOpenDay={() => (hasChildren ? selectAction("day", day) : openAddForm(day))}
        onOpenEvent={(event) => {
          if (openOutside(event)) return;
          openAction("event", {
            child:
              event.childId === PERSONAL_ID
                ? undefined
                : { id: event.childId, name: event.childName },
            personal: event.childId === PERSONAL_ID,
            date: day,
            event: event.source,
          });
        }}
        onAdd={() => openAddForm(day)}
        todos={dueTodos.length > 0 ? <TodoRows framed todos={dueTodos} /> : undefined}
      />
    );
  };

  const renderMonth = () => {
    return (
      <ScrollView
        scrollEnabled={!draggingDays}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: spacing.page, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
      >
        <HouseholdAsk userId={user?.id} childId={childId} />
        <ScheduleTalks userId={user?.id} childId={childId} onlyShows />
        {/* Rolls away with the month when you read further down. */}
        {children.length > 1 || (hasChildren && !childId) ? (
          <View style={{ marginHorizontal: -spacing.page }}>
            <ChildFilter
              shownDays={shownDays}
              childId={childId}
              shownChildIds={shownChildIds}
              onChange={setShownChildIds}
            />
          </View>
        ) : null}
        <MonthCard
          ref={strip}
          shownDays={shownDays}
          userId={user?.id}
          childId={childId}
          shownChildIds={shownChildIds}
          selectedDate={selectedDate}
          pickedRange={pickedRange}
          locale={locale}
          dragging={draggingDays}
          left={spacing.page}
          onTapDay={tapDay}
          onDragStart={() => setDraggingDays(true)}
          onDragDays={pickDays}
          onDragEnd={() => setDraggingDays(false)}
          onShowMonth={(month) => {
            shownMonth.current = month;
            showMonthTitle.current?.(month);
          }}
        />
        <PageTip
          tip="calendar"
          color={childColorMap[children[0]?.id]?.color}
          style={{ marginTop: spacing.sm }}
        />
        {daysByMonth(pickedRange ? getRangeDates(pickedRange) : [selectedDate]).map((days) => (
          <DaysOfMonth
            key={`${days[0].getFullYear()}-${days[0].getMonth()}`}
            userId={user?.id}
            childId={childId}
            month={days[0]}
            shownChildIds={shownChildIds}
          >
            {(month) => days.map((day) => renderDay(day, month))}
          </DaysOfMonth>
        ))}
      </ScrollView>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ShownMonth ref={showMonthTitle} initial={selectedDate}>
          {(month) => (
            <ScreenHeader
                // One low line, as the days under the month need the room.
                title={capitalized(
                  month.toLocaleDateString(locale, { month: "long", year: "numeric" }),
                )}
                subtitle={childId ? children[0]?.name : undefined}
                onTitlePress={() => openSheet("month")}
                titleHint={t("calendar.chooseMonth")}
                showBack={!!onBack}
                onBack={onBack}
                style={{ paddingTop: 0, paddingBottom: spacing.xs }}
                right={
                  <>
                    {isReady ? (
                      <IconButton
                        icon="ellipsis-horizontal"
                        label={t("calendar.more")}
                        onPress={() => openSheet("menu")}
                      />
                    ) : null}
                    <TodayButton onPress={() => goToDate(new Date())} />
                  </>
                }
              />
          )}
        </ShownMonth>
      </View>

      {isReady ? (
        renderMonth()
      ) : calendar.isPending && offline ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={t("offline.nothingSaved")}
          message={t("offline.nothingSavedBody")}
        />
      ) : calendar.isPending ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <EmptyState
          icon="alert-circle-outline"
          title={t("calendar.loadError")}
          message={t("calendar.retryHint")}
          actionLabel={t("calendar.retry")}
          onAction={() => void refetch()}
        />
      )}

      {isReady && pickedRange && !draggingDays ? (
        <PickedDaysBar
          range={pickedRange}
          onChoose={(form) =>
            openAddForm(
              selectedDate,
              pickedRange.from === pickedRange.to ? undefined : pickedRange,
              form,
            )
          }
          onClose={clearPickedDays}
        />
      ) : null}

      <Sheet
        visible={sheetVisible}
        title={t(
          sheet === "menu"
            ? "tab.calendar"
            : sheet === "month"
              ? "calendar.chooseMonth"
              : sheet === "search"
                ? "calendar.search"
                : "calendar.chooseChild",
        )}
        onClose={() => setSheetVisible(false)}
        contentStyle={{ gap: spacing.sm }}
      >
        {sheet === "menu" ? (
          <>
            {hasChildren ? (
              <Button
                label={t("calendar.search")}
                icon="search-outline"
                variant="secondary"
                onPress={() => {
                  setSearchTerm("");
                  setSheet("search");
                }}
              />
            ) : null}
            <Button
              label={t("todo.title")}
              icon="checkbox-outline"
              variant="secondary"
              onPress={() => {
                setSheetVisible(false);
                openTodos();
              }}
            />
            {hasChildren && hasCustody ? (
              <Button
                label={t("packing.all")}
                icon="bag-handle-outline"
                variant="secondary"
                onPress={() => {
                  setSheetVisible(false);
                  router.push("/packing");
                }}
              />
            ) : null}
            {isKid ? null : (
              <>
                {hasChildren && hasCustody ? (
                  <Button
                    label={t("calendar.custodyTitle")}
                    icon="people-outline"
                    variant="secondary"
                    onPress={() => selectAction("custody")}
                  />
                ) : null}
                <Button
                  label={t("calendar.import")}
                  icon="download-outline"
                  variant="secondary"
                  onPress={() => {
                    if (isPro) selectAction("import");
                    else closeSheetThen(() => void ensurePro());
                  }}
                />
              </>
            )}
          </>
        ) : sheet === "month" ? (
          <MonthPicker
            key={String(sheetVisible)}
            value={shownMonth.current}
            locale={locale}
            onPick={(month) => {
              goToMonth(month);
              setSheetVisible(false);
            }}
          />
        ) : sheet === "search" ? (
          <>
            <Field
              label=""
              value={searchTerm}
              onChangeText={setSearchTerm}
              placeholder={t("home.searchHint")}
              icon="search-outline"
              autoCapitalize="none"
              autoFocus
              containerStyle={{ marginBottom: 0 }}
            />
            {search.data?.events.map((event) => (
              <Pressable
                key={event.id}
                accessibilityRole="button"
                onPress={() => {
                  // Never land on a day where the filter hides what was found.
                  if (!shownChildIds.includes(event.childId)) setShownChildIds([]);
                  goToDate(new Date(event.startTime));
                  setSheetVisible(false);
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}
              >
                <Ionicons name={event.recurring ? "repeat-outline" : "calendar-outline"} size={18} color={colors.primary} />
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {event.name}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {event.childName} · {new Date(event.startTime).toLocaleDateString(locale)}
                </AppText>
              </Pressable>
            ))}
            {search.data?.contacts.map((contact) => (
              <Pressable
                key={`contact-${contact.id}`}
                accessibilityRole="button"
                onPress={() => {
                  setSheetVisible(false);
                  router.push({
                    pathname: "/child/contacts",
                    params: { childId: contact.childId, childName: contact.childName },
                  });
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}
              >
                <Ionicons name="people-outline" size={18} color={colors.primary} />
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {contact.name}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {contact.role}
                </AppText>
              </Pressable>
            ))}
            {search.message ? (
              <AppText variant="footnote" tone="secondary">{t(search.message)}</AppText>
            ) : null}
          </>
        ) : (
          <>
            {children.map((child) => (
              <Button
                key={child.id}
                label={child.name}
                variant="secondary"
                onPress={() => closeSheetThen(() => openAction(sheet.pickChildFor, { child, date: sheet.date }))}
              />
            ))}
            {sheet.pickChildFor === "import" && !childId ? (
              <>
                <Button
                  label={t("personal.onlyMe")}
                  variant="secondary"
                  onPress={() => closeSheetThen(() => openAction("import", { personal: true, date: sheet.date }))}
                />
                <AppText variant="footnote" tone="secondary">{t("personal.hint")}</AppText>
              </>
            ) : null}
          </>
        )}
      </Sheet>

      {packing ? (
        <PackingSheet
          key={`packing-${packing.key}`}
          going={packing.going}
          day={packing.day}
          visible={packing.visible}
          onClose={() => setPacking({ ...packing, visible: false })}
          userId={user?.id}
        />
      ) : null}

      {action ? (
        <ChildCalendarSheets
          key={`action-${action.key}`}
          child={action.child}
          childOptions={childId && allChildren?.length ? allChildren : children}
          initialDate={action.date}
          initialRange={action.range}
          initialExtraChildIds={action.extraChildIds}
          personal={action.personal}
          offerPersonal={!childId}
          mode={action.mode}
          initialForm={action.form}
          event={action.event}
        />
      ) : null}
    </View>
  );
}
