// A Mermaid diagram drawn in the reader's browser, for one the build did not draw. Ported from
// Fumadocs' Mermaid component (apps/docs/content/docs/.../markdown/mermaid.mdx, "Official
// Renderer", MIT, Copyright (c) 2023 Fuma; see apps/site/THIRD_PARTY.md): the cache of promises,
// `use()` of Mermaid loaded with `import()`, `mermaid.render(id, chart)`, and the color mode read
// from <html> and followed through a MutationObserver. Changed for the engine: strict security
// instead of loose, both palettes drawn and made one SVG, the SVG sanitized, and a failure shown
// in words instead of thrown.

import { use, useSyncExternalStore } from "react";
import { drawDiagram, type Drawing } from "./draw";
import { FailedDiagram } from "./FailedDiagram";
import { DrawnDiagram, type DiagramProps } from "./figure";
import { rememberDiagram, type DocsMermaid } from "./host";

const cache = new Map<string, Promise<unknown>>();

function cachePromise<T>(key: string, setPromise: () => Promise<T>): Promise<T> {
  const cached = cache.get(key);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each key holds one kind of promise, as in Fumadocs
  if (cached) return cached as Promise<T>;

  const promise = setPromise();
  cache.set(key, promise);
  return promise;
}

/** Forgets every drawing: for tests. */
export const forgetDrawings = (): void => {
  cache.clear();
};

type Outcome =
  | { readonly ok: true; readonly drawing: Drawing }
  | { readonly ok: false; readonly reason: "failed" | "unavailable"; readonly detail?: string };

const messageOf = (error: unknown): string | undefined =>
  error instanceof Error ? error.message : typeof error === "string" ? error : undefined;

/** Loads Mermaid and draws, never rejecting: a failure is an outcome the reader is told about. */
const draw = async (host: DocsMermaid, source: string): Promise<Outcome> => {
  let runtime;
  let mermaid;
  try {
    runtime = (await cachePromise("runtime", host.runtime)).default;
    mermaid = await cachePromise("mermaid", runtime.load);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  try {
    const drawing = await drawDiagram(mermaid, source, runtime.settings);
    if (drawing.svg !== undefined) rememberDiagram(source, drawing.svg);
    return { ok: true, drawing };
  } catch (error) {
    return { ok: false, reason: "failed", detail: messageOf(error) };
  }
};

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme", "class", "style"] });
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

/** The mode the page shows: the one the reader chose on <html>, else the system's. */
const currentTheme = (): "light" | "dark" => {
  const chosen = document.documentElement.dataset["theme"];
  if (chosen === "light" || chosen === "dark") return chosen;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

/** Draws the diagram and shows it, or says why it could not. Suspends while Mermaid loads. */
export default function MermaidClient({ host, ...props }: DiagramProps & { host: DocsMermaid }) {
  const outcome = use(cachePromise(`draw:${props.source}`, () => draw(host, props.source)));
  // Rendered only in the browser (MermaidView), so it needs no snapshot for the server.
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  if (!outcome.ok) {
    return <FailedDiagram {...props} reason={outcome.reason} detail={outcome.detail} />;
  }
  const { drawing } = outcome;
  return <DrawnDiagram {...props} svg={drawing.svg ?? drawing[theme]} />;
}
