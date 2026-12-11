import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Popover } from "@astryxdesign/core/Popover";
import { Text } from "@astryxdesign/core/Text";
import { Check, Copy, ExternalLink, FileText } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";
import { lazyOptional } from "../chrome/lazyOptional";
import { useCopied } from "../code/useCopied";
import { useEngineT } from "../i18n/context";
import type { PageAssistant } from "./PageActionLinks";

export type { PageAssistant } from "./PageActionLinks";

interface LinksProps {
  viewHref: string | undefined;
  assistants: Readonly<Record<PageAssistant, string>>;
  external: ReactNode;
  onFollow: () => void;
}

/**
 * The menu's addresses without their marks, for when the menu's own code could not be fetched (a
 * deploy replaced it, or the network failed): the reader still gets where the menu leads, and is
 * told that opening the menu again tries once more.
 */
const PlainLinks = ({ viewHref, assistants, onFollow }: LinksProps) => {
  const t = useEngineT();
  return (
    <VStack gap={2} padding={2}>
      <Text type="supporting" color="secondary">
        {t("doc.linksFailed")}
      </Text>
      {viewHref === undefined ? null : (
        <Link href={viewHref} isExternalLink isStandalone onClick={onFollow}>
          {t("doc.viewMarkdown")}
        </Link>
      )}
      <Link href={assistants.claude} isExternalLink isStandalone onClick={onFollow}>
        {t("doc.openClaude")}
      </Link>
      <Link href={assistants.chatgpt} isExternalLink isStandalone onClick={onFollow}>
        {t("doc.openChatGPT")}
      </Link>
    </VStack>
  );
};

/** The rows of the menu, whose code (and the marks it draws) comes when the reader reaches for it. */
const Links = lazyOptional<LinksProps>(
  () => import("./PageActionLinks").then((module) => module.PageActionLinks),
  PlainLinks,
);

/**
 * What a reader can do with the text of a page: copy it as Markdown, open it as a file, or hand it
 * to an assistant, as the page actions of Fumadocs. `markdown` is the text of the page as written
 * (or a function that makes it, called on the press);
 * `viewHref` is where the Markdown file is, when the page has one; and `assistants` the address
 * that asks each assistant to read the page (the host builds them, as only it knows where the page
 * is published).
 *
 * The three addresses are plain links in a popover and open in a tab of their own. They are not
 * rows of a menu: a menu row acts on the release of a press by making up a click of its own, and a
 * browser may refuse to open a new tab for a click that the page made up.
 *
 * The button and the popover are part of the page, so the button always works. The rows load apart
 * when the reader points at, focuses or presses the button; a failed load shows the addresses as
 * plain links, and opening the menu again tries the load once more.
 */
export const PageActions = ({
  markdown,
  viewHref,
  assistants,
}: {
  markdown: string | (() => string);
  viewHref?: string;
  assistants: Readonly<Record<PageAssistant, string>>;
}) => {
  const t = useEngineT();
  // Without a Markdown file the menu holds the assistants only, and its button says just that.
  const menuLabel = viewHref === undefined ? t("doc.askAi") : t("doc.openIn");
  const [isCopied, copy] = useCopied(markdown);
  const [isOpen, setIsOpen] = useState(false);
  // The rows are put in the popover once it has opened, and stay for its closing animation: the
  // popover renders its content before it opens, which would fetch their code on every page load.
  const [isWanted, setIsWanted] = useState(false);
  const openChange = (open: boolean) => {
    if (open) {
      Links.retry();
      setIsWanted(true);
    }
    setIsOpen(open);
  };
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
        label={menuLabel}
        placement="below"
        alignment="end"
        padding={1}
        isOpen={isOpen}
        onOpenChange={openChange}
        content={
          isWanted ? (
            <Suspense fallback={null}>
              <Links
                viewHref={viewHref}
                assistants={assistants}
                external={<ExternalLink size={14} aria-hidden />}
                onFollow={close}
              />
            </Suspense>
          ) : null
        }
      >
        <Button
          label={menuLabel}
          variant="secondary"
          size="sm"
          icon={<FileText size={16} aria-hidden />}
          onPointerEnter={Links.preload}
          onFocus={Links.preload}
        />
      </Popover>
    </HStack>
  );
};
