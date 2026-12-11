import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { Check, Copy, FileText } from "lucide-react";
import { Suspense, useMemo, useState, type RefObject } from "react";
import { lazyOptional } from "../chrome/lazyOptional";
import { useCopied } from "../code/useCopied";
import { useEngineT } from "../i18n/context";
import type { PageAssistant } from "./PageActionLinks";

const Menu = lazyOptional(() => import("./PageActionsMenu").then((module) => module.default));

/**
 * `PageActions` for a page that loads no more code than it needs: the copy button and the button of
 * the menu are drawn at once, the popover's code comes when the reader points at, focuses or
 * presses that button, and the menu opens when it has come. Without `viewHref`, the menu has only
 * the assistants: for a page with no Markdown file of its own.
 */
export const LazyPageActions = ({
  markdown,
  viewHref,
  assistants,
}: {
  markdown: string;
  viewHref?: string;
  assistants: Readonly<Record<PageAssistant, string>>;
}) => {
  const t = useEngineT();
  const [isCopied, copy] = useCopied(markdown);
  const [isWanted, setIsWanted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  // The button, once it is in the page, as the reference the popover anchors to.
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const anchor = useMemo<RefObject<HTMLElement> | undefined>(
    () => (button === null ? undefined : { current: button }),
    [button],
  );
  return (
    <HStack gap={2} align="center" wrap="wrap" role="group" aria-label={t("doc.actions")}>
      <Button
        label={isCopied ? t("doc.copied") : t("doc.copyMarkdown")}
        variant="secondary"
        size="sm"
        icon={isCopied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        onClick={copy}
      />
      <Button
        ref={setButton}
        label={t("doc.openIn")}
        variant="secondary"
        size="sm"
        icon={<FileText size={16} aria-hidden />}
        // Until the menu has loaded, the button says what it opens; then the popover says it.
        aria-haspopup={isWanted ? undefined : "dialog"}
        aria-expanded={isWanted ? undefined : false}
        onPointerEnter={Menu.preload}
        onFocus={Menu.preload}
        onClick={
          isWanted
            ? undefined
            : () => {
                setIsWanted(true);
                setIsOpen(true);
              }
        }
      />
      {isWanted && anchor !== undefined ? (
        <Suspense fallback={null}>
          <Menu
            anchorRef={anchor}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            viewHref={viewHref}
            assistants={assistants}
          />
        </Suspense>
      ) : null}
    </HStack>
  );
};
