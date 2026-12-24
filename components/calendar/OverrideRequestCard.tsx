import React from "react";
import { View } from "react-native";
import { AppText, Button, Card } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { getOverrideAssignee } from "@/lib/calendar/custodyRequests";
import type { CustodyOverrideRequest } from "@/lib/calendar/types";
import { parseLocalDateInput } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";

interface OverrideRequestCardProps {
  request: CustodyOverrideRequest;
  childName: string;
  /** Who sent it (shown to the person who has to decide). */
  requesterName: string;
  /** Resolves a guardian id to a display name. */
  nameOf: (userId: string) => string | undefined;
  /** `incoming`: the other guardian asked, I decide. `outgoing`: I asked. */
  mode: "incoming" | "outgoing";
  busy?: boolean;
  onApprove?: () => void;
  onDecline?: () => void;
  onWithdraw?: () => void;
  /** Opens the form for suggesting another time back. */
  onSuggestTime?: () => void;
}

/**
 * A pending "change who has the child on this day" request (DOP-139): the
 * other guardian approves or declines it right where they look at the
 * calendar, the requester can withdraw it.
 */
export function OverrideRequestCard({
  request,
  childName,
  requesterName,
  nameOf,
  mode,
  busy = false,
  onApprove,
  onDecline,
  onWithdraw,
  onSuggestTime,
}: OverrideRequestCardProps) {
  const { colors, spacing } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";

  const day = parseLocalDateInput(request.date.slice(0, 10));
  const dateLabel = day
    ? day.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })
    : request.date;

  const assignee = getOverrideAssignee(
    request,
    (userId) => nameOf(userId) ?? t("child.guardian"),
  );
  const who = assignee.kind === "none" ? t("custody.noOne") : assignee.name;
  const windowLabel =
    request.start_time && request.end_time
      ? ` · ${request.start_time.slice(0, 5)}–${request.end_time.slice(0, 5)}`
      : "";

  const title =
    mode === "incoming"
      ? t("custody.requestIncoming", { name: requesterName, child: childName, date: dateLabel })
      : t("custody.requestOutgoing", { child: childName, date: dateLabel });

  const detail = request.is_removal
    ? t("custody.requestRemoval", { child: childName })
    : `${t("custody.requestAssignee", { child: childName, who })}${windowLabel}`;

  return (
    <Card
      style={{ borderColor: colors.primary, backgroundColor: colors.primarySoft }}
      accessibilityLabel={`${title}. ${detail}`}
    >
      <AppText variant="callout" weight="600">
        {title}
      </AppText>
      <AppText variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
        {detail}
      </AppText>
      {request.note ? (
        <AppText variant="footnote" tone="muted" style={{ marginTop: 2 }}>
          “{request.note}”
        </AppText>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md }}>
        {mode === "incoming" ? (
          <>
            <Button
              label={t("custody.approve")}
              size="sm"
              fullWidth={false}
              loading={busy}
              onPress={onApprove}
            />
            <Button
              label={t("custody.decline")}
              size="sm"
              variant="secondary"
              fullWidth={false}
              disabled={busy}
              onPress={onDecline}
            />
            {onSuggestTime && !request.is_removal ? (
              <Button
                label={t("inbox.suggestTime")}
                size="sm"
                variant="secondary"
                fullWidth={false}
                disabled={busy}
                onPress={onSuggestTime}
              />
            ) : null}
          </>
        ) : (
          <Button
            label={t("custody.withdraw")}
            size="sm"
            variant="secondary"
            fullWidth={false}
            loading={busy}
            onPress={onWithdraw}
          />
        )}
      </View>
    </Card>
  );
}
