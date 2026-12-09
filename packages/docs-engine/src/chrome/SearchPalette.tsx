import { CommandPalette, CommandPaletteInput } from "@astryxdesign/core/CommandPalette";
import { Text } from "@astryxdesign/core/Text";
import type { SearchableItem, SearchSource } from "@astryxdesign/core/Typeahead";
import { useMemo } from "react";
import { useEngineT } from "../i18n/context";
import { useDocsChrome, type DocsFind, type DocsSearchResult } from "./host";

type Result = SearchableItem<{ group: string; entry: DocsSearchResult }>;

const toResult = (entry: DocsSearchResult): Result => ({
  id: entry.href,
  label: entry.label,
  auxiliaryData: { group: entry.group, entry },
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
          <Text type="label">{item.label}</Text>
          <Text type="supporting"> {item.auxiliaryData?.entry.detail}</Text>
        </>
      )}
    />
  );
};
