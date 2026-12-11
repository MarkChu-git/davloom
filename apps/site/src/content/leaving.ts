/**
 * Whether the browser is leaving this page: the reader typed an address, went back, or followed a
 * link the page does not handle. The browser then cancels what the page is still loading, so a load
 * that fails now may have failed because the page is going away, not because the network did.
 *
 * `beforeunload` comes before the cancelled loads fail; `pagehide` only once the next page is in.
 * WebKit sends `beforeunload` only once the next page answers, long after it cancelled the loads,
 * so the Navigation API's `navigate` to another document counts as the start of a leave as well.
 * The page listens for `beforeunload` and `navigate` only while it loads something (`watchingLeave`) or the router
 * moves (`watchingLeaveDuringMoves`), since a page that always listens may be kept out of the
 * browser's back-forward cache. A `beforeunload` is no proof of a leave: a link that downloads a
 * file, a `mailto:` link, or another handler that keeps the page all leave it where it is, and none
 * of them says so. So a leave that has not hidden the page after `STAY_CHECK_MS` is over, and a load
 * that failed during it waits that long (`staysAfterLeave`): a page the browser really leaves is
 * gone by then, and a page that is still here goes on as after any failure. A return from the
 * back-forward cache (`pageshow`) counts as staying at once.
 */
let leave = 0;
let leaves = 0;
let hidden = false;
let loading = 0;
/**
 * Whether a leave started that the page has not shown it stayed after: the reader has not pressed
 * a pointer or a key on it since, and it has not come back from the back-forward cache.
 */
let unsure = false;
let markStayed = (): void => undefined;
let stayed = Promise.resolve();

/** The page has shown it stayed. */
const stay = () => {
  unsure = false;
  window.removeEventListener("pointerdown", stay, true);
  window.removeEventListener("keydown", stay, true);
  markStayed();
};
let navigating = false;

/**
 * How long the start of a leave lasts when the page stays. A leave cancels the page's loads as the
 * next page is asked for, and the browser drops this page once that answers, well within this.
 */
export const STAY_CHECK_MS = 2_000;

/**
 * The note TanStack Router keeps in the tab's storage once it has reloaded the page for a route's
 * script that failed to import (`lazyRouteComponent`), so that it reloads only once for each
 * failure. WebKit cancels a page's imports as soon as the browser starts to leave it, with these
 * words; the router would then reload the page the reader is leaving and pull them back to it.
 * So a leave writes the note first, marked as its own, and takes it away again when the page
 * stays and on the next page, where the router's own reload after a deploy works as before.
 * Chromium and Firefox keep a page's loads until the next page is in, and need none of it.
 */
export const ROUTER_RELOAD_NOTE = "tanstack_router_reload:Importing a module script failed.";
const OWN_NOTE = "leave";

/** Writes the router's note as the page's own, or takes back the one it wrote. */
const ownNote = (write: boolean) => {
  try {
    const storage = window.sessionStorage;
    const note = storage.getItem(ROUTER_RELOAD_NOTE);
    if (write && note === null) storage.setItem(ROUTER_RELOAD_NOTE, OWN_NOTE);
    if (!write && note === OWN_NOTE) storage.removeItem(ROUTER_RELOAD_NOTE);
  } catch {
    // A browser with the tab's storage turned off throws, and keeps no note to write or take back.
  }
};

/** The start of a leave, while the page loads something or moves. */
const startLeave = () => {
  if (!unsure) {
    unsure = true;
    stayed = new Promise((resolve) => {
      markStayed = resolve;
    });
    window.addEventListener("pointerdown", stay, true);
    window.addEventListener("keydown", stay, true);
  }
  const started = ++leaves;
  leave = started;
  ownNote(true);
  setTimeout(() => {
    // A newer leave found the note written and keeps it until its own moment has passed.
    if (leave !== started) return;
    if (!hidden) leave = 0;
    ownNote(false);
  }, STAY_CHECK_MS);
};

if (typeof window !== "undefined") {
  ownNote(false);
  window.addEventListener("pagehide", () => {
    hidden = true;
  });
  window.addEventListener("pageshow", () => {
    leave = 0;
    hidden = false;
    ownNote(false);
    stay();
  });
}

/** Whether the page is going away (see above). */
export const isLeaving = (): boolean => leave !== 0 || hidden;

/**
 * Whether the page stays, after a load failed: at once when the browser is not leaving it, and
 * otherwise once a leave would be over, when a page still here has stayed. A page the browser left
 * never hears the answer.
 */
export const staysAfterLeave = async (): Promise<boolean> => {
  if (!isLeaving()) return true;
  await new Promise((resolve) => setTimeout(resolve, STAY_CHECK_MS));
  return !hidden;
};

/**
 * Whether a load that failed may fall back to loading the whole page, which would replace whatever
 * page the browser is on its way to. At once when no leave started since the reader last acted on
 * the page. Otherwise time proves nothing: WebKit cancels the page's loads as the leave starts but
 * hides the page only once the next one answers, which a slow server can make take longer than any
 * wait. So once a leave would be over, the load runs again (`retry`): when it comes, the page needs
 * no fallback; when it fails again, the fallback waits until the page shows it stayed (the reader
 * presses a pointer or a key on it). A page the browser left never hears the answer.
 */
export const fallsBackAfterLeave = async (retry: () => Promise<unknown>): Promise<boolean> => {
  if (!unsure && !hidden) return true;
  if (!(await staysAfterLeave())) return new Promise<never>(() => undefined);
  try {
    await retry();
    return false;
  } catch {
    await stayed;
    return true;
  }
};

/** A move to another document, which starts a leave, unlike a move within this page. */
const leavesDocument = (event: Event) => {
  const destination: unknown = Reflect.get(event, "destination");
  if (destination instanceof Object && Reflect.get(destination, "sameDocument") === false) {
    startLeave();
  }
};

/** Listens for the start of a leave while the page loads anything or moves, and only then. */
const listen = () => {
  const change = loading > 0 || navigating ? "addEventListener" : "removeEventListener";
  window[change]("beforeunload", startLeave);
  // Browsers without the Navigation API have only `beforeunload`.
  (window as { navigation?: EventTarget }).navigation?.[change]("navigate", leavesDocument);
};

/** Runs a load, noting meanwhile when the browser starts to leave the page. */
export const watchingLeave = async <T>(load: () => Promise<T>): Promise<T> => {
  if (typeof window === "undefined") return load();
  loading += 1;
  listen();
  try {
    return await load();
  } finally {
    loading -= 1;
    listen();
  }
};

const moving = (now: boolean) => () => {
  navigating = now;
  listen();
};

/** The router's events this needs: when a move starts, and when the router has settled. */
export interface MovingRouter {
  subscribe(event: "onBeforeNavigate" | "onResolved", listener: () => void): () => void;
}

/** Notes the start of a leave while the router moves to a page, whose scripts it may still load. */
export const watchingLeaveDuringMoves = (router: MovingRouter): void => {
  router.subscribe("onBeforeNavigate", moving(true));
  router.subscribe("onResolved", moving(false));
};
