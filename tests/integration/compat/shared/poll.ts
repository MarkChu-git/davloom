import { setTimeout as delay } from "node:timers/promises";

/** Runs `check` every `intervalMs` until it passes, and says whether it passed by the deadline. */
export const pollUntil = async (
  check: () => boolean | Promise<boolean>,
  { timeoutMs, intervalMs }: { readonly timeoutMs: number; readonly intervalMs: number },
): Promise<boolean> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) {
      return true;
    }
    if (Date.now() >= deadline) {
      return false;
    }
    await delay(intervalMs);
  }
};
