import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { Popover } from "@astryxdesign/core/Popover";
import {
  colorVars,
  radiusVars,
  spacingVars,
  typeScaleVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Check, Copy, ExternalLink, FileText } from "lucide-react";
import { useState, type ComponentType, type SVGProps } from "react";
import { useCopied } from "../code/useCopied";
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
  external: { flexShrink: 0, color: colorVars["--color-text-secondary"] },
});

/** One address the menu offers, opened in a tab of its own by the browser's own click on a link. */
const ActionLink = ({
  href,
  label,
  Mark,
  onFollow,
}: {
  href: string;
  label: string;
  Mark: ComponentType<SVGProps<SVGSVGElement>>;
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
      <ExternalLink size={14} aria-hidden {...stylex.props(styles.external)} />
    </a>
  </li>
);

/**
 * What a reader can do with the text of a page: copy it as Markdown, open it as a file, or hand it
 * to an assistant, as the page actions of Fumadocs. `markdown` is the text of the page as written;
 * `viewHref` is where the Markdown file is, and `assistants` the address that asks each assistant
 * to read the page (the host builds them, as only it knows where the page is published).
 *
 * The three addresses are plain links in a popover and open in a tab of their own. They are not
 * rows of a menu: a menu row acts on the release of a press by making up a click of its own, and a
 * browser may refuse to open a new tab for a click that the page made up.
 */
export const PageActions = ({
  markdown,
  viewHref,
  assistants,
}: {
  markdown: string;
  viewHref: string;
  assistants: Readonly<Record<PageAssistant, string>>;
}) => {
  const t = useEngineT();
  const [isCopied, copy] = useCopied(markdown);
  const [isOpen, setIsOpen] = useState(false);
  // Closed after the click has finished: React would take the link out of the page in the middle
  // of its click, and a browser then sometimes has no link left to open in a new tab.
  const close = () => {
    setTimeout(() => setIsOpen(false), 0);
  };
  return (
    <HStack gap={2} align="center" wrap="wrap" role="group" aria-label={t("doc.actions")}>
      <Button
        label={isCopied ? t("doc.copied") : t("doc.copyMarkdown")}
        variant="secondary"
        size="sm"
        icon={isCopied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        onClick={copy}
      />
      <Popover
        label={t("doc.openIn")}
        placement="below"
        alignment="end"
        padding={1}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        content={
          <ul {...stylex.props(styles.list)}>
            <ActionLink
              href={viewHref}
              label={t("doc.viewMarkdown")}
              Mark={MarkdownMark}
              onFollow={close}
            />
            <ActionLink
              href={assistants.claude}
              label={t("doc.openClaude")}
              Mark={ClaudeMark}
              onFollow={close}
            />
            <ActionLink
              href={assistants.chatgpt}
              label={t("doc.openChatGPT")}
              Mark={OpenAIMark}
              onFollow={close}
            />
          </ul>
        }
      >
        <Button
          label={t("doc.openIn")}
          variant="secondary"
          size="sm"
          icon={<FileText size={16} aria-hidden />}
        />
      </Popover>
    </HStack>
  );
};
