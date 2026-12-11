/**
 * Whether the browser is leaving this page: the reader typed an address, went back, or followed a
 * link the page does not handle. The browser then cancels what the page is still loading, so a load
 * that fails now failed because the page is going away, not because the network did: it is left to
 * fail, with no way back tried and nobody sent anywhere.
 *
 * `beforeunload` comes before the cancelled loads fail; `pagehide` only once the next page is in.
 * The page listens for `beforeunload` only while it loads something (`watchingLeave`), since a page
 * that always listens may be kept out of the browser's back-forward cache. A leave that does not
 * happen, such as a link that downloads a file, leaves the page where it is: after a while it
 * counts as staying, and a return from the back-forward cache (`pageshow`) counts at once.
 */
let leftAt: number | undefined;
let loading = 0;

/** How long after the browser starts to leave, a page that is still here counts as staying. */
export const LEAVE_WINDOW_MS = 10_000;

const leave = () => {
  leftAt = Date.now();
};

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", () => {
    leftAt = undefined;
  });
}

/** Whether the page is going away (see above). */
export const isLeaving = (): boolean =>
  leftAt !== undefined && Date.now() - leftAt < LEAVE_WINDOW_MS;

/** Runs a load, noting meanwhile when the browser starts to leave the page. */
export const watchingLeave = async <T>(load: () => Promise<T>): Promise<T> => {
  if (typeof window === "undefined") return load();
  if (loading === 0) window.addEventListener("beforeunload", leave);
  loading += 1;
  try {
    return await load();
  } finally {
    loading -= 1;
    if (loading === 0) window.removeEventListener("beforeunload", leave);
  }
};
