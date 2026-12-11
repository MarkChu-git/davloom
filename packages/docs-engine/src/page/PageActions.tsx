import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { Popover } from "@astryxdesign/core/Popover";
import { Check, Copy, FileText } from "lucide-react";
import { useState } from "react";
import { useCopied } from "../code/useCopied";
import { useEngineT } from "../i18n/context";
import { PageActionLinks, type PageAssistant } from "./PageActionLinks";

export type { PageAssistant } from "./PageActionLinks";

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
        content={<PageActionLinks viewHref={viewHref} assistants={assistants} onFollow={close} />}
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
