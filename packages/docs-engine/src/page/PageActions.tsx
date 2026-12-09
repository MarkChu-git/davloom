import { Button } from "@astryxdesign/core/Button";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { HStack } from "@astryxdesign/core/Layout";
import { Check, Copy, FileText } from "lucide-react";
import { useCopied } from "../code/useCopied";
import { useEngineT } from "../i18n/context";
import { ClaudeMark, MarkdownMark, OpenAIMark } from "./brandMarks";

/** An assistant a page can be handed to. */
export type PageAssistant = "claude" | "chatgpt";

/**
 * What a reader can do with the text of a page: copy it as Markdown, open it as a file, or hand it
 * to an assistant, as the page actions of Fumadocs. `markdown` is the text of the page as written;
 * `viewHref` is where the Markdown file is, and `assistants` the address that asks each assistant
 * to read the page (the host builds them, as only it knows where the page is published).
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
  return (
    <HStack gap={2} align="center" wrap="wrap" role="group" aria-label={t("doc.actions")}>
      <Button
        label={isCopied ? t("doc.copied") : t("doc.copyMarkdown")}
        variant="secondary"
        size="sm"
        icon={isCopied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        onClick={copy}
      />
      <DropdownMenu
        button={{
          label: t("doc.openIn"),
          variant: "secondary",
          size: "sm",
          icon: <FileText size={16} aria-hidden />,
        }}
        placement="below"
        alignment="end"
        items={[
          { label: t("doc.viewMarkdown"), icon: MarkdownMark, href: viewHref },
          {
            label: t("doc.openClaude"),
            icon: ClaudeMark,
            href: assistants.claude,
            target: "_blank",
            rel: "noopener noreferrer",
          },
          {
            label: t("doc.openChatGPT"),
            icon: OpenAIMark,
            href: assistants.chatgpt,
            target: "_blank",
            rel: "noopener noreferrer",
          },
        ]}
      />
    </HStack>
  );
};
