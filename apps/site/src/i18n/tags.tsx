import { Code } from "@astryxdesign/core/Code";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import * as stylex from "@stylexjs/stylex";

/** The renderer of a `<code>` tag in a message: its words in Astryx's inline code. */
export const codeTag = (words: string) => <Code>{words}</Code>;

/** The renderer of a `<link>` tag in a message: its words as a link to `href`. */
export const linkTo = (href: string) => (words: string) => <Link href={href}>{words}</Link>;

const styles = stylex.create({
  // An inline box moves to the next line whole when it does not fit, and still wraps inside itself
  // when it is wider than a line, so a phone never cuts it off the way `nowrap` would.
  phrase: { display: "inline-block" },
});

/** The renderer of a `<phrase>` tag: words that stay together on a line when they fit on one. */
export const phraseTag = (words: string) => (
  <Text type="inherit" xstyle={styles.phrase}>
    {words}
  </Text>
);
