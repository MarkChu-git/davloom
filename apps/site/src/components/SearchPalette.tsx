import { CommandPalette, CommandPaletteInput } from "@astryxdesign/core/CommandPalette";
import type { SearchableItem, SearchSource } from "@astryxdesign/core/Typeahead";
import { Text } from "@astryxdesign/core/Text";
import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { OPERATIONS } from "../api/spec";
import { allSources } from "../content/docs";
import { useT } from "../i18n/context";
import { buildIndex, operationEntries, searchIndex, type SearchEntry } from "../content/search";

type Result = SearchableItem<{ group: string; entry: SearchEntry }>;

const toResult = (entry: SearchEntry): Result => ({
  id: entry.id,
  label: entry.label,
  auxiliaryData: { group: entry.group, entry },
});

/** The search dialog, ⌘K: every page of the documentation and every heading in it. */
export const SearchPalette = ({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) => {
  const router = useRouter();
  const t = useT();
  const { locale } = t;
  const source = useMemo<SearchSource<Result>>(() => {
    const index = [
      ...buildIndex(allSources(locale), locale),
      ...operationEntries(OPERATIONS, locale),
    ];
    return {
      search: (query) => searchIndex(index, query).map(toResult),
      bootstrap: () => searchIndex(index, "").map(toResult),
    };
  }, [locale]);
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
        void router.navigate({ href });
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
