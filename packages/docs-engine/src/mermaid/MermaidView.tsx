import { Suspense, lazy, use, useState, useSyncExternalStore } from "react";
import { DocCode } from "../code/DocCode";
import { useEngineT } from "../i18n/context";
import { DrawnDiagram, PendingDiagram } from "./figure";
import { MermaidContext } from "./context";
import { drawnDiagram } from "./host";
import { accessibilityLine, diagramKey } from "./source";

// Loaded only when a diagram has to be drawn in the reader's browser.
const MermaidClient = lazy(() => import("./MermaidClient"));

const never = () => () => {};

/** False on the server and while the browser hydrates the page the server wrote, then true. */
const useIsClient = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * The SVG the page's HTML already holds for a diagram, while the browser hydrates it: the build
 * drew it, and the browser keeps it instead of loading the diagrams again.
 */
const writtenInPage = (diagram: string): string | undefined => {
  if (typeof document === "undefined") return undefined;
  return document.querySelector(`[data-diagram="${diagram}"] [data-diagram-svg]`)?.innerHTML;
};

/**
 * A `mermaid` fence. The build drew it as SVG, which is in the page's HTML and needs no script;
 * when it did not, the reader's browser loads Mermaid and draws it, and only then. Without a host
 * that gives Mermaid (`DocsMermaidProvider`) the fence is shown as code.
 *
 * The picture's name is the fence's `title`, else the diagram's `accTitle`, else "Diagram"; its
 * description is its text, which is also folded under it.
 */
export const MermaidView = ({ source, title }: { source: string; title?: string }) => {
  const t = useEngineT();
  const host = use(MermaidContext);
  const isClient = useIsClient();
  const diagram = diagramKey(source);
  const [written] = useState(() => (isClient ? undefined : writtenInPage(diagram)));
  const svg = drawnDiagram(source) ?? written;
  const props = {
    diagram,
    source,
    name: title ?? accessibilityLine(source, "accTitle") ?? t("diagram.name"),
  };
  if (svg !== undefined) return <DrawnDiagram {...props} svg={svg} />;
  if (host === undefined) return <DocCode code={source} language="mermaid" title={title} />;
  if (!isClient) return <PendingDiagram {...props} />;
  return (
    <Suspense fallback={<PendingDiagram {...props} />}>
      <MermaidClient {...props} host={host} />
    </Suspense>
  );
};
