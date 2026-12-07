import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { toml } from "@astryxdesign/core/CodeBlock/languages/toml";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { shell } from "../content/shell";

/** What a fence in the documentation may name, besides the languages Astryx knows. */
export const CODE_LANGUAGES = [shell, toml];

const styles = stylex.create({
  block: { marginBlock: spacingVars["--spacing-4"] },
});

/**
 * A fenced code block of the documentation. Markdown wraps the lines of its own blocks, which
 * breaks what is drawn in columns, such as the diagram of the architecture, on a phone; this one
 * scrolls sideways instead, as the documentation of other projects does. It gets the languages
 * that Markdown would have looked up for it.
 */
export const DocCode = ({
  code,
  language,
  title,
  lines,
  lineNumbers = false,
  diff = false,
  wrap = false,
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
}) => (
  <CodeBlock
    code={code}
    language={
      CODE_LANGUAGES.findLast((listed) => listed.identifiers.includes(language ?? "")) ?? language
    }
    title={title}
    highlightLines={lines === undefined || lines.length === 0 ? undefined : [...lines]}
    hasLineNumbers={lineNumbers}
    isDiff={diff}
    isWrapped={wrap}
    isCollapsible
    width="100%"
    xstyle={styles.block}
  />
);
