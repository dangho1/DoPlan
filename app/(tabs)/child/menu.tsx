import ChildMenu from "@/components/ChildMenu";
import { ChildCalendarSheets } from "@/components/calendar/ChildCalendarSheets";
import { CopyFromChildSheet } from "@/components/CopyFromChildSheet";
import { useChild, useChildren } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { Child } from "@/lib/types";
import { translate } from "@/lib/i18n";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";

export default function ChildMenuScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    childId?: string;
    childName?: string;
    childDob?: string;
    childAvatarUrl?: string;
  }>();

  const childId = typeof params.childId === "string" ? params.childId : "";
  const childName = typeof params.childName === "string" ? params.childName : "";
  const childDob = typeof params.childDob === "string" ? params.childDob : null;
  const childAvatarUrl =
    typeof params.childAvatarUrl === "string" && params.childAvatarUrl.length > 0
      ? params.childAvatarUrl
      : null;

  const { data: currentChild } = useChild(childId || undefined);
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const [copying, setCopying] = useState(false);
  /** Counts up, so the schedule opens afresh every time. */
  const [custody, setCustody] = useState<{ key: number; date: Date } | null>(null);

  const fallbackChild: Child = {
    id: childId,
    name: childName || translate("child.unknown"),
    date_of_birth: childDob,
    avatar_url: childAvatarUrl,
    color: null,
    created_at: "",
    created_by: null,
    currency: null,
    packing_list: [],
    packing_once: {},
  };
  const child = currentChild ?? fallbackChild;

  const childRouteParams = {
    childId,
    childName: child.name,
  };

  return (
    <>
      <ChildMenu
        child={child}
        onCopy={children.some((other) => other.id !== childId) ? () => setCopying(true) : undefined}
        onBack={() => router.back()}
        onCalendar={() =>
          router.push({ pathname: "/child/calendar", params: childRouteParams })
        }
        onEconomics={() =>
          router.push({ pathname: "/child/economics", params: childRouteParams })
        }
        onEdit={() =>
          router.push({ pathname: "/child/child-settings", params: childRouteParams })
        }
        onActivities={() =>
          router.push({ pathname: "/child/activities", params: childRouteParams })
        }
        onContacts={() =>
          router.push({ pathname: "/child/contacts", params: childRouteParams })
        }
        onCustody={() =>
          setCustody((opened) => ({ key: (opened?.key ?? 0) + 1, date: new Date() }))
        }
      />
      {custody ? (
        <ChildCalendarSheets
          key={custody.key}
          child={child}
          childOptions={children.length > 0 ? children : [child]}
          initialDate={custody.date}
          mode="custody"
        />
      ) : null}
      <CopyFromChildSheet
        visible={copying}
        onClose={() => setCopying(false)}
        userId={user?.id}
        target={{ id: childId, name: child.name }}
      />
    </>
  );
}
