import {
  colorVars,
  radiusVars,
  spacingVars,
  typeScaleVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { useEngineT } from "../i18n/context";
import { ClaudeMark, MarkdownMark, OpenAIMark } from "./brandMarks";

/** An assistant a page can be handed to. */
export type PageAssistant = "claude" | "chatgpt";

const styles = stylex.create({
  // The rows of the list: a plain link each, so that the browser itself follows it (Fumadocs'
  // "Open" popover is the same: links in a popover, and not a menu that acts on a press).
  list: { listStyleType: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" },
  link: {
    display: "flex",
    alignItems: "center",
    gap: spacingVars["--spacing-2"],
    paddingBlock: spacingVars["--spacing-2"],
    paddingInline: spacingVars["--spacing-3"],
    borderRadius: radiusVars["--radius-element"],
    color: colorVars["--color-text-primary"],
    textDecoration: "none",
    fontSize: typeScaleVars["--text-label-size"],
    backgroundColor: {
      default: "transparent",
      ":hover": colorVars["--color-overlay-hover"],
      ":focus-visible": colorVars["--color-overlay-hover"],
    },
    // The whole row is the target of a tap, 44px tall, whatever the text beside the mark is.
    minHeight: "2.75rem",
    boxSizing: "border-box",
  },
  mark: { flexShrink: 0, color: colorVars["--color-text-secondary"] },
  label: { flex: 1, minWidth: 0 },
  external: {
    flexShrink: 0,
    display: "inline-flex",
    color: colorVars["--color-text-secondary"],
  },
});

/** One address the menu offers, opened in a tab of its own by the browser's own click on a link. */
const ActionLink = ({
  href,
  label,
  Mark,
  external,
  onFollow,
}: {
  href: string;
  label: string;
  Mark: ComponentType<SVGProps<SVGSVGElement>>;
  external: ReactNode;
  /** Called when the link is followed; the click itself is left alone, so the browser opens it. */
  onFollow: () => void;
}) => (
  <li>
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onFollow}
      {...stylex.props(styles.link)}
    >
      <Mark width={16} height={16} {...stylex.props(styles.mark)} />
      <span {...stylex.props(styles.label)}>{label}</span>
      <span {...stylex.props(styles.external)}>{external}</span>
    </a>
  </li>
);

/**
 * The rows of the menu "Ask AI or view source": the Markdown file, when the page has one, and each
 * assistant. `onFollow` runs when one is followed, to close the menu. `external` is the mark after
 * each row that says it opens a new tab: it comes from the page, which already has the icons, so
 * this module, which loads apart, does not carry an icon library of its own.
 */
export const PageActionLinks = ({
  viewHref,
  assistants,
  external,
  onFollow,
}: {
  viewHref: string | undefined;
  assistants: Readonly<Record<PageAssistant, string>>;
  external: ReactNode;
  onFollow: () => void;
}) => {
  const t = useEngineT();
  return (
    <ul {...stylex.props(styles.list)}>
      {viewHref === undefined ? null : (
        <ActionLink
          href={viewHref}
          label={t("doc.viewMarkdown")}
          Mark={MarkdownMark}
          external={external}
          onFollow={onFollow}
        />
      )}
      <ActionLink
        href={assistants.claude}
        label={t("doc.openClaude")}
        Mark={ClaudeMark}
        external={external}
        onFollow={onFollow}
      />
      <ActionLink
        href={assistants.chatgpt}
        label={t("doc.openChatGPT")}
        Mark={OpenAIMark}
        external={external}
        onFollow={onFollow}
      />
    </ul>
  );
};
