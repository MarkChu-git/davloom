import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { toml } from "@astryxdesign/core/CodeBlock/languages/toml";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Check, Copy, FileText } from "lucide-react";
import { useEngineT } from "../i18n/context";
import { languageOf, logoColor } from "./languageIcons";
import { shell } from "./shell";
import { useCopied } from "./useCopied";

/** What a fence in the documentation may name, besides the languages Astryx knows. */
export const CODE_LANGUAGES = [shell, toml];

const styles = stylex.create({
  block: { marginBlock: spacingVars["--spacing-4"] },
  frame: {
    marginBlock: spacingVars["--spacing-4"],
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: radiusVars["--radius-element"],
    backgroundColor: colorVars["--color-background-muted"],
    overflow: "hidden",
  },
  header: {
    justifyContent: "space-between",
    paddingInlineStart: spacingVars["--spacing-4"],
    paddingInlineEnd: spacingVars["--spacing-2"],
    paddingBlock: spacingVars["--spacing-1"],
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colorVars["--color-border"],
  },
  logo: { flexShrink: 0, display: "block" },
  name: { minWidth: 0 },
});

/** The extension of a file name, which stands for the language when the fence names none. */
const extensionOf = (title: string | undefined): string | undefined => {
  const dot = title?.lastIndexOf(".") ?? -1;
  return title === undefined || dot < 0 ? undefined : title.slice(dot + 1);
};

/** A language's logo, in its own color. */
const Logo = ({ path, hex }: { path: string; hex: string }) => (
  <svg
    viewBox="0 0 24 24"
    width={16}
    height={16}
    aria-hidden="true"
    focusable="false"
    {...stylex.props(styles.logo)}
  >
    <path d={path} fill={logoColor(hex)} />
  </svg>
);

/**
 * A fenced code block of the documentation. Markdown wraps the lines of its own blocks, which
 * breaks what is drawn in columns, such as the diagram of the architecture, on a phone; this one
 * scrolls sideways instead, as the documentation of other projects does. It gets the languages
 * that Markdown would have looked up for it. A block of a language, or with a title, has a bar
 * above the code with the language's logo, its name or the title, and the button that copies it.
 */
export const DocCode = ({
  code,
  language,
  title,
  lines,
  lineNumbers = false,
  diff = false,
  wrap = false,
  startLine = 1,
  noCopy = false,
}: {
  code: string;
  language?: string;
  /** A file name shown above the code. */
  title?: string;
  /** The 1-based lines to mark. */
  lines?: readonly number[];
  lineNumbers?: boolean;
  /** The lines start with `+`, `-` or a space, and are drawn as a diff. */
  diff?: boolean;
  wrap?: boolean;
  /** The number of the first line, when the numbers start elsewhere than at 1. */
  startLine?: number;
  /** Leaves out the button that copies the code. */
  noCopy?: boolean;
}) => {
  const t = useEngineT();
  const [isCopied, copy] = useCopied(code);
  const named = languageOf(language);
  const icon = named?.icon ?? languageOf(extensionOf(title))?.icon;
  const label = title ?? (diff ? `${named?.name ?? ""} diff`.trim() : named?.name);
  const body = (
    <CodeBlock
      code={code}
      language={
        CODE_LANGUAGES.findLast((listed) => listed.identifiers.includes(language ?? "")) ?? language
      }
      // The marked lines count from the block's first line; the renderer counts as its numbers do.
      highlightLines={
        lines === undefined || lines.length === 0
          ? undefined
          : lines.map((line) => line + startLine - 1)
      }
      hasLineNumbers={lineNumbers}
      startLineNumber={startLine}
      isDiff={diff}
      isWrapped={wrap}
      isCollapsible
      width="100%"
      xstyle={label === undefined ? styles.block : undefined}
      hasCopyButton={label === undefined && !noCopy}
      {...(label === undefined ? {} : { container: "section" })}
      hasLanguageLabel={false}
    />
  );
  if (label === undefined) return body;
  return (
    <VStack xstyle={styles.frame}>
      <HStack align="center" gap={2} xstyle={styles.header}>
        <HStack align="center" gap={2} xstyle={styles.name}>
          {icon === undefined ? (
            <FileText size={16} aria-hidden />
          ) : (
            <Logo path={icon.path} hex={icon.hex} />
          )}
          <Text type="label" color="secondary">
            {label}
          </Text>
        </HStack>
        {noCopy ? null : (
          <IconButton
            label={isCopied ? t("code.copied") : t("code.copy")}
            tooltip={isCopied ? t("code.copied") : t("code.copy")}
            variant="ghost"
            size="sm"
            icon={isCopied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            onClick={copy}
          />
        )}
      </HStack>
      {body}
    </VStack>
  );
};
