import { FADED } from "@/constants/theme";
import React from "react";
import { View } from "react-native";
import { AppText, LinkedText, Button, Card } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { describeRequestDays } from "@/components/calendar/requestText";
import { getOverrideAssignee, type OverrideRequestGroup } from "@/lib/calendar/custodyRequests";
import { useLanguage } from "@/lib/i18n";

interface OverrideRequestCardProps {
  /** The day, or the days asked for together. */
  group: OverrideRequestGroup;
  childName: string;
  /** Who sent it (shown to the person who has to decide). */
  requesterName: string;
  /** Resolves a guardian id to a display name. */
  nameOf: (userId: string) => string | undefined;
  /**
   * `incoming`: the other guardian asked, I decide. `outgoing`: I asked.
   * `lapsed`: whoever asked has left the child or deleted their account.
   */
  mode: "incoming" | "outgoing" | "lapsed";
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
  group,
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
  const { t } = useLanguage();
  const [request] = group.requests;
  const { days: dateLabel, times } = describeRequestDays(group);

  const assignee = getOverrideAssignee(
    request,
    (userId) => nameOf(userId) ?? t("child.guardian"),
  );
  const who = assignee.kind === "none" ? t("custody.noOne") : assignee.name;
  const windowLabel = times ? ` · ${times}` : "";

  const title =
    mode !== "outgoing"
      ? t("custody.requestIncoming", { name: requesterName, child: childName, date: dateLabel })
      : t("custody.requestOutgoing", { child: childName, date: dateLabel });

  const detail = request.is_removal
    ? t("custody.requestRemoval", { child: childName })
    : `${t("custody.requestAssignee", { child: childName, who })}${windowLabel}`;

  return (
    <Card
      style={
        mode === "lapsed"
          ? { opacity: FADED }
          : { borderColor: colors.primary, backgroundColor: colors.primarySoft }
      }
      accessibilityLabel={`${title}. ${detail}`}
    >
      <AppText variant="callout" weight="600">
        {title}
      </AppText>
      <AppText variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
        {detail}
      </AppText>
      {request.note ? (
        <LinkedText
          variant="footnote"
          tone="muted"
          style={{ marginTop: 2 }}
          text={`“${request.note}”`}
        />
      ) : null}

      {mode === "lapsed" ? (
        <AppText variant="caption" tone="secondary" style={{ marginTop: 4 }}>
          {t("inbox.lapsed")}
        </AppText>
      ) : (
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
      )}
    </Card>
  );
}
