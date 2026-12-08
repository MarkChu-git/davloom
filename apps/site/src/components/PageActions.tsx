import { Button } from "@astryxdesign/core/Button";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { HStack } from "@astryxdesign/core/Layout";
import { useCopied } from "@davloom/docs-engine/code";
import { Check, Copy, FileText } from "lucide-react";
import { assistantUrl, markdownPath, type DocPage } from "../content/nav";
import { useT } from "../i18n/context";
import { ClaudeMark, MarkdownMark, OpenAIMark } from "./brandMarks";

/**
 * What a reader can do with the text of a page: copy it as Markdown, open it as a file, or hand it
 * to an assistant, as the page actions of Fumadocs. `markdown` is the text of the page as written.
 */
export const PageActions = ({ page, markdown }: { page: DocPage; markdown: string }) => {
  const t = useT();
  const { locale } = t;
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
          { label: t("doc.viewMarkdown"), icon: MarkdownMark, href: markdownPath(page, locale) },
          {
            label: t("doc.openClaude"),
            icon: ClaudeMark,
            href: assistantUrl("claude", page, locale),
            target: "_blank",
            rel: "noopener noreferrer",
          },
          {
            label: t("doc.openChatGPT"),
            icon: OpenAIMark,
            href: assistantUrl("chatgpt", page, locale),
            target: "_blank",
            rel: "noopener noreferrer",
          },
        ]}
      />
    </HStack>
  );
};
