/** A day that somebody has asked to change, until it is answered. */
export const waitingDayStyle = (warning: string) => ({
  backgroundColor: `${warning}33`,
  borderWidth: 1.5,
  borderStyle: "dashed" as const,
  borderColor: warning,
});
