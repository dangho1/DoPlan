/**
 * Waits for all of them, and only then fails with the first that went wrong.
 * With `Promise.all` the rest would still be on their way when it is told.
 */
export async function allOf<T>(promises: readonly Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(promises);
  return results.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}
