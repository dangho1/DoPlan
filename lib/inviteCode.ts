/** How many letters and digits an invite code has. */
export const CODE_LENGTH = 6;

/** What was typed or pasted as the code is saved: "k7m 4px" is "K7M4PX". */
export const cleanCode = (typed: string): string =>
  typed.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

/** Easier to read out loud and type in two halves. */
export const showCode = (code: string): string => {
  const clean = cleanCode(code);
  return clean.length > 3 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
};

type OpenCode = { child_ids: readonly string[]; role: string };

/** The code that is already out for exactly these children, if there is one. */
export const findCode = <T extends OpenCode>(
  codes: readonly T[],
  childIds: readonly string[],
  role: string,
): T | undefined =>
  codes.find(
    (code) =>
      code.role === role &&
      code.child_ids.length === childIds.length &&
      childIds.every((id) => code.child_ids.includes(id)),
  );

/** Invites from the same person, in the same role, are answered in one go. */
export function groupInvites<T extends { invited_by?: string; inviter_name: string; asKid?: boolean }>(
  invites: readonly T[],
): T[][] {
  const groups = new Map<string, T[]>();
  for (const invite of invites) {
    const key = `${invite.invited_by ?? invite.inviter_name}|${!!invite.asKid}`;
    groups.set(key, [...(groups.get(key) ?? []), invite]);
  }
  return [...groups.values()];
}

/**
 * Your own children with the same name as one you have just been let in to: two
 * parents who started on their own have often added the same child. Only those
 * that nobody else shares.
 */
export const findDoubles = <T extends { id: string; name: string }>(
  mine: readonly T[],
  invitedNames: readonly string[],
  guardians: Readonly<Record<string, readonly unknown[]>>,
): T[] => {
  const plain = (name: string) => name.trim().toLowerCase();
  const names = invitedNames.map(plain);
  return mine.filter(({ id, name }) => names.includes(plain(name)) && guardians[id]?.length === 1);
};

/** Sharing a child with one other adult is free; each one after that is part of Pro. */
export const FREE_OTHER_ADULTS = 1;

/**
 * Whether inviting one more adult to any of these children goes past the free
 * plan. Invitations not answered yet count too, or several could be sent at
 * once; children with an account of their own never do.
 */
export const moreAdultsNeedPro = (
  childIds: readonly string[],
  me: string | undefined,
  guardians: Readonly<Record<string, readonly { userId: string; isKid?: boolean }[] | undefined>>,
  pending: readonly { child_id: string; invited_user_id: string; role?: string | null }[],
): boolean =>
  childIds.some((childId) => {
    const adults = new Set(
      (guardians[childId] ?? [])
        .filter(({ userId, isKid }) => !isKid && userId !== me)
        .map(({ userId }) => userId),
    );
    for (const invite of pending) {
      if (invite.child_id === childId && invite.role !== "child") adults.add(invite.invited_user_id);
    }
    return adults.size >= FREE_OTHER_ADULTS;
  });
