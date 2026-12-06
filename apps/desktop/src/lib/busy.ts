/** How long a busy state the user asked for stays on screen, at the least. */
export const MIN_BUSY_MS = 500;

/** Resolves with `work`, but never sooner than `ms`. A check that returns in a
 * few milliseconds otherwise flashes its spinner and label too briefly to
 * read, and the button looks as if it did nothing. Use it only for actions
 * the user started; quiet background checks should not wait. */
export async function atLeast<T>(work: Promise<T>, ms = MIN_BUSY_MS): Promise<T> {
  const [result] = await Promise.allSettled([
    work,
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
  if (result.status === 'rejected') throw result.reason;
  return result.value;
}
