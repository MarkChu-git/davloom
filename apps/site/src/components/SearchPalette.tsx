import { CommandPalette } from "@astryxdesign/core/CommandPalette";
import type { SearchableItem, SearchSource } from "@astryxdesign/core/Typeahead";
import { Text } from "@astryxdesign/core/Text";
import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { OPERATIONS } from "../api/spec";
import { allSources } from "../content/docs";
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
  const source = useMemo<SearchSource<Result>>(() => {
    const index = [...buildIndex(allSources()), ...operationEntries(OPERATIONS)];
    return {
      search: (query) => searchIndex(index, query).map(toResult),
      bootstrap: () => searchIndex(index, "").map(toResult),
    };
  }, []);
  return (
    <CommandPalette<Result>
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      searchSource={source}
      label="Search the documentation and the API reference"
      emptySearchText="Nothing in the documentation matches"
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
