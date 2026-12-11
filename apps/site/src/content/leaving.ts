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

/** The tab's storage, or nothing where the browser keeps none (it throws when it is turned off). */
const tabStorage = (): Storage | undefined => {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
};

const dropOwnNote = () => {
  const storage = tabStorage();
  if (storage?.getItem(ROUTER_RELOAD_NOTE) === OWN_NOTE) storage.removeItem(ROUTER_RELOAD_NOTE);
};

const leave = () => {
  leftAt = Date.now();
};

/** The start of a leave, while the page loads something: see `ROUTER_RELOAD_NOTE`. */
const startLeave = () => {
  leave();
  const storage = tabStorage();
  if (storage === undefined || storage.getItem(ROUTER_RELOAD_NOTE) !== null) return;
  try {
    storage.setItem(ROUTER_RELOAD_NOTE, OWN_NOTE);
  } catch {
    return;
  }
  // A page the browser really leaves is gone before this; one still here keeps the router's reload.
  setTimeout(dropOwnNote, STAY_CHECK_MS);
};

if (typeof window !== "undefined") {
  dropOwnNote();
  window.addEventListener("pagehide", () => {
    leave();
    hidden = true;
  });
  window.addEventListener("pageshow", () => {
    leftAt = undefined;
    hidden = false;
    dropOwnNote();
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

let navigating = false;

/** Listens for the start of a leave while the page loads anything, and only then. */
const listen = () => {
  if (loading > 0 || navigating) window.addEventListener("beforeunload", startLeave);
  else window.removeEventListener("beforeunload", startLeave);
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

/** The router's events this needs: when a move starts, and when the router has settled. */
export interface MovingRouter {
  subscribe(event: "onBeforeNavigate" | "onResolved", listener: () => void): () => void;
}

/** Notes the start of a leave while the router moves to a page, whose scripts it may still load. */
export const watchingLeaveDuringMoves = (router: MovingRouter): void => {
  router.subscribe("onBeforeNavigate", () => {
    navigating = true;
    listen();
  });
  router.subscribe("onResolved", () => {
    navigating = false;
    listen();
  });
};
