/** A question to everyone in a chat, with what to choose between. */
export type Poll = {
  id: string;
  created_by: string | null;
  question: string;
  options: string[];
  /** One person can vote for several. */
  multiple: boolean;
  closed_at: string | null;
  /** One for each person who has voted; `choices` are places in `options`, from 1. */
  poll_votes: { user_id: string; choices: number[] }[];
};

export const MAX_OPTIONS = 10;

/** What is left to choose between: nothing empty and nothing twice. */
export const cleanOptions = (options: readonly string[]) =>
  options
    .map((option) => option.trim())
    .filter(
      (option, index, all) =>
        option && all.findIndex((other) => other.toLowerCase() === option.toLowerCase()) === index,
    );

/** The fields to write in: there is always an empty one last, until there are enough. */
export const withEmptyLast = (options: readonly string[]) =>
  options.length < MAX_OPTIONS && options[options.length - 1]?.trim() ? [...options, ""] : [...options];

/** What this person votes for after a tap: a second tap takes the vote back. */
export function toggleChoice(current: readonly number[], choice: number, multiple: boolean) {
  if (current.includes(choice)) return current.filter((other) => other !== choice);
  return multiple ? [...current, choice].sort((a, b) => a - b) : [choice];
}

/** The poll as it looks once this person has voted for `choices`. */
export function withVote(poll: Poll, userId: string, choices: number[]): Poll {
  const others = poll.poll_votes.filter((vote) => vote.user_id !== userId);
  return {
    ...poll,
    poll_votes: choices.length > 0 ? [...others, { user_id: userId, choices }] : others,
  };
}

/** Who voted for each, and how much of everyone who voted that is. */
export function countVotes(poll: Poll) {
  const voters = poll.poll_votes.length;
  const rows = poll.options.map((label, index) => {
    const userIds = poll.poll_votes
      .filter(({ choices }) => choices.includes(index + 1))
      .map(({ user_id }) => user_id);
    return { label, choice: index + 1, userIds, share: voters ? userIds.length / voters : 0 };
  });
  const most = Math.max(...rows.map(({ userIds }) => userIds.length));
  return {
    voters,
    rows: rows.map((row) => ({ ...row, leads: most > 0 && row.userIds.length === most })),
  };
}
