import { CommandPalette, CommandPaletteInput } from "@astryxdesign/core/CommandPalette";
import { Text } from "@astryxdesign/core/Text";
import type { SearchableItem, SearchSource } from "@astryxdesign/core/Typeahead";
import * as stylex from "@stylexjs/stylex";
import { useMemo } from "react";
import { markedParts } from "../search/match";
import { useEngineT } from "../i18n/context";
import { useDocsChrome, type DocsFind, type DocsSearchResult } from "./host";

type Result = SearchableItem<{ group: string; entry: DocsSearchResult }>;

const styles = stylex.create({
  // The words the query met: in the colour of the text around them, so the contrast stays, and
  // set apart by weight and an underline, as Fumadocs marks them.
  mark: {
    backgroundColor: "transparent",
    color: "inherit",
    fontWeight: 600,
    textDecorationLine: "underline",
    textUnderlineOffset: "0.15em",
  },
});

/** A text with the words the query met marked, for a sighted reader and a screen reader alike. */
export const Marked = ({ text, marks }: { text: string; marks?: readonly string[] }) => (
  <>
    {markedParts(text, marks).map((part, index) =>
      part.isMarked ? (
        // oxlint-disable-next-line react/no-array-index-key -- the parts of one text never move
        <mark key={index} {...stylex.props(styles.mark)}>
          {part.text}
        </mark>
      ) : (
        part.text
      ),
    )}
  </>
);

// A result of a query lists under the name of its page, with the page's headings beside it; the
// list before a query, and what the host adds, keep the section of the site they are in.
const toResult = (entry: DocsSearchResult): Result => ({
  id: entry.href,
  label: entry.label,
  auxiliaryData: { group: entry.page ?? entry.group, entry },
});

const toResults = (
  found: readonly DocsSearchResult[] | Promise<readonly DocsSearchResult[]>,
): Result[] | Promise<Result[]> =>
  "then" in found ? found.then((entries) => entries.map(toResult)) : found.map(toResult);

/** The search dialog, ⌘K, over what `find` searches: the host's index, which the shell loaded first. */
export const SearchPalette = ({
  isOpen,
  onOpenChange,
  find,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  find: DocsFind;
}) => {
  const { navigate } = useDocsChrome();
  const t = useEngineT();
  const { locale } = t;
  const source = useMemo<SearchSource<Result>>(
    () => ({
      search: (query) => toResults(find(query, locale)),
      bootstrap: () => toResults(find("", locale)),
    }),
    [find, locale],
  );
  return (
    <CommandPalette<Result>
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      searchSource={source}
      label={t("search.dialog")}
      input={
        <CommandPaletteInput label={t("search.dialog")} placeholder={t("search.placeholder")} />
      }
      emptySearchText={t("search.empty")}
      onValueChange={(href) => {
        onOpenChange(false);
        void navigate(href);
      }}
      renderItem={(item) => (
        <>
          <Text type="label">
            <Marked text={item.label} marks={item.auxiliaryData?.entry.marks} />
          </Text>
          <Text type="supporting">
            {" "}
            <Marked
              text={item.auxiliaryData?.entry.detail ?? ""}
              marks={item.auxiliaryData?.entry.marks}
            />
          </Text>
        </>
      )}
    />
  );
};
