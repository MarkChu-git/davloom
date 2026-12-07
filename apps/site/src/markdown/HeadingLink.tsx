import { Heading } from "@astryxdesign/core/Heading";
import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { useT } from "../i18n/context";

// The class that styles/globals.css shows the link by, on hover of the heading.
const ANCHOR_CLASS = "davloom-heading-anchor";

const styles = stylex.create({
  heading: { scrollMarginBlockStart: "5rem" },
  anchor: {
    marginInlineStart: "0.4em",
    textDecoration: "none",
    color: colorVars["--color-text-secondary"],
  },
});

/** A heading with a `#` link to itself that shows on hover, as the headings of Fumadocs have. */
export const HeadingLink = ({
  level,
  id,
  children,
}: {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  id?: string;
  children: ReactNode;
}) => {
  const t = useT();
  const anchor = stylex.props(styles.anchor);
  return (
    <Heading level={level} id={id} xstyle={styles.heading}>
      {children}
      {id === undefined || level === 1 ? null : (
        <a
          href={`#${id}`}
          aria-label={t("doc.anchor")}
          className={`${ANCHOR_CLASS} ${anchor.className ?? ""}`}
          style={anchor.style}
        >
          #
        </a>
      )}
    </Heading>
  );
};
