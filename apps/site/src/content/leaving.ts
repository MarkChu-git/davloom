/**
 * Whether the browser is leaving this page: the reader typed an address, went back, or followed a
 * link the page does not handle. The browser then cancels what the page is still loading, so a load
 * that fails now may have failed because the page is going away, not because the network did.
 *
 * `beforeunload` comes before the cancelled loads fail; `pagehide` only once the next page is in.
 * The page listens for `beforeunload` only while it loads something (`watchingLeave`), since a page
 * that always listens may be kept out of the browser's back-forward cache. A `beforeunload` is no
 * proof of a leave: a link that downloads a file, a `mailto:` link, or another handler that keeps
 * the page all leave it where it is, and none of them says so. So a load that fails then waits a
 * moment (`staysAfterLeave`): a page the browser really leaves is gone by then, and a page that is
 * still here goes on as after any failure. A return from the back-forward cache (`pageshow`)
 * counts as staying at once.
 */
let leftAt: number | undefined;
let hidden = false;
let loading = 0;

/** How long after the browser starts to leave, a page that is still here counts as staying. */
export const LEAVE_WINDOW_MS = 10_000;

/**
 * How long a load that failed while the browser started to leave waits to see whether the page
 * goes. A leave cancels the page's loads as the next page is asked for, and the browser drops this
 * page once that answers, well within this.
 */
export const STAY_CHECK_MS = 2_000;

const leave = () => {
  leftAt = Date.now();
};

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    leave();
    hidden = true;
  });
  window.addEventListener("pageshow", () => {
    leftAt = undefined;
    hidden = false;
  });
}

/** Whether the page is going away (see above). */
export const isLeaving = (): boolean =>
  leftAt !== undefined && Date.now() - leftAt < LEAVE_WINDOW_MS;

/**
 * Whether the page stays, after a load failed: at once when the browser is not leaving it, and
 * otherwise once a moment has passed, when a page still here has stayed and stops counting as
 * leaving. A page the browser left never hears the answer.
 */
export const staysAfterLeave = async (): Promise<boolean> => {
  if (!isLeaving()) return true;
  const started = leftAt;
  await new Promise((resolve) => setTimeout(resolve, STAY_CHECK_MS));
  if (hidden) return false;
  if (leftAt === started) leftAt = undefined;
  return true;
};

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
