import * as stylex from "@stylexjs/stylex";
import { useEffect, useState, useSyncExternalStore } from "react";
import { loadMath, mathEngine } from "./math";

const styles = stylex.create({
  // KaTeX centers a block and spaces it from the text around it; this only lets a wide one scroll.
  block: { display: "block", overflowX: "auto", overflowY: "hidden" },
});

type Display = "inline" | "block";

const never = () => () => {};

/** Whether this render is the browser hydrating the page the server wrote. */
const useHydrating = (): boolean =>
  useSyncExternalStore(
    never,
    () => false,
    () => true,
  );

/**
 * A formula written between dollar signs or in a `math` fence, set by KaTeX as Fumadocs does: it is
 * in the prerendered HTML, with MathML beside it for screen readers. A formula KaTeX cannot read
 * shows its text and the reason, in red, instead of failing the page.
 *
 * A route loads the engine before it draws a page that has a formula, on the server and on a visit
 * that starts in the browser. A prerendered page is hydrated without the engine, which is a quarter
 * of a megabyte a reader would wait for: the formulas the server wrote stay as they are. A formula
 * that appears later, as in a tab the reader opens, is not on the page yet, so it shows as it was
 * written until the engine, loaded then, sets it.
 */
export const MathView = ({ value, display }: { value: string; display: Display }) => {
  const hydrating = useHydrating();
  // What the server wrote here, kept only while the formula is the one it wrote: an instance that
  // is given another formula, as when a tab shows another panel, is a late one like any other.
  const [written] = useState(() => (hydrating ? { value, display } : undefined));
  const hydrated =
    typeof window !== "undefined" &&
    written !== undefined &&
    written.value === value &&
    written.display === display;
  const [, setLoaded] = useState(false);
  const engine = mathEngine();
  useEffect(() => {
    if (!hydrated && engine === undefined) void loadMath().then(() => setLoaded(true));
  }, [hydrated, engine]);
  if (engine === undefined && !hydrated) {
    return <code>{display === "block" ? `$$${value}$$` : `$${value}$`}</code>;
  }
  const html =
    engine?.renderToString(value, { displayMode: display === "block", throwOnError: false }) ?? "";
  return (
    <span
      {...(display === "block" ? stylex.props(styles.block) : {})}
      // The hydrated page keeps what the server wrote here, so the two may differ on purpose.
      suppressHydrationWarning
      // KaTeX writes HTML and MathML from the formula and escapes what it does not know; it takes
      // no HTML in, and `trust` stays off.
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
