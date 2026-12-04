import { Code } from "@astryxdesign/core/Code";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";

/** The renderer of a `<code>` tag in a message: its words in Astryx's inline code. */
export const codeTag = (words: string) => <Code>{words}</Code>;

/** The renderer of a `<link>` tag in a message: its words as a link to `href`. */
export const linkTo = (href: string) => (words: string) => <Link href={href}>{words}</Link>;

/** The renderer of a `<nowrap>` tag: words that stay on one line, so a title breaks between phrases. */
export const nowrapTag = (words: string) => (
  <Text type="inherit" textWrap="nowrap">
    {words}
  </Text>
);
