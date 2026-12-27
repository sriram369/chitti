import { T } from "gt-react";
import { LightbulbIcon } from "lucide-react";

import { useCrmSuggestions } from "~/state/chittiCrm";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { CrmListCard } from "./CrmList";
import { SuggestionItem } from "./SuggestionItem";

export function SuggestionsTab() {
  const { data, suggestions, error, refresh } = useCrmSuggestions();
  return (
    <CrmListCard
      loading={data === null}
      error={error}
      onRetry={refresh}
      more={false}
      onMore={refresh}
      empty={
        suggestions.length > 0 ? null : (
          <Empty size="compact">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LightbulbIcon />
              </EmptyMedia>
              <EmptyTitle>
                <T>No suggestions</T>
              </EmptyTitle>
              <EmptyDescription>
                <T>
                  Agents can look up your customers but never change them. Ask one to keep them up
                  to date, and what it suggests waits here for you.
                </T>
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )
      }
    >
      <ul className="flex flex-col px-2">
        {suggestions.map((suggestion) => (
          <li
            key={suggestion.id}
            className="border-border border-t py-4 first:border-t-0 first:pt-2 last:pb-2"
          >
            <SuggestionItem suggestion={suggestion} />
          </li>
        ))}
      </ul>
    </CrmListCard>
  );
}
