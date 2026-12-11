import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useEngineT } from "../i18n/context";
import { usePageHeadings } from "./pageContext";

const styles = stylex.create({
  box: {
    marginBlock: spacingVars["--spacing-4"],
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: "0.5rem",
    paddingInline: spacingVars["--spacing-4"],
  },
  list: {
    margin: 0,
    paddingBlock: spacingVars["--spacing-2"],
    paddingInlineStart: 0,
    listStyle: "none",
  },
  item: { paddingBlock: spacingVars["--spacing-1"] },
});

/** The headings of the page as a list that opens and closes, as Fumadocs' InlineTOC. */
export const InlineToc = () => {
  const t = useEngineT();
  const headings = usePageHeadings().filter(
    (heading) => heading.level > 1 && heading.toc !== "hidden",
  );
  return (
    <Collapsible
      defaultIsOpen
      trigger={<Text weight="semibold">{t("doc.onThisPage")}</Text>}
      xstyle={styles.box}
    >
      <ul {...stylex.props(styles.list)}>
        {headings.map((heading) => (
          <li
            key={heading.id}
            {...stylex.props(styles.item)}
            style={{ paddingInlineStart: `${(heading.level - 2) * 1}rem` }}
          >
            <Link href={`#${heading.id}`}>{heading.text}</Link>
          </li>
        ))}
      </ul>
    </Collapsible>
  );
};
