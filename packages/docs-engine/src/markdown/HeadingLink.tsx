import { Heading } from "@astryxdesign/core/Heading";
import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Children, type ReactNode } from "react";
import { useEngineT } from "../i18n/context";
import { useInExample } from "./pageContext";
import { ANCHOR_MARK } from "./prepare";

// The class that styles/heading-anchor.css shows the link by, on hover of the heading.
const ANCHOR_CLASS = "davloom-heading-anchor";

const styles = stylex.create({
  anchor: {
    marginInlineStart: "0.4em",
    textDecoration: "none",
    color: colorVars["--color-text-secondary"],
  },
});

const MARKED = new RegExp(`\\s*${ANCHOR_MARK}([^${ANCHOR_MARK}]*)${ANCHOR_MARK}$`);

/** The anchor `prepare` wrote at the end of a heading's text, and the text without it. */
const unmark = (children: ReactNode): { anchor?: string; text: ReactNode } => {
  const parts = Children.toArray(children);
  // The anchor is written with a backslash before each punctuation character, and the renderer
  // may give each escaped character a text of its own: the texts at the end are read as one.
  let first = parts.length;
  let last = "";
  for (let part = parts[first - 1]; typeof part === "string"; part = parts[first - 1]) {
    last = part + last;
    first--;
  }
  const found = first < parts.length ? MARKED.exec(last) : null;
  if (found === null) return { text: children };
  const head = last.slice(0, found.index);
  return { anchor: found[1], text: [...parts.slice(0, first), head] };
};

/**
 * A heading with a `#` link to itself that shows on hover, as the headings of Fumadocs have. The `#`
 * is drawn by styles/heading-anchor.css, so it is not part of the heading's text, which a search, a
 * copy or a reader of the page takes.
 */
export const HeadingLink = ({
  level,
  id,
  children,
}: {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  id?: string;
  children: ReactNode;
}) => {
  const t = useEngineT();
  const inExample = useInExample();
  const anchor = stylex.props(styles.anchor);
  // The renderer numbers each of its instances on its own; the anchor `prepare` wrote is the page's.
  const marked = unmark(children);
  // A heading an example draws is no anchor of the page: its number would be one the page has.
  if (inExample) return <Heading level={level}>{marked.text}</Heading>;
  const anchorId = marked.anchor ?? id;
  return (
    <Heading level={level} id={anchorId}>
      {marked.text}
      {anchorId === undefined || level === 1 ? null : (
        <a
          href={`#${anchorId}`}
          aria-label={t("doc.anchor")}
          className={`${ANCHOR_CLASS} ${anchor.className ?? ""}`}
          style={anchor.style}
        />
      )}
    </Heading>
  );
};
