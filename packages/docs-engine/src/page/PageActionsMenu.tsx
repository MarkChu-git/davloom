import { Popover } from "@astryxdesign/core/Popover";
import type { RefObject } from "react";
import { useEngineT } from "../i18n/context";
import { PageActionLinks, type PageAssistant } from "./PageActionLinks";

/**
 * The popover of `LazyPageActions`, in a chunk of its own: anchored to the button that the page
 * already shows, which it takes over (its clicks, `aria-expanded`) once it has loaded.
 */
const PageActionsMenu = ({
  anchorRef,
  isOpen,
  onOpenChange,
  viewHref,
  assistants,
}: {
  anchorRef: RefObject<HTMLElement>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  viewHref: string | undefined;
  assistants: Readonly<Record<PageAssistant, string>>;
}) => {
  const t = useEngineT();
  // Closed after the click has finished, as in `PageActions`.
  const close = () => {
    setTimeout(() => onOpenChange(false), 0);
  };
  return (
    <Popover
      anchorRef={anchorRef}
      label={t("doc.openIn")}
      placement="below"
      alignment="end"
      padding={1}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      content={<PageActionLinks viewHref={viewHref} assistants={assistants} onFollow={close} />}
    />
  );
};

export default PageActionsMenu;
